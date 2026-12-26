"use strict";

// Requests to a Zigbee2MQTT heating receiver (lib/z2m-heating-requests.ts),
// through the zigbee2mqtt heating node's reducer: the exact /set for each,
// confirmed only from a fresh read-back, sent again and failed, refusals,
// and nothing written without a request.

import assert from "node:assert/strict";
import test from "node:test";
import {transitionZ2mHeating, type HeatingReading, type Z2mHeatingEvent, type Z2mHeatingState} from "../lib/z2m-heating";
import {parseRequest, type HeatingResult} from "../lib/heating-requests";
import {currentTarget} from "../lib/heating-target";
import {SETPOINT_SETTLE_MS, WATER_BOOST_MINUTES, writeFor} from "../lib/z2m-heating-requests";
import {HYGIENE_BOOST_MINUTES} from "../lib/heating-policies";

const config = {baseTopic: "z2m", friendlyName: "boiler/receiver"};
const START = Date.UTC(2026, 11, 22, 12, 0);

// A receiver driven through the reducer: messages, requests and its timer, at times from START.
function receiver() {
  let state: Partial<Z2mHeatingState> | undefined;
  const published: Array<{topic: string; payload: Record<string, unknown>}> = [];
  const results: HeatingResult[] = [];
  const step = (event: Z2mHeatingEvent, seconds: number) => {
    const out = transitionZ2mHeating(state, event, config, new Date(START + seconds * 1000));
    state = out.state;
    published.push(...out.publications.map(({topic, payload}) => ({topic, payload: JSON.parse(String(payload)) as Record<string, unknown>})));
    results.push(...out.results);
    return out;
  };
  return {
    published, results,
    state: () => state as Z2mHeatingState,
    report: (fields: Record<string, unknown>, seconds: number) => step({kind: "message", topic: "z2m/boiler/receiver", payload: JSON.stringify(fields)}, seconds),
    request: (request: Record<string, unknown>, seconds: number) => step({kind: "request", request: {kind: "request", ...request}}, seconds),
    tick: (seconds: number) => step({kind: "tick"}, seconds),
    availability: (online: boolean, seconds: number) => step({kind: "message", topic: "z2m/boiler/receiver/availability", payload: JSON.stringify({state: online ? "online" : "offline"})}, seconds),
    start: (seconds: number) => step({kind: "start"}, seconds),
    sets: () => published.filter(({topic}) => topic === "z2m/boiler/receiver/set").map(({payload}) => payload),
    // Its read-backs and reads, its schedule reads aside (scheduleGets).
    gets: () => published.filter(({topic, payload}) => topic === "z2m/boiler/receiver/get" && !Object.keys(payload).some((key) => key.startsWith("weekly_schedule")))
      .map(({payload}) => payload),
    scheduleGets: () => published.filter(({topic, payload}) => topic === "z2m/boiler/receiver/get" && Object.keys(payload).some((key) => key.startsWith("weekly_schedule")))
      .map(({payload}) => payload),
    outcomes: () => results.map(({outcome, reason}) => reason ? `${outcome} (${reason})` : outcome)
  };
}

const heatOff = {system_mode_heat: "off", temperature_setpoint_hold_heat: false, temperature_setpoint_hold_duration_heat: 0, occupied_heating_setpoint_heat: 1,
  running_state_heat: "idle", local_temperature_heat: 18.4};

