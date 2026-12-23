"use strict";

// The hygiene and frost policies (lib/heating-policies.ts): settings with no
// defaults, the overnight window, due and not, renewing after the receiver
// ends a boost, stopping at Hygiene at, bounded boosts, dry run, frost from
// each temperature source, and a receiver that doesn't heat.

import assert from "node:assert/strict";
import test from "node:test";
import type {CommandRecord} from "../lib/heating-controls";
import {
  FROST_MARGIN_C, FROST_RESTORE_TRIES, HYGIENE_MAX_BOOSTS, IDLE_GRACE_MS, RETRY_GAP_MS, asked, dryRunSetting, frostBelowSetting, frostStep, frostTemperature, hygienePolicySetting,
  hygieneStep, restorePolicy, windowAt, type ChannelNow, type PolicyState
} from "../lib/heating-policies";

process.env.TZ = "Europe/London";
// Local time on 2026-12-22 (GMT, so local is UTC), plus days.
const at = (clock: string, days = 0) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return new Date(2026, 11, 22 + days, hours, minutes).getTime();
};
const iso = (ms: number) => new Date(ms).toISOString();
const settings = hygienePolicySetting({everyDays: 7, start: "02:00", end: "05:00"}, 60)!;
const idle: ChannelNow = {boost: false, running: false, displayMode: "auto"};
const command = (id: string, outcome: CommandRecord["outcome"]): CommandRecord => ({id, request: "boost 60 min", outcome, reason: null, at: iso(0), generation: 1});

test("settings: empty is off, with no default; set, each needs the others, in range", () => {
  assert.equal(hygienePolicySetting({}, 60), null);
  assert.equal(hygienePolicySetting({everyDays: "", start: " ", end: ""}, null), null);
  assert.deepEqual(settings, {hygieneAtC: 60, everyDays: 7, window: {startMin: 120, endMin: 300}});
  assert.throws(() => hygienePolicySetting({everyDays: 7}, 60), /window needs a start and an end/);
  assert.throws(() => hygienePolicySetting({start: "02:00", end: "05:00"}, 60), /Hygiene every/);
  assert.throws(() => hygienePolicySetting({everyDays: 0, start: "02:00", end: "05:00"}, 60), /1 to 60/);
  assert.throws(() => hygienePolicySetting({everyDays: 7, start: "02:00", end: "02:00"}, 60), /differ/);
  assert.throws(() => hygienePolicySetting({everyDays: 7, start: "02:00", end: "05:00"}, null), /needs Hygiene at/);
  assert.equal(frostBelowSetting(""), null);
  assert.equal(frostBelowSetting("7"), 7);
  assert.throws(() => frostBelowSetting("3.5"), /4 to 15/);
  assert.throws(() => frostBelowSetting("7.3"), /half degrees/);
  // Dry run is on unless set off.
  assert.deepEqual([dryRunSetting(undefined), dryRunSetting(true), dryRunSetting(false), dryRunSetting("false")], [true, true, false, false]);
});

test("the window in local time: open, when it opened, and when it next changes; across midnight", () => {
  assert.deepEqual(windowAt({startMin: 120, endMin: 300}, at("01:59")), {open: false, openedAt: null, nextAt: at("02:00")});
  assert.deepEqual(windowAt({startMin: 120, endMin: 300}, at("02:00")), {open: true, openedAt: at("02:00"), nextAt: at("05:00")});
  assert.deepEqual(windowAt({startMin: 120, endMin: 300}, at("05:00")), {open: false, openedAt: null, nextAt: at("02:00", 1)});
  const late = {startMin: 23 * 60, endMin: 120};
  assert.deepEqual(windowAt(late, at("23:30")), {open: true, openedAt: at("23:00"), nextAt: at("02:00", 1)});
  assert.deepEqual(windowAt(late, at("01:00")), {open: true, openedAt: at("23:00", -1), nextAt: at("02:00")});
  assert.deepEqual(windowAt(late, at("12:00")), {open: false, openedAt: null, nextAt: at("23:00")});
});