test("each request is one /set of the documented endpoint properties; never a hold of 65535", () => {
  const sent = (request: Record<string, unknown>, before: Record<string, unknown> | null = {mode: "heat", setpointC: null}, beforeBoost?: {mode: "auto" | "heat" | "off"; setpointC: number | null}) => {
    const parsed = parseRequest({id: "r", generation: 1, ...request});
    assert.ok("request" in parsed, JSON.stringify(parsed));
    const write = writeFor(parsed.request, before as never, beforeBoost);
    return "write" in write ? write.write : write;
  };
  // Auto, the schedule: heat with the hold off and stopped; never system_mode auto.
  assert.deepEqual(sent({channel: "heat", mode: "auto"}), {system_mode_heat: "heat", temperature_setpoint_hold_heat: 0, temperature_setpoint_hold_duration_heat: 0});
  assert.deepEqual(sent({channel: "water", mode: "auto"}), {system_mode_water: "heat", temperature_setpoint_hold_water: 0, temperature_setpoint_hold_duration_water: 0});
  assert.deepEqual(sent({channel: "heat", mode: "off"}), {system_mode_heat: "off", temperature_setpoint_hold_heat: 0});
  assert.deepEqual(sent({channel: "heat", mode: "heat", setpointC: 20.5}), {system_mode_heat: "heat", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 20.5});
  // Heat with no setpoint asked: the receiver's own, while it's a real one; off's 1 °C isn't.
  assert.deepEqual(sent({channel: "heat", mode: "heat"}, {setpointC: 19}), {system_mode_heat: "heat", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 19});
  assert.deepEqual(sent({channel: "heat", mode: "heat"}, {setpointC: 1}), {refused: "heat needs a setpoint: the receiver doesn't hold one, so ask with setpointC"});
  assert.deepEqual(sent({channel: "water", mode: "heat"}), {system_mode_water: "heat", temperature_setpoint_hold_water: 1});
  assert.deepEqual(sent({channel: "heat", setpointC: 21}), {occupied_heating_setpoint_heat: 21});
  assert.deepEqual(sent({channel: "heat", boost: {minutes: 30, setpointC: 22}}),
    {system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: 1, temperature_setpoint_hold_duration_heat: 30, occupied_heating_setpoint_heat: 22});
  assert.deepEqual(sent({channel: "heat", boost: {minutes: 60}}), {system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: 1, temperature_setpoint_hold_duration_heat: 60});
  assert.deepEqual(sent({channel: "water", boost: {minutes: 60}}), {system_mode_water: "emergency_heating", temperature_setpoint_hold_water: 1, temperature_setpoint_hold_duration_water: 60});
  // This kind of receiver boosts hot water for exactly 60 minutes: any other length is refused, never written. The heating keeps any length.
  for (const minutes of [30, 59, 61, 90, 120]) {
    assert.deepEqual(sent({channel: "water", boost: {minutes}}), {refused: "this receiver boosts hot water for exactly 60 minutes"}, String(minutes));
  }
  assert.deepEqual(sent({channel: "heat", boost: {minutes: 30, setpointC: 22}}),
    {system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 22, temperature_setpoint_hold_duration_heat: 30});
  // No reading yet, so its mode not known: a boost or a hold isn't written (it may be off); a mode is.
  const unknown = {refused: "the channel's mode isn't known yet: wait for a reading"};
  assert.deepEqual(sent({channel: "heat", boost: {minutes: 60}}, null), unknown);
  assert.deepEqual(sent({channel: "heat", hold: {setpointC: 21, until: "2026-12-23T12:00:00.000Z"}}, null), unknown);
  assert.deepEqual(sent({channel: "heat", mode: "auto"}, null), {system_mode_heat: "heat", temperature_setpoint_hold_heat: 0, temperature_setpoint_hold_duration_heat: 0});
  // Ending a boost: the mode it had before, which clears the hold.
  const boosting = {mode: "emergency_heating", setpointC: 21, hold: true};
  assert.deepEqual(sent({channel: "heat", endBoost: true}, boosting, {mode: "auto", setpointC: 18}), {system_mode_heat: "heat", temperature_setpoint_hold_heat: 0, temperature_setpoint_hold_duration_heat: 0});
  assert.deepEqual(sent({channel: "heat", endBoost: true}, boosting, {mode: "heat", setpointC: 19.5}),
    {system_mode_heat: "heat", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 19.5});
  assert.deepEqual(sent({channel: "heat", endBoost: true}, boosting), {refused: "its mode before the boost isn't known: ask for a mode instead"});
  assert.deepEqual(sent({channel: "heat", endBoost: true}, {mode: "auto", hold: false}, {mode: "auto", setpointC: 18}), {refused: "there's no boost to end"});
  // No request writes an indefinite hold, or any duration but a boost's, or auto's 0 (the hold stopped).
  assert.equal((sent({channel: "heat", mode: "auto"}) as Record<string, unknown>).temperature_setpoint_hold_duration_heat, 0);
  for (const request of [{mode: "heat", setpointC: 20}, {mode: "off"}, {setpointC: 20}]) {
    assert.ok(!Object.keys(sent({channel: "heat", ...request})).some((key) => key.includes("duration")), JSON.stringify(request));
  }
});

test("a request is checked: anything else is refused with its reason", () => {
  const refused = (request: Record<string, unknown>) => {
    const parsed = parseRequest(request);
    return "refused" in parsed ? parsed.refused : "taken";
  };
  const base = {channel: "heat", id: "r", generation: 1};
  assert.equal(refused({...base, mode: "auto"}), "taken");
  assert.match(refused({id: "r", generation: 1, mode: "auto"}), /channel "heat" or "water"/);
  assert.match(refused({channel: "heat", generation: 1, mode: "auto"}), /needs an id/);
  assert.match(refused({channel: "heat", id: "r", generation: 0, mode: "auto"}), /generation/);
  assert.match(refused({...base, mode: "boost"}), /auto, heat or off/);
  assert.match(refused({...base, mode: "auto", boost: {minutes: 30}}), /asks one thing/);
  assert.match(refused({...base}), /asks one thing/);
  assert.match(refused({...base, setpointC: 4.5}), /5 to 32 °C in half degrees/);
  assert.match(refused({...base, setpointC: 20.3}), /half degrees/);
  assert.match(refused({...base, setpointC: 33}), /5 to 32/);
  assert.match(refused({...base, channel: "water", setpointC: 20}), /water channel has no setpoint/);
  assert.match(refused({...base, mode: "auto", setpointC: 20}), /only heat/);
  assert.match(refused({...base, boost: {minutes: 0}}), /1 to 360/);
  assert.match(refused({...base, boost: {minutes: 361}}), /1 to 360/);
  assert.match(refused({...base, boost: {minutes: 65535}}), /1 to 360/);
  assert.match(refused({...base, boost: {minutes: 30.5}}), /1 to 360/);
  assert.match(refused({...base, channel: "water", boost: {minutes: 30, setpointC: 22}}), /hot water boost has no setpoint/);
  assert.match(refused({...base, endBoost: false}), /endBoost must be true/);
});

test("confirmed only from a fresh read-back: Zigbee2MQTT's echo of the set, and its cached state, don't confirm", () => {
  const r = receiver();
  r.report(heatOff, 0);
  r.request({channel: "heat", id: "a", generation: 1, mode: "heat", setpointC: 21}, 1);
  assert.deepEqual(r.sets(), [{system_mode_heat: "heat", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 21}]);
  // Zigbee2MQTT echoes what was set, before any read-back: not confirmed.
  r.report({...heatOff, system_mode_heat: "heat", temperature_setpoint_hold_heat: true, occupied_heating_setpoint_heat: 21}, 2);
  r.tick(6);
  assert.deepEqual(r.outcomes(), ["sent"]);
  // The read-back, of the channel's mode, hold, duration and setpoint.
  assert.deepEqual(r.gets(), [{system_mode_heat: "", temperature_setpoint_hold_heat: "", temperature_setpoint_hold_duration_heat: "", occupied_heating_setpoint_heat: ""}]);
  // Nothing heard since the read-back went: the cached state, matching or not, confirms nothing.
  r.tick(11);
  assert.deepEqual(r.outcomes(), ["sent"]);
  assert.equal(r.gets().length, 2, "read back again");
  // The receiver's answer: confirmed, as read back.
  r.report({system_mode_heat: "heat", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 65535, occupied_heating_setpoint_heat: 21}, 12);
  r.tick(16);
  assert.deepEqual(r.outcomes(), ["sent", "confirmed"]);
  assert.deepEqual(r.results.at(-1)!.observed, {mode: "heat", hold: true, holdDurationMin: 65535, setpointC: 21, targetOff: false, displayMode: "heat", boost: false, boostMinutesLeft: null});
  // Done: nothing more sent.
  r.tick(60);
  assert.equal(r.sets().length, 1);
  assert.equal(r.gets().length, 2);
});

test("a boost with no setpoint is confirmed by its mode and hold; its duration and setpoint are reported as read back, null included", () => {
  const r = receiver();
  // On auto: a boost into an off channel is refused (#394).
  r.report({...heatOff, system_mode_heat: "heat"}, 0);
  r.request({channel: "heat", id: "b", generation: 1, boost: {minutes: 2}}, 1);
  r.tick(6);
  // As a receiver has answered: the hold's duration unreadable, and the setpoint not kept.
  r.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: null, occupied_heating_setpoint_heat: 1}, 7);
  r.tick(11);
  assert.deepEqual(r.outcomes(), ["sent", "confirmed"]);
  // The 1 °C it read back is the receiver's off, said as such (#393).
  assert.deepEqual(r.results.at(-1)!.observed, {mode: "emergency_heating", hold: true, holdDurationMin: null, setpointC: null, targetOff: true, displayMode: "heat", boost: true, boostMinutesLeft: null});
});

test("not confirmed: read back again, sent again at the deadline, then failed with what was read back; or with no answer at all", () => {
  const r = receiver();
  r.report(heatOff, 0);
  r.request({channel: "heat", id: "c", generation: 1, mode: "auto"}, 0);
  // The receiver answers every read-back, still off.
  for (let seconds = 5; seconds <= 90; seconds += 5) {
    r.tick(seconds);
    r.report({system_mode_heat: "off", temperature_setpoint_hold_heat: false}, seconds + 1);
  }
  assert.deepEqual(r.outcomes(), ["sent", "retry (not-confirmed)", "retry (not-confirmed)", "failed (read-back-differs)"]);
  assert.equal(r.sets().length, 3, "three sends in all");
  assert.deepEqual(r.results.at(-1)!.observed?.mode, "off");
  assert.equal(r.state().requests.heat, undefined);
  // Never answered: failed, saying so.
  const quiet = receiver();
  quiet.report({...heatOff, system_mode_water: "heat"}, 0);
  quiet.request({channel: "water", id: "d", generation: 1, boost: {minutes: 60}}, 0);
  for (let seconds = 5; seconds <= 90; seconds += 5) quiet.tick(seconds);
  assert.deepEqual(quiet.outcomes(), ["sent", "retry (not-confirmed)", "retry (not-confirmed)", "failed (no-read-back)"]);
});

test("generations: a newer request supersedes the one in hand; an older one, or another with the same generation, is refused; a repeat is ignored", () => {
  const r = receiver();
  r.report(heatOff, 0);
  r.request({channel: "heat", id: "e", generation: 5, mode: "auto"}, 0);
  r.request({channel: "heat", id: "e", generation: 5, mode: "auto"}, 1);
  assert.equal(r.sets().length, 1, "a repeat sends nothing");
  r.request({channel: "heat", id: "f", generation: 6, mode: "off"}, 2);
  assert.deepEqual(r.results.map(({id, outcome}) => `${id} ${outcome}`), ["e sent", "e superseded", "f sent"]);
  r.request({channel: "heat", id: "g", generation: 4, mode: "auto"}, 3);
  r.request({channel: "heat", id: "h", generation: 6, mode: "auto"}, 3);
  assert.deepEqual(r.outcomes().slice(-2), ["refused (older-generation)", "refused (generation-conflict)"]);
  assert.equal(r.sets().length, 2);
  // The other channel is its own.
  r.request({channel: "water", id: "w", generation: 1, mode: "off"}, 4);
  assert.equal(r.results.at(-1)!.outcome, "sent");
});

test("a request refused as sent: said, and nothing written; ending a boost from the mode it had before", () => {
  const r = receiver();
  const out = r.request({channel: "heat", id: "x", generation: 1, setpointC: 40}, 0);
  assert.match(String(out.refused), /5 to 32/);
  assert.deepEqual(r.outcomes(), ["refused (a setpoint is 5 to 32 °C in half degrees)"]);
  assert.equal(r.sets().length, 0);
  // Its mode before a boost started elsewhere: auto, then boosting; ended back to auto.
  r.report({system_mode_heat: "auto", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 19}, 1);
  r.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true}, 2);
  r.request({channel: "heat", id: "y", generation: 2, endBoost: true}, 3);
  assert.deepEqual(r.sets(), [{system_mode_heat: "heat", temperature_setpoint_hold_heat: 0, temperature_setpoint_hold_duration_heat: 0}]);
});

test("nothing is written without a request: readings, reports and its timer only ever read", () => {
  const r = receiver();
  r.report(heatOff, 0);
  for (let seconds = 5; seconds < 600; seconds += 5) r.tick(seconds);
  r.report({...heatOff, system_mode_heat: "auto"}, 600);
  assert.deepEqual([r.sets(), r.gets(), r.results], [[], [], []]);
});