// The hygiene policy run like the node runs it: a step, and a request remembered as its own.
function hygiene(lastHygieneAt: string | null, dryRun = false) {
  let state: PolicyState = restorePolicy(undefined);
  let last = lastHygieneAt;
  let id = 0;
  // The last request the node knows of: the policy's latest, as the node keeps it.
  let latest: string | null = null;
  return {
    step(nowMs: number, channel: ChannelNow = idle, outcome: CommandRecord["outcome"] | null = null) {
      // A current probe reading, cold (hygiene needs one to judge, #397).
      const step = hygieneStep({settings, dryRun, state, lastHygieneAt: last, channel, command: outcome && latest ? command(latest, outcome) : null, nowMs,
        cylinder: {available: true, observedAt: iso(nowMs), temperatureC: 45}, staleMs: 30 * 60_000});
      if (step.ask) latest = `r${++id}`;
      state = step.ask ? asked(step.state, latest!, nowMs, step.ask) : step.state;
      return step;
    },
    reached(nowMs: number) { last = iso(nowMs); },
    state: () => state
  };
}

test("hygiene: not due is idle; due outside the window waits for it; in the window it boosts hot water", () => {
  const recent = hygiene(iso(at("03:00", -3)));
  assert.deepEqual([recent.step(at("03:00")).shown.state, recent.step(at("03:00")).ask], ["idle", null]);
  const policy = hygiene(iso(at("03:00", -8)));
  const outside = policy.step(at("12:00", -1));
  assert.deepEqual([outside.shown.state, outside.shown.due, outside.ask, outside.recheckAt], ["due", true, null, at("02:00")]);
  const opened = policy.step(at("02:00"));
  assert.deepEqual([opened.shown.state, opened.ask], ["boosting", {boost: {minutes: 60}}]);
  // Never heard of one: due.
  assert.equal(hygiene(null).step(at("02:00")).shown.due, true);
});

test("hygiene: waits while its request is in hand or the receiver boosts; renews when the receiver ends the boost; stops on reaching Hygiene at", () => {
  const policy = hygiene(iso(at("03:00", -8)));
  assert.ok(policy.step(at("02:00")).ask);
  assert.equal(policy.step(at("02:00"), idle, "sent").ask, null, "its request in hand");
  const boosting = policy.step(at("02:01"), {boost: true, running: true, displayMode: "heat"}, "confirmed");
  assert.deepEqual([boosting.shown.state, boosting.ask, boosting.shown.reason], ["boosting", null, "boosting, receiver heating; until 60°C"]);
  // A receiver that doesn't heat is said as such, never that it heated.
  assert.match(policy.step(at("02:05"), {boost: true, running: false, displayMode: "heat"}, "confirmed").shown.reason, /receiver not heating/);
  // The receiver cut the boost short at its schedule change: still due, so renewed.
  const renewed = policy.step(at("02:12"), idle, "confirmed");
  assert.deepEqual([renewed.shown.state, renewed.ask, policy.state().boosts], ["boosting", {boost: {minutes: 60}}, 2]);
  // The probe read 60 °C during its own boost: done, and that boost ended, once.
  policy.reached(at("03:10"));
  const done = policy.step(at("03:10"), {boost: true, running: true, displayMode: "heat"}, "confirmed");
  assert.deepEqual([done.shown.state, done.shown.due, done.ask], ["done", false, {endBoost: true}]);
  assert.equal(policy.step(at("03:11"), {boost: true, running: true, displayMode: "heat"}, "sent").ask, null, "asked once");
  assert.equal(policy.step(at("04:00"), idle, "confirmed").ask, null);
});

test("hygiene: at most a few boosts a window, then failed and said why; the next window starts again; the window's end stops it", () => {
  const policy = hygiene(null);
  for (let i = 0; i < HYGIENE_MAX_BOOSTS; i += 1) assert.ok(policy.step(at("02:00") + i * 30 * 60_000, idle, "confirmed").ask, `boost ${i + 1}`);
  const spent = policy.step(at("04:30"), idle, "confirmed");
  assert.deepEqual([spent.shown.state, spent.ask], ["failed", null]);
  assert.match(spent.shown.reason, /4 boosts this window without reaching 60°C/);
  // The window ended: due, nothing asked.
  assert.deepEqual([policy.step(at("05:00"), idle, "confirmed").shown.state, policy.step(at("05:00")).ask], ["due", null]);
  // The next night: counted afresh.
  assert.ok(policy.step(at("02:00", 1), idle, "confirmed").ask);
  assert.equal(policy.state().boosts, 1);
});