test("a restart mid-request: the request in hand is saved with its state, and carries on", () => {
  const r = receiver();
  r.report(heatOff, 0);
  r.request({channel: "heat", id: "z", generation: 1, mode: "off"}, 0);
  const saved = JSON.parse(JSON.stringify(r.state())) as Z2mHeatingState;
  const started = transitionZ2mHeating(saved, {kind: "start"}, config, new Date(START + 2000));
  assert.equal(started.state.requests.heat?.id, "z");
  const read = transitionZ2mHeating(started.state, {kind: "tick"}, config, new Date(START + 5000));
  assert.deepEqual(read.publications.filter(({payload}) => !String(payload).includes("weekly_schedule")).map(({topic}) => topic), ["z2m/boiler/receiver/get"]);
  const heard = transitionZ2mHeating(read.state, {kind: "message", topic: "z2m/boiler/receiver", payload: JSON.stringify(heatOff)}, config, new Date(START + 6000));
  const done = transitionZ2mHeating(heard.state, {kind: "tick"}, config, new Date(START + 10_000));
  assert.deepEqual(done.results.map(({outcome}) => outcome), ["confirmed"]);
});

test("auto (#388): heat with the hold off, confirmed only by that; a read-back of system_mode auto doesn't confirm it; both channels", () => {
  for (const channel of ["heat", "water"] as const) {
    const p = (name: string) => `${name}_${channel}`;
    const r = receiver();
    r.report({[p("system_mode")]: "off", [p("temperature_setpoint_hold")]: false}, 0);
    r.request({channel, id: `auto-${channel}`, generation: 1, mode: "auto"}, 0);
    assert.deepEqual(r.sets(), [{[p("system_mode")]: "heat", [p("temperature_setpoint_hold")]: 0, [p("temperature_setpoint_hold_duration")]: 0}]);
    // The receiver reads back system_mode auto: not the schedule on this receiver, so not confirmed.
    for (let seconds = 5; seconds <= 30; seconds += 5) {
      r.tick(seconds);
      r.report({[p("system_mode")]: "auto", [p("temperature_setpoint_hold")]: false}, seconds + 1);
    }
    assert.ok(!r.outcomes().includes("confirmed"), channel);
    // Heat with the hold off: confirmed.
    r.tick(35);
    r.report({[p("system_mode")]: "heat", [p("temperature_setpoint_hold")]: false, [p("temperature_setpoint_hold_duration")]: 0}, 36);
    r.tick(40);
    assert.equal(r.results.at(-1)!.outcome, "confirmed", channel);
    assert.equal(r.results.at(-1)!.observed?.displayMode, "auto");
  }
});

test("ending a boost goes back to what it was before: the schedule (heat, hold off) to auto, a manual heat to heat; both channels", () => {
  for (const channel of ["heat", "water"] as const) {
    const p = (name: string) => `${name}_${channel}`;
    // Before the boost: heat with the hold off, the schedule.
    const scheduled = receiver();
    scheduled.report({[p("system_mode")]: "heat", [p("temperature_setpoint_hold")]: false, [p("occupied_heating_setpoint")]: 20}, 0);
    scheduled.report({[p("system_mode")]: "emergency_heating", [p("temperature_setpoint_hold")]: true}, 1);
    scheduled.request({channel, id: "end", generation: 1, endBoost: true}, 2);
    assert.deepEqual(scheduled.sets(), [{[p("system_mode")]: "heat", [p("temperature_setpoint_hold")]: 0, [p("temperature_setpoint_hold_duration")]: 0}], channel);
    // Before the boost: a manual heat (hold on).
    const manual = receiver();
    manual.report({[p("system_mode")]: "heat", [p("temperature_setpoint_hold")]: true, [p("occupied_heating_setpoint")]: 19.5}, 0);
    manual.report({[p("system_mode")]: "emergency_heating", [p("temperature_setpoint_hold")]: true}, 1);
    manual.request({channel, id: "end", generation: 1, endBoost: true}, 2);
    assert.deepEqual(manual.sets(), [channel === "heat"
      ? {system_mode_heat: "heat", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 19.5}
      : {system_mode_water: "heat", temperature_setpoint_hold_water: 1}], channel);
  }
});

test("a boost or a hold into a channel that's off is refused, visibly, and nothing is written (#394)", () => {
  for (const ask of [{boost: {minutes: 30}}, {boost: {minutes: 30, setpointC: 21}}, {hold: {setpointC: 21, until: new Date(START + 60 * 60_000).toISOString()}}]) {
    const r = receiver();
    r.report(heatOff, 0);
    const out = r.request({channel: "heat", id: "b", generation: 1, ...ask}, 1);
    assert.equal(out.refused, "boost needs the channel on: it's off", JSON.stringify(ask));
    assert.deepEqual([r.outcomes(), r.sets()], [["refused (boost needs the channel on: it's off)"], []]);
  }
  const water = receiver();
  water.report({system_mode_water: "off", temperature_setpoint_hold_water: false}, 0);
  water.request({channel: "water", id: "w", generation: 1, boost: {minutes: 60}}, 1);
  assert.deepEqual(water.sets(), []);
  // A mode is still taken in off.
  const r = receiver();
  r.report(heatOff, 0);
  r.request({channel: "heat", id: "m", generation: 1, mode: "auto"}, 1);
  assert.equal(r.sets().length, 1);
});

test("a request restored after its deadline passed while Node-RED was down is dropped, not sent late (#396)", () => {
  const r = receiver();
  r.report({...heatOff, system_mode_heat: "heat"}, 0);
  r.request({channel: "heat", id: "late", generation: 1, hold: {setpointC: 21, until: new Date(START + 4 * 3_600_000).toISOString()}}, 1);
  const saved = JSON.parse(JSON.stringify(r.state())) as Z2mHeatingState;
  // Back 8 hours later.
  const started = transitionZ2mHeating(saved, {kind: "start"}, config, new Date(START + 8 * 3_600_000));
  assert.equal(started.state.requests.heat, undefined);
  // Its result goes out on the first tick, not as it starts, when the flow's other nodes may not exist yet.
  assert.deepEqual(started.results, []);
  const ticked = transitionZ2mHeating(started.state, {kind: "tick"}, config, new Date(START + 8 * 3_600_000 + 5000));
  assert.deepEqual(ticked.results.map(({id, outcome, reason}) => [id, outcome, reason]), [["late", "failed", "Node-RED was down"]]);
  assert.deepEqual(ticked.publications.filter(({topic}) => topic.endsWith("/set")), [], "nothing sent late");
  const again = transitionZ2mHeating(ticked.state, {kind: "tick"}, config, new Date(START + 8 * 3_600_000 + 10000));
  assert.deepEqual(again.results, [], "said once");
});

test("a hold or boost sent again has its minutes worked out from its end, never running past it (#396)", () => {
  const r = receiver();
  r.report({...heatOff, system_mode_heat: "heat"}, 0);
  r.request({channel: "heat", id: "h", generation: 1, hold: {setpointC: 21, until: new Date(START + 60 * 60_000).toISOString()}}, 0);
  for (let seconds = 5; seconds <= 60; seconds += 5) r.tick(seconds);
  const durations = r.sets().map((set) => set.temperature_setpoint_hold_duration_heat);
  // Sent at 0 s (60 min), again at 30 s (60: 59.5 rounded up) and 60 s (59).
  assert.deepEqual(durations, [60, 60, 59]);
});

test("a hold is confirmed only once its setpoint reads back too; the Target shows a receiver's off, not what was asked (#396)", () => {
  const r = receiver();
  r.report({...heatOff, system_mode_heat: "heat", occupied_heating_setpoint_heat: 20}, 0);
  r.request({channel: "heat", id: "h", generation: 1, hold: {setpointC: 22, until: new Date(START + 60 * 60_000).toISOString()}}, 0);
  // Boosting, but still at the old setpoint: not confirmed; failed after its attempts.
  for (let seconds = 5; seconds <= 90; seconds += 5) {
    r.tick(seconds);
    r.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, occupied_heating_setpoint_heat: 20}, seconds + 1);
  }
  assert.ok(!r.outcomes().includes("confirmed"));
  // Its mode and hold, but not its setpoint: the receiver didn't keep it.
  assert.equal(r.outcomes().at(-1), "failed (setpoint-not-kept)");
  // At its setpoint: confirmed.
  const ok = receiver();
  ok.report({...heatOff, system_mode_heat: "heat"}, 0);
  ok.request({channel: "heat", id: "h", generation: 1, hold: {setpointC: 22, until: new Date(START + 60 * 60_000).toISOString()}}, 0);
  // Held at its setpoint for the settle time: confirmed.
  for (let seconds = 5; seconds <= 20; seconds += 5) {
    ok.tick(seconds);
    ok.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, occupied_heating_setpoint_heat: 22}, seconds + 1);
  }
  assert.equal(ok.outcomes().at(-1), "confirmed");
  // The Target: the receiver's off (its 1 °C), blank, though the node asked for 20.5.
  const shown = currentTarget({displayMode: "heat", boost: true, setpointC: null, targetOff: true}, null, {setpointC: 20.5, until: new Date(START + 3_600_000).toISOString(), kind: "boost"}, START);
  assert.equal(shown.setpointC, null);
});

test("a request's origin and reason are carried into its results; without one it's a flow's; an unknown origin is a flow's, traced, never refused", () => {
  const r = receiver();
  r.report({...heatOff, system_mode_heat: "heat"}, 0);
  r.request({channel: "heat", id: "o1", generation: 1, origin: "frost", reason: "below 7°C frost floor (room 6.4°C)", boost: {minutes: 60, setpointC: 8}}, 0);
  for (let seconds = 5; seconds <= 20; seconds += 5) {
    r.tick(seconds);
    r.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, occupied_heating_setpoint_heat: 8}, seconds + 1);
  }
  assert.deepEqual(r.results.map(({outcome, origin, requestReason, ask}) => [outcome, origin, requestReason, ask]),
    [["sent", "frost", "below 7°C frost floor (room 6.4°C)", "boost"], ["confirmed", "frost", "below 7°C frost floor (room 6.4°C)", "boost"]]);
  const flow = receiver();
  flow.request({channel: "heat", id: "o2", generation: 1, mode: "auto"}, 0);
  assert.deepEqual([flow.results[0]!.origin, flow.results[0]!.requestReason, flow.results[0]!.ask], ["flow", null, "mode"]);
  const odd = receiver();
  const out = odd.request({channel: "heat", id: "o3", generation: 1, origin: "robot", mode: "off"}, 0);
  assert.deepEqual([odd.results[0]!.outcome, odd.results[0]!.origin], ["sent", "flow"]);
  assert.ok(out.traces.some(({reason, details}) => reason === "unknown-origin" && details.origin === "robot"));
  // The same request with another origin is still the same request (a repeat, not a conflict).
  odd.request({channel: "heat", id: "o3", generation: 1, origin: "control", mode: "off"}, 1);
  assert.equal(odd.results.length, 1);
});