test("hygiene: a failed request isn't asked again for a while; dry run asks nothing and says what it would do", () => {
  const policy = hygiene(null);
  assert.ok(policy.step(at("02:00")).ask);
  const failed = policy.step(at("02:02"), idle, "failed");
  assert.deepEqual([failed.shown.state, failed.ask, failed.recheckAt], ["due", null, at("02:00") + RETRY_GAP_MS]);
  assert.ok(policy.step(at("02:00") + RETRY_GAP_MS, idle, "failed").ask);
  const dry = hygiene(null, true).step(at("02:00"));
  assert.deepEqual([dry.shown.state, dry.ask], ["would boost", null]);
  assert.match(dry.shown.reason, /dry run: would boost hot water 60 min for hygiene/);
});

// Frost, as the node runs it.
function frost(dryRun = false) {
  let state: PolicyState = restorePolicy(undefined);
  return {
    step(temperatureC: number | null, nowMs = at("03:00"), channel: ChannelNow = idle, outcome: CommandRecord["outcome"] | null = null) {
      const temperature = frostTemperature({roomC: temperatureC, receiverC: null, receiverFrozen: null, receiverProblem: null});
      const step = frostStep({floorC: 7, dryRun, state, temperature, channel, command: outcome && state.pendingId ? command(state.pendingId, outcome) : null, nowMs});
      state = step.ask ? asked(step.state, "f", nowMs) : step.state;
      return step;
    }
  };
}