test("a boost or a hold writes its duration before its setpoint, the order this receiver keeps a half-degree setpoint in", () => {
  // Zigbee2MQTT writes a set's keys in payload order. With the setpoint before the
  // duration, this kind of receiver was seen to drop a half-degree boost setpoint to
  // its base within about 5 s, never heating; with the duration first it holds.
  const keys = (request: Record<string, unknown>) => {
    const parsed = parseRequest({id: "r", generation: 1, ...request});
    assert.ok("request" in parsed, JSON.stringify(parsed));
    const write = writeFor(parsed.request, {mode: "heat", setpointC: null} as never, undefined, Date.parse("2026-12-24T10:00:00.000Z"));
    assert.ok("write" in write, JSON.stringify(write));
    return Object.keys(write.write);
  };
  assert.deepEqual(keys({channel: "heat", boost: {minutes: 30, setpointC: 21.5}}),
    ["system_mode_heat", "temperature_setpoint_hold_heat", "temperature_setpoint_hold_duration_heat", "occupied_heating_setpoint_heat"]);
  assert.deepEqual(keys({channel: "heat", hold: {setpointC: 21.5, until: "2026-12-24T11:00:00.000Z"}}),
    ["system_mode_heat", "temperature_setpoint_hold_heat", "temperature_setpoint_hold_duration_heat", "occupied_heating_setpoint_heat"]);
  assert.deepEqual(keys({channel: "water", boost: {minutes: 60}}), ["system_mode_water", "temperature_setpoint_hold_water", "temperature_setpoint_hold_duration_water"]);
});

test("a heating boost or hold is confirmed only once its setpoint has held for the settle time; one the receiver takes then drops fails (setpoint-not-kept)", () => {
  assert.equal(SETPOINT_SETTLE_MS, 10_000);
  const boosting = (setpoint: number) => ({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 30,
    occupied_heating_setpoint_heat: setpoint});
  // As seen in a schedule's off period: the boost's 21.5 °C reads back, then 5 s later the schedule's 1 °C, mode and minutes kept.
  for (const ask of [{boost: {minutes: 30, setpointC: 21.5}}, {hold: {setpointC: 21.5, until: new Date(START + 60 * 60_000).toISOString()}}]) {
    const r = receiver();
    r.report({...heatOff, system_mode_heat: "heat", temperature_setpoint_hold_heat: false}, 0);
    r.request({channel: "heat", id: "x", generation: 1, ...ask}, 0);
    for (let seconds = 5; seconds <= 90; seconds += 5) {
      r.tick(seconds);
      r.report(boosting(seconds % 30 === 5 ? 21.5 : 1), seconds + 1);
    }
    assert.ok(!r.outcomes().includes("confirmed"), JSON.stringify(ask));
    assert.equal(r.outcomes().at(-1), "failed (setpoint-not-kept)", JSON.stringify(ask));
    assert.equal(r.results.at(-1)!.observed?.targetOff, true);
    assert.equal(r.sets().length, 3, "sent again within its attempts, no more");
  }
  // Held past the settle time: confirmed, not before.
  const kept = receiver();
  kept.report({...heatOff, system_mode_heat: "heat", temperature_setpoint_hold_heat: false}, 0);
  kept.request({channel: "heat", id: "k", generation: 1, boost: {minutes: 30, setpointC: 22}}, 0);
  const confirmedAt: number[] = [];
  for (let seconds = 5; seconds <= 30; seconds += 5) {
    kept.tick(seconds);
    if (kept.outcomes().at(-1) === "confirmed" && !confirmedAt.length) confirmedAt.push(seconds);
    kept.report(boosting(22), seconds + 1);
  }
  assert.deepEqual(kept.outcomes(), ["sent", "confirmed"]);
  assert.ok(confirmedAt[0]! >= 15, `confirmed at ${confirmedAt[0]} s: at least the settle time after the first match at 6 s`);
  // Hot water's boost has no setpoint: confirmed by its mode and hold, at once, as before.
  const water = receiver();
  water.report({...heatOff, system_mode_water: "heat", temperature_setpoint_hold_water: false}, 0);
  water.request({channel: "water", id: "w", generation: 1, boost: {minutes: 60}}, 0);
  water.tick(5);
  water.report({system_mode_water: "emergency_heating", temperature_setpoint_hold_water: true}, 6);
  water.tick(10);
  assert.deepEqual(water.outcomes(), ["sent", "confirmed"]);
  // Generations and repeats as before: the same request again is ignored while it settles.
  const repeat = receiver();
  repeat.report({...heatOff, system_mode_heat: "heat", temperature_setpoint_hold_heat: false}, 0);
  repeat.request({channel: "heat", id: "g", generation: 4, boost: {minutes: 30, setpointC: 22}}, 0);
  repeat.tick(5);
  repeat.report(boosting(22), 6);
  repeat.request({channel: "heat", id: "g", generation: 4, boost: {minutes: 30, setpointC: 22}}, 7);
  repeat.request({channel: "heat", id: "old", generation: 3, boost: {minutes: 30, setpointC: 22}}, 8);
  assert.deepEqual(repeat.outcomes(), ["sent", "refused (older-generation)"]);
  assert.equal(repeat.sets().length, 1);
});

test("a hot water boost other than 60 minutes is refused by the device node, with its reason, as a result the hot water node shows; hygiene's boost is 60", () => {
  const r = receiver();
  r.report({...heatOff, system_mode_water: "heat", temperature_setpoint_hold_water: false}, 0);
  r.request({channel: "water", id: "w120", generation: 1, boost: {minutes: 120}}, 1);
  assert.deepEqual(r.outcomes(), ["refused (this receiver boosts hot water for exactly 60 minutes)"]);
  assert.deepEqual(r.sets(), []);
  r.request({channel: "water", id: "w60", generation: 2, boost: {minutes: 60}}, 2);
  assert.equal(r.sets().length, 1);
  assert.equal(HYGIENE_BOOST_MINUTES, WATER_BOOST_MINUTES, "hygiene asks the one boost the receiver takes");
});