test("frost: the temperature it judges, from each source in turn, or unknown, when it does nothing", () => {
  assert.deepEqual(frostTemperature({roomC: 6.5, receiverC: 18, receiverFrozen: false, receiverProblem: false}), {temperatureC: 6.5, source: "room sensor"});
  assert.deepEqual(frostTemperature({roomC: null, receiverC: 6, receiverFrozen: false, receiverProblem: false}), {temperatureC: 6, source: "receiver"});
  assert.deepEqual(frostTemperature({roomC: null, receiverC: 6, receiverFrozen: true, receiverProblem: false}), {temperatureC: null, why: "the receiver's room temperature is frozen"});
  assert.deepEqual(frostTemperature({roomC: null, receiverC: 6, receiverFrozen: false, receiverProblem: true}), {temperatureC: null, why: "the receiver isn't reporting"});
  assert.deepEqual(frostTemperature({roomC: null, receiverC: null, receiverFrozen: null, receiverProblem: false}), {temperatureC: null, why: "no room temperature"});
  const unknown = frost().step(null);
  assert.deepEqual([unknown.shown.state, unknown.ask], ["unknown", null]);
  assert.match(unknown.shown.reason, /no room temperature: frost protection can't judge, and does nothing/);
  assert.equal(frostStep({floorC: null, dryRun: false, state: restorePolicy(undefined), temperature: {temperatureC: 2, source: "receiver"}, channel: idle, command: null, nowMs: 0}).shown.state, "off");
});

test("frost: below the floor it boosts to a degree above it, renews when the receiver ends it, and stops a degree above", () => {
  const policy = frost();
  assert.equal(policy.step(7.5).shown.state, "ok");
  const below = policy.step(6.5);
  assert.deepEqual([below.shown.state, below.ask], ["boosting", {boost: {minutes: 60, setpointC: 7 + FROST_MARGIN_C}}]);
  assert.match(below.shown.reason, /6.5°C from the room sensor, below 7°C/);
  assert.equal(policy.step(6.6, at("03:01"), idle, "sent").ask, null);
  assert.equal(policy.step(7.2, at("03:10"), {boost: true, running: true, displayMode: "heat"}, "confirmed").ask, null);
  // Between the floor and a degree above, the boost ended by the receiver: renewed.
  assert.deepEqual(policy.step(7.4, at("03:20"), idle, "confirmed").ask, {boost: {minutes: 60, setpointC: 8}});
  // A degree above: stops.
  const warm = policy.step(8, at("03:40"), idle, "confirmed");
  assert.deepEqual([warm.shown.state, warm.ask], ["ok", null]);
  assert.equal(policy.step(7.5, at("03:50")).ask, null, "above the floor again: not active until below it");
});

test("frost: boosted but the receiver stays idle is said as not heating, never as heated; dry run asks nothing", () => {
  const policy = frost();
  assert.ok(policy.step(6).ask);
  const start = at("03:05");
  assert.equal(policy.step(6, start, {boost: true, running: false, displayMode: "heat"}, "confirmed").shown.state, "boosting");
  const idleNow = policy.step(6, start + IDLE_GRACE_MS, {boost: true, running: false, displayMode: "heat"}, "confirmed");
  assert.deepEqual([idleNow.shown.state, idleNow.ask], ["not heating", null]);
  assert.match(idleNow.shown.reason, /frost boost requested but receiver not heating/);
  const dry = frost(true).step(5);
  assert.deepEqual([dry.shown.state, dry.ask], ["would boost", null]);
  assert.match(dry.shown.reason, /dry run: would boost heating to 8°C for 60 min/);
});

test("a confirmed boost isn't renewed until the receiver has been seen boosting; never seen, it's asked again after a while", () => {
  const policy = hygiene(null);
  assert.ok(policy.step(at("02:00")).ask);
  // The result came before the reading: still the old reading, not boosting.
  assert.equal(policy.step(at("02:01"), idle, "confirmed").ask, null);
  // Never seen boosting: asked again once the gap has passed.
  assert.ok(policy.step(at("02:00") + RETRY_GAP_MS, idle, "confirmed").ask);
});

test("hygiene reached: its own boost ended once; a boost it didn't start never; an end that failed said, not asked again; dry run sends nothing", () => {
  // A Home Assistant boost running when the probe reaches 60 °C: the last request is the control's, not the policy's.
  const manual = hygiene(iso(at("03:00", -8)));
  assert.ok(manual.step(at("02:00")).ask);
  manual.reached(at("02:30"));
  const notOurs = hygieneStep({settings, dryRun: false, state: manual.state(), lastHygieneAt: iso(at("02:30")), channel: {boost: true, running: true, displayMode: "heat"},
    command: command("control-1", "confirmed"), nowMs: at("02:30")});
  assert.deepEqual([notOurs.shown.state, notOurs.ask], ["done", null]);
  // Its end request failed: said, and not asked again.
  let state = restorePolicy({pendingId: "r1", seenBoost: true, ownBoostRunning: true, windowOpenedAt: at("02:00")});
  const reached = iso(at("02:40"));
  const end = hygieneStep({settings, dryRun: false, state, lastHygieneAt: reached, channel: {boost: true, running: true, displayMode: "heat"}, command: command("r1", "confirmed"), nowMs: at("02:40")});
  assert.deepEqual(end.ask, {endBoost: true});
  state = asked(end.state, "e1", at("02:40"), end.ask);
  const failed = hygieneStep({settings, dryRun: false, state, lastHygieneAt: reached, channel: {boost: true, running: true, displayMode: "heat"},
    command: {...command("e1", "failed"), reason: "no-read-back"}, nowMs: at("02:42")});
  assert.deepEqual([failed.shown.state, failed.ask], ["done", null]);
  assert.match(failed.shown.reason, /ending its boost failed \(no-read-back\)/);
  // Dry run: never asked for a boost, so never ends one.
  const dry = hygiene(null, true);
  dry.step(at("02:00"));
  dry.reached(at("02:30"));
  assert.equal(dry.step(at("02:30"), {boost: true, running: true, displayMode: "heat"}).ask, null);
});

test("in off, hygiene asks nothing and says hot water is off (#394)", () => {
  const off: ChannelNow = {boost: false, running: false, displayMode: "off"};
  const policy = hygiene(null);
  const step = policy.step(at("02:00"), off);
  assert.deepEqual([step.shown.state, step.ask], ["hot water off", null]);
  assert.match(step.shown.reason, /hot water is off/);
  // Also in dry run: it says why, not that it would boost.
  assert.equal(hygiene(null, true).step(at("02:00"), off).shown.state, "hot water off");
});

test("frost over the heating's off: heat to the floor + 1 (never a boost into off), off again once there; a person's change in between is left alone (#395)", () => {
  const off: ChannelNow = {boost: false, running: false, displayMode: "off", targetOff: true, setpointC: null};
  const heated: ChannelNow = {boost: false, running: true, displayMode: "heat", targetOff: false, setpointC: 8};
  const step = (state: PolicyState, t: number, channel: ChannelNow, command: CommandRecord | null, nowMs = at("03:00")) =>
    frostStep({floorC: 7, dryRun: false, state, temperature: {temperatureC: t, source: "room sensor"}, channel, command, nowMs});
  // Off, 5 °C: heat at 8.
  let s = restorePolicy(undefined);
  const cold = step(s, 5, off, null);
  assert.deepEqual(cold.ask, {mode: "heat", setpointC: 8});
  s = asked(cold.state, "f1", at("03:00"), cold.ask);
  // Heating, still below: nothing more.
  assert.equal(step(s, 6, heated, command("f1", "confirmed"), at("03:20")).ask, null);
  // Back at 8: off again, as it was.
  const warm = step(s, 8, heated, command("f1", "confirmed"), at("04:00"));
  assert.deepEqual([warm.shown.state, warm.ask], ["ok", {mode: "off"}]);
  // A person's change in between (their Mode auto): off is never restored.
  let p = asked(step(restorePolicy(undefined), 5, off, null).state, "f1", at("03:00"), {mode: "heat", setpointC: 8});
  const person = {...command("control-1", "confirmed"), at: new Date(at("03:30")).toISOString()};
  p = step(p, 7.5, {...heated, displayMode: "auto"}, person, at("03:31")).state;
  assert.equal(step(p, 8.5, {...heated, displayMode: "auto"}, person, at("04:30")).ask, null);
  // Or in the receiver's own app (ours still the last request, but the mode no longer the heat it asked for).
  let app = asked(step(restorePolicy(undefined), 5, off, null).state, "f1", at("03:00"), {mode: "heat", setpointC: 8});
  app = step(app, 7.5, {...heated, displayMode: "auto"}, command("f1", "confirmed"), at("03:31")).state;
  assert.equal(step(app, 8.5, {...heated, displayMode: "auto"}, command("f1", "confirmed"), at("04:30")).ask, null);
  // Dry run says what it would do.
  const dry = frostStep({floorC: 7, dryRun: true, state: restorePolicy(undefined), temperature: {temperatureC: 5, source: "room sensor"}, channel: off, command: null, nowMs: at("03:00")});
  assert.deepEqual([dry.shown.state, dry.ask], ["would boost", null]);
  assert.match(dry.shown.reason, /would heat to 8°C \(heating off, below frost floor/);
});

test("frost never lowers the receiver's target, leaves a heating receiver alone, and waits after anyone else's request (#395)", () => {
  // The schedule at 21 °C, the house at 6.5 °C, heating: nothing asked.
  const policy = frost();
  const heating = policy.step(6.5, at("06:00"), {boost: false, running: true, displayMode: "auto", setpointC: 21, targetOff: false});
  assert.deepEqual([heating.shown.state, heating.ask], ["ok", null]);
  assert.match(heating.shown.reason, /already heating to 21°C/);
  // Aiming at 21 but not yet firing: still nothing (a boost to 8 °C would lower it).
  const aiming = frost().step(6.5, at("06:00"), {boost: false, running: false, displayMode: "auto", setpointC: 21, targetOff: false});
  assert.deepEqual([aiming.shown.state, aiming.ask], ["ok", null]);
  // A colder room sensor while the receiver heats: never renewed, hour after hour.
  for (let hour = 0; hour < 4; hour += 1) {
    assert.equal(policy.step(5, at("06:00") + hour * 3_600_000, {boost: false, running: true, displayMode: "auto", setpointC: 20, targetOff: false}).ask, null);
  }
  // In a schedule's off period (target off) and idle: it asks, never below the floor + 1.
  assert.deepEqual(frost().step(6.5, at("03:00"), {boost: false, running: false, displayMode: "auto", setpointC: null, targetOff: true}).ask, {boost: {minutes: 60, setpointC: 8}});
  // A person's request a minute ago (the last the node knows of, not frost's): it waits 10 minutes.
  const person = {id: "control-1", request: "mode auto", outcome: "confirmed" as const, reason: null, at: new Date(at("03:00")).toISOString(), generation: 2};
  const waits = frostStep({floorC: 7, dryRun: false, state: restorePolicy(undefined), temperature: {temperatureC: 6, source: "receiver"},
    channel: {boost: false, running: false, displayMode: "auto", targetOff: true}, command: person, nowMs: at("03:01")});
  assert.deepEqual([waits.shown.state, waits.ask, waits.recheckAt], ["waiting", null, at("03:00") + RETRY_GAP_MS]);
  const after = frostStep({floorC: 7, dryRun: false, state: restorePolicy(undefined), temperature: {temperatureC: 6, source: "receiver"},
    channel: {boost: false, running: false, displayMode: "auto", targetOff: true}, command: person, nowMs: at("03:00") + RETRY_GAP_MS});
  assert.ok(after.ask, "after the wait, it asks");
});

test("hygiene needs a current probe reading to boost; after 2 windows in a row not reaching Hygiene at, it stops and says why (#397)", () => {
  const due = {settings, dryRun: false, lastHygieneAt: null, channel: idle, command: null, staleMs: 30 * 60_000};
  for (const cylinder of [null, {available: false, observedAt: iso(at("01:59")), temperatureC: null}, {available: true, observedAt: iso(at("01:00")), temperatureC: 45}]) {
    const step = hygieneStep({...due, state: restorePolicy(undefined), nowMs: at("02:00"), cylinder});
    assert.deepEqual([step.shown.state, step.ask], ["no reading", null], JSON.stringify(cylinder));
    assert.match(step.shown.reason, /no cylinder reading/);
  }
  // Two nights boosting without reaching 60 °C: the third night it asks nothing, and says why.
  const policy = hygiene(null);
  assert.ok(policy.step(at("02:00")).ask, "night 1");
  assert.ok(policy.step(at("02:00", 1)).ask, "night 2");
  const third = policy.step(at("02:00", 2));
  assert.deepEqual([third.shown.state, third.ask], ["failed", null]);
  assert.match(third.shown.reason, /hygiene not reached in 2 nights: check the probe and the cylinder thermostat/);
  // Reached (a probe reading of 60 °C): it starts again.
  policy.reached(at("12:00", 2));
  assert.equal(policy.step(at("13:00", 2)).shown.state, "done");
  assert.equal(policy.state().missedWindows, 0);
});

test("frost's override of off: restored only while the receiver shows its own heat; a person's boost or setpoint is theirs (#405 M1)", () => {
  const off: ChannelNow = {boost: false, running: false, displayMode: "off", targetOff: true, setpointC: null};
  const heated: ChannelNow = {boost: false, running: true, displayMode: "heat", targetOff: false, setpointC: 8};
  const step = (state: PolicyState, t: number, channel: ChannelNow, command: CommandRecord | null, nowMs = at("04:00")) =>
    frostStep({floorC: 7, dryRun: false, state, temperature: {temperatureC: t, source: "room sensor"}, channel, command, nowMs});
  const overridden = asked(step(restorePolicy(undefined), 5, off, null, at("03:00")).state, "f1", at("03:00"), {mode: "heat", setpointC: 8});
  // The person's manual heat at 20 °C, or a boost, in the receiver's app: the reading still says heat.
  for (const theirs of [{...heated, setpointC: 20}, {...heated, boost: true}]) {
    const warm = step(overridden, 8.5, theirs, command("f1", "confirmed"));
    assert.equal(warm.ask, null, JSON.stringify(theirs));
    assert.equal(warm.state.offOverrideId, null);
  }
  // Its own heat at 8: off again.
  assert.deepEqual(step(overridden, 8.5, heated, command("f1", "confirmed")).ask, {mode: "off"});
});

test("a request with no result long after it was sent is lost: failed, so the policy can ask again (#405 M2)", () => {
  const step = (state: PolicyState, command: CommandRecord | null, nowMs: number) =>
    frostStep({floorC: 7, dryRun: false, state, temperature: {temperatureC: 5, source: "room sensor"}, channel: idle, command, nowMs});
  const first = step(restorePolicy(undefined), null, at("02:00"));
  assert.ok(first.ask && "boost" in first.ask);
  const s = asked(first.state, "f1", at("02:00"), first.ask);
  const sent = {...command("f1", "sent"), at: iso(at("02:00"))};
  // In hand while the request loop could still answer.
  assert.equal(step(s, sent, at("02:05")).ask, null);
  // Long after: lost, asked again.
  const later = step(s, sent, at("02:00") + RETRY_GAP_MS + 1000);
  assert.ok(later.ask && "boost" in later.ask, JSON.stringify(later.shown));
});

test("frost and hygiene ask nothing while the receiver's mode isn't known yet (#405 M3)", () => {
  const unknown: ChannelNow = {boost: null, running: null, displayMode: null};
  const frosty = frostStep({floorC: 7, dryRun: false, state: restorePolicy(undefined), temperature: {temperatureC: 5, source: "room sensor"}, channel: unknown,
    command: null, nowMs: at("03:00")});
  assert.deepEqual([frosty.ask, frosty.shown.state], [null, "unknown"]);
  assert.match(frosty.shown.reason, /waiting for the receiver's reading/);
  const hygiene = hygieneStep({settings, dryRun: false, state: restorePolicy(undefined), lastHygieneAt: null, channel: unknown, command: null, nowMs: at("02:30"),
    cylinder: {available: true, temperatureC: 45, observedAt: iso(at("02:29"))}, staleMs: 0});
  assert.equal(hygiene.ask, null);
  assert.match(hygiene.shown.reason, /waiting for the receiver's reading/);
});

test("frost keeps its override of off across a lost result, retries a failed restore a few times, and says so (#405 M4, L1)", () => {
  const off: ChannelNow = {boost: false, running: false, displayMode: "off", targetOff: true, setpointC: null};
  const heated: ChannelNow = {boost: false, running: true, displayMode: "heat", targetOff: false, setpointC: 8};
  const step = (state: PolicyState, t: number, channel: ChannelNow, command: CommandRecord | null, nowMs: number) =>
    frostStep({floorC: 7, dryRun: false, state, temperature: {temperatureC: t, source: "room sensor"}, channel, command, nowMs});
  let s = asked(step(restorePolicy(undefined), 5, off, null, at("03:00")).state, "f1", at("03:00"), {mode: "heat", setpointC: 8});
  // (a) Its heat took, but the result was lost (failed): the reading shows its heat, so the override is kept.
  const lost = step(s, 6, heated, command("f1", "failed"), at("03:20"));
  assert.equal(lost.state.offOverrideId, "f1");
  assert.equal(lost.shown.state, "boosting");
  // L1: the receiver idle for a while under the override: not heating, said.
  const idleHeat = {...heated, running: false};
  const idleFrom = step(lost.state, 6, idleHeat, command("f1", "confirmed"), at("03:30")).state;
  assert.equal(step(idleFrom, 6, idleHeat, command("f1", "confirmed"), at("03:30") + IDLE_GRACE_MS).shown.state, "not heating");
  // (b) Warm again: off asked; the override kept until that's confirmed.
  const warm = step(lost.state, 8, heated, command("f1", "confirmed"), at("04:00"));
  assert.deepEqual(warm.ask, {mode: "off"});
  s = asked(warm.state, "r1", at("04:00"), warm.ask);
  assert.equal(s.offOverrideId, "f1");
  // Its restore failed: said, asked again after the gap, at most a few times.
  let now = at("04:01");
  const failed = step(s, 8, heated, command("r1", "failed"), now);
  assert.deepEqual([failed.ask, failed.shown.state], [null, "not heating"]);
  assert.match(failed.shown.reason, /heating left on at 8°C: restore to off failed/);
  for (let tries = 1; tries < FROST_RESTORE_TRIES; tries++) {
    now = (s.lastAskAt ?? 0) + RETRY_GAP_MS;
    const again = step(s, 8, heated, command(`r${tries}`, "failed"), now);
    assert.deepEqual(again.ask, {mode: "off"}, `try ${tries + 1}`);
    s = asked(again.state, `r${tries + 1}`, now, again.ask);
  }
  const gaveUp = step(s, 8, heated, command(`r${FROST_RESTORE_TRIES}`, "failed"), now + RETRY_GAP_MS);
  assert.equal(gaveUp.ask, null);
  assert.match(gaveUp.shown.reason, /restore to off failed 3 times; set the Mode/);
  // The receiver off after all: done.
  assert.equal(step(s, 8, off, command(`r${FROST_RESTORE_TRIES}`, "failed"), now + RETRY_GAP_MS).state.offOverrideId, null);
  // (c) No record of it (a redeploy with memory context), the receiver in manual heat at exactly the frost floor + 1: said, not undone.
  const fresh = step(restorePolicy(undefined), 6.5, heated, null, at("05:00"));
  assert.equal(fresh.ask, null);
  assert.match(fresh.shown.reason, /manual heat at the frost floor's 8°C; if frost protection set it, set the Mode/);
});