test("a boost's minutes left read back near those asked confirm it; other minutes (not null) don't: it fails, duration-differs", () => {
  const water = (asked: number, readBack: number | null) => {
    const r = receiver();
    r.report({...heatOff, system_mode_water: "heat", temperature_setpoint_hold_water: false}, 0);
    r.request({channel: "water", id: "w", generation: 1, boost: {minutes: asked}}, 0);
    for (let seconds = 5; seconds <= 90; seconds += 5) {
      r.tick(seconds);
      r.report({system_mode_water: "emergency_heating", temperature_setpoint_hold_water: true, temperature_setpoint_hold_duration_water: readBack}, seconds + 1);
    }
    return r.outcomes();
  };
  // 60 asked, 59 read back (it counts down): confirmed.
  assert.deepEqual(water(60, 59), ["sent", "confirmed"]);
  // Unreadable minutes: no evidence either way, confirmed by mode and hold as before.
  assert.deepEqual(water(60, null), ["sent", "confirmed"]);
  // The heating: 30 asked, read back 60 (another length): not confirmed as asked.
  const heat = receiver();
  heat.report({...heatOff, system_mode_heat: "heat", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 20}, 0);
  heat.request({channel: "heat", id: "h", generation: 1, boost: {minutes: 30, setpointC: 22}}, 0);
  for (let seconds = 5; seconds <= 90; seconds += 5) {
    heat.tick(seconds);
    heat.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 60,
      occupied_heating_setpoint_heat: 22}, seconds + 1);
  }
  assert.ok(!heat.outcomes().includes("confirmed"));
  assert.equal(heat.outcomes().at(-1), "failed (duration-differs)");
  // 30 asked and kept (30, then 29): confirmed.
  const kept = receiver();
  kept.report({...heatOff, system_mode_heat: "heat", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 20}, 0);
  kept.request({channel: "heat", id: "k", generation: 1, boost: {minutes: 30, setpointC: 22}}, 0);
  for (let seconds = 5; seconds <= 30; seconds += 5) {
    kept.tick(seconds);
    kept.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: seconds < 15 ? 30 : 29,
      occupied_heating_setpoint_heat: 22}, seconds + 1);
  }
  assert.deepEqual(kept.outcomes(), ["sent", "confirmed"]);
});

test("a half-degree boost the receiver drops to its base about 5 s later fails setpoint-not-kept: the settle makes it a visible failure", () => {
  const r = receiver();
  r.report({...heatOff, system_mode_heat: "heat", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 20}, 0);
  r.request({channel: "heat", id: "half", generation: 1, boost: {minutes: 30, setpointC: 21.5}}, 0);
  // 21.5 reads back, then about 5 s later the receiver's base 20, the boost's mode and minutes kept: every attempt.
  for (let seconds = 5; seconds <= 90; seconds += 5) {
    r.tick(seconds);
    r.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 30,
      occupied_heating_setpoint_heat: seconds % 30 === 5 ? 21.5 : 20}, seconds + 1);
  }
  assert.ok(!r.outcomes().includes("confirmed"));
  assert.equal(r.outcomes().at(-1), "failed (setpoint-not-kept)");
  // Written in the 8.0 order: the duration before the setpoint.
  assert.deepEqual(Object.keys(r.sets()[0]!), ["system_mode_heat", "temperature_setpoint_hold_heat", "temperature_setpoint_hold_duration_heat", "occupied_heating_setpoint_heat"]);
});

test("its schedules are read, never written: on start for an incomplete week once it's online, daily after, never while offline, never more than once an hour", () => {
  const week = {days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], transitions: [{heating_setpoint: 1, time: 0}, {heating_setpoint: 20, time: 390}]};
  const both = {...heatOff, system_mode_water: "heat", temperature_setpoint_hold_water: false};
  const hour = 3600;
  const r = receiver();
  // Not online yet (nothing heard): no read.
  r.tick(1);
  assert.deepEqual(r.scheduleGets(), []);
  // Online with both channels, their weeks incomplete (only Saturday's water known, say): one read per channel.
  r.report({...both, weekly_schedule_water: {days: ["Saturday"], transitions: [{heating_setpoint: 99, time: 360}, {heating_setpoint: 1, time: 480}]}}, 2);
  assert.deepEqual(r.scheduleGets(), [{weekly_schedule_heat: ""}, {weekly_schedule_water: ""}]);
  // The receiver doesn't answer: never asked again this start, however often it reports or ticks (no retry storm).
  for (let seconds = 10; seconds <= 6 * hour; seconds += 600) {
    r.report(both, seconds);
    r.tick(seconds + 1);
  }
  assert.equal(r.scheduleGets().length, 2);
  // Its heating week arrives: complete, read now.
  r.report({weekly_schedule_heat: week}, 6 * hour + 5);
  assert.deepEqual(r.sets(), [], "reads only: nothing written");
  // A day after (and its spread, under an hour): read again, each channel once.
  r.tick(31 * hour);
  assert.deepEqual(r.scheduleGets().slice(2).map((payload) => Object.keys(payload)[0]).sort(), ["weekly_schedule_heat", "weekly_schedule_water"]);
  r.tick(31 * hour + 60);
  assert.equal(r.scheduleGets().length, 4, "once each");
  // Offline: no read, even when one is due.
  r.availability(false, 40 * hour);
  r.tick(60 * hour);
  assert.equal(r.scheduleGets().length, 4);
  // A restart with both weeks complete and read lately: none.
  const complete = receiver();
  complete.report({...both, weekly_schedule_heat: week, weekly_schedule_water: week}, 0);
  const askedFirst = complete.scheduleGets().length;
  complete.start(60);
  complete.report(both, 61);
  complete.tick(62);
  assert.equal(complete.scheduleGets().length, askedFirst, "complete weeks read lately: no read on start");
  // A receiver with the heat channel only: only it is read.
  const heatOnly = receiver();
  heatOnly.report(heatOff, 0);
  assert.deepEqual(heatOnly.scheduleGets(), [{weekly_schedule_heat: ""}]);
});

test("ending a boost that started from manual heat set by a request goes back to heat at its setpoint, not to the schedule", () => {
  const r = receiver();
  // Auto at first (the schedule's 19 °C).
  r.report({system_mode_heat: "heat", temperature_setpoint_hold_heat: false, temperature_setpoint_hold_duration_heat: 0, occupied_heating_setpoint_heat: 19}, 0);
  // Mode heat at 20.5, confirmed; the receiver then reports nothing more until something changes.
  r.request({channel: "heat", id: "m", generation: 1, mode: "heat", setpointC: 20.5}, 1);
  r.tick(6);
  r.report({system_mode_heat: "heat", temperature_setpoint_hold_heat: true, occupied_heating_setpoint_heat: 20.5}, 7);
  r.tick(11);
  assert.equal(r.outcomes().at(-1), "confirmed");
  // A boost to 21.5, held: confirmed.
  r.request({channel: "heat", id: "b", generation: 2, boost: {minutes: 30, setpointC: 21.5}}, 20);
  for (let seconds = 25; seconds <= 50; seconds += 5) {
    r.tick(seconds);
    r.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 30, occupied_heating_setpoint_heat: 21.5},
      seconds + 1);
  }
  assert.equal(r.outcomes().at(-1), "confirmed");
  // Ended: back to manual heat at 20.5, as it was before the boost.
  r.request({channel: "heat", id: "e", generation: 3, endBoost: true}, 60);
  assert.deepEqual(r.sets().at(-1), {system_mode_heat: "heat", temperature_setpoint_hold_heat: 1, occupied_heating_setpoint_heat: 20.5});
  // From the schedule (auto), ending one still goes back to the schedule.
  const auto = receiver();
  auto.report({system_mode_heat: "heat", temperature_setpoint_hold_heat: false, temperature_setpoint_hold_duration_heat: 0, occupied_heating_setpoint_heat: 19}, 0);
  auto.request({channel: "heat", id: "b", generation: 1, boost: {minutes: 30, setpointC: 21.5}}, 1);
  for (let seconds = 5; seconds <= 30; seconds += 5) {
    auto.tick(seconds);
    auto.report({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 30, occupied_heating_setpoint_heat: 21.5},
      seconds + 1);
  }
  auto.request({channel: "heat", id: "e", generation: 2, endBoost: true}, 40);
  assert.deepEqual(auto.sets().at(-1), {system_mode_heat: "heat", temperature_setpoint_hold_heat: 0, temperature_setpoint_hold_duration_heat: 0});
});

test("while it boosts, a reading says what ending the boost goes back to: auto, or heat at its setpoint; null when not known or not boosting", () => {
  const auto = {system_mode_heat: "heat", temperature_setpoint_hold_heat: false, temperature_setpoint_hold_duration_heat: 0, occupied_heating_setpoint_heat: 19};
  const boosting = {system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 30, occupied_heating_setpoint_heat: 21.5};
  const then = (out: {readings: HeatingReading[]}, channel = "heat") => {
    const reading = out.readings.find((each) => each.kind === "observed" && each.channel === channel);
    return reading?.kind === "observed" ? [reading.thenMode, reading.thenSetpointC] : "no reading";
  };
  // Not boosting: null.
  const fromAuto = receiver();
  assert.deepEqual(then(fromAuto.report(auto, 0)), [null, null]);
  // A boost from auto: auto follows.
  fromAuto.request({channel: "heat", id: "b", generation: 1, boost: {minutes: 30, setpointC: 21.5}}, 1);
  fromAuto.tick(5);
  assert.deepEqual(then(fromAuto.report(boosting, 6)), ["auto", null]);
  // Ended, back to auto: null again.
  assert.deepEqual(then(fromAuto.report(auto, 120)), [null, null]);

  // From manual heat at 20.5, set by a request: heat at 20.5 follows.
  const fromHeat = receiver();
  fromHeat.report(auto, 0);
  fromHeat.request({channel: "heat", id: "m", generation: 1, mode: "heat", setpointC: 20.5}, 1);
  fromHeat.tick(6);
  fromHeat.report({system_mode_heat: "heat", temperature_setpoint_hold_heat: true, occupied_heating_setpoint_heat: 20.5}, 7);
  fromHeat.tick(11);
  fromHeat.request({channel: "heat", id: "b", generation: 2, boost: {minutes: 30, setpointC: 21.5}}, 20);
  fromHeat.tick(25);
  assert.deepEqual(then(fromHeat.report(boosting, 26)), ["heat", 20.5]);

  // The node's hold from auto is carried out as a boost: auto (the schedule) follows, as End boost does.
  const hold = receiver();
  hold.report(auto, 0);
  hold.request({channel: "heat", id: "h", generation: 1, hold: {setpointC: 21.5, until: new Date(START + 60 * 60_000).toISOString()}}, 1);
  hold.tick(5);
  assert.deepEqual(then(hold.report({...boosting, temperature_setpoint_hold_duration_heat: 60}, 6)), ["auto", null]);

  // Boosting from the first report, its mode before never seen: not known.
  const unknown = receiver();
  assert.deepEqual(then(unknown.report(boosting, 0)), [null, null]);

  // Hot water from manual heat: heat follows, with no setpoint.
  const water = receiver();
  water.report({system_mode_water: "heat", temperature_setpoint_hold_water: true, temperature_setpoint_hold_duration_water: 0}, 0);
  assert.deepEqual(then(water.report({system_mode_water: "emergency_heating", temperature_setpoint_hold_water: true, temperature_setpoint_hold_duration_water: 60}, 30), "water"),
    ["heat", null]);
});
