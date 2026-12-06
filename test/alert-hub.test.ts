"use strict";

// Quiet hours are local wall-clock times: the UK's, with its clock changes.
process.env.TZ = "Europe/London";

import assert from "node:assert/strict";
import test from "node:test";
import {alertHubInbound, alertHubStateOutputs} from "../lib/alert-hub-publishing";
import {activeList, normaliseAlertHubConfig, notificationText, transitionAlertHub, type HubEvent, type HubState} from "../lib/alert-hub";
import type {QuietHours} from "../lib/wall-clock";

const config = normaliseAlertHubConfig({});
const night: QuietHours = {bedTime: "23:00", wakeTime: "07:00"};
const raised = (id: string, severity = "warning", title = `${id} offline`) =>
  ({kind: "alert", alert: {kind: "raised", id, severity, title, message: `${title}, says the test`, source: "device-health"}}) as HubEvent;
const cleared = (id: string) => ({kind: "alert", alert: {kind: "cleared", id}}) as HubEvent;
const tick = {kind: "tick"} as HubEvent;

// Runs events at local times, returning every notification as [reason, id].
function runner(hours: QuietHours | null = null, cfg = config) {
  let state: HubState | undefined;
  const told: Array<[string, string | null, string]> = [];
  return {
    at(time: Date, event: HubEvent) {
      const result = transitionAlertHub(state, event, cfg, hours, time);
      state = result.state;
      told.push(...result.notifications.map((n) => [n.reason, n.id, time.toISOString()] as [string, string | null, string]));
      return result;
    },
    get state() { return state!; },
    told
  };
}
const day = (hours: number, minutes = 0, date = 1, month = 6) => new Date(2026, month, date, hours, minutes);

test("hub settings: defaults, and whole numbers", () => {
  assert.deepEqual(config, {flapMinutes: 10, repeat: {info: {everyMinutes: 0, times: 0}, warning: {everyMinutes: 1440, times: 2}, urgent: {everyMinutes: 60, times: 3}}});
  assert.equal(normaliseAlertHubConfig({urgentEveryMinutes: "15", urgentRepeats: 0}).repeat.urgent.everyMinutes, 15);
  assert.throws(() => normaliseAlertHubConfig({flapMinutes: "-1"}), /flap hold must be a whole number/);
  assert.throws(() => normaliseAlertHubConfig({warningRepeats: "2.5"}), /warning repeats must be a whole number/);
});

test("deduplicated by id: a raise while active updates its words silently; a clear is told after the flap hold", () => {
  const hub = runner();
  const first = hub.at(day(12), raised("door"));
  assert.deepEqual(first.notifications.map((n) => [n.reason, n.id, notificationText(n)]), [["raised", "door", "door offline: door offline, says the test"]]);
  assert.deepEqual(hub.at(day(12, 1), raised("door", "warning", "front door offline")).notifications, []);
  assert.deepEqual(activeList(hub.state).map(({id, title}) => [id, title]), [["door", "front door offline"]]);
  hub.at(day(12, 2), cleared("door"));
  assert.deepEqual(hub.at(day(12, 11), tick).notifications, [], "within the hold");
  assert.deepEqual(hub.at(day(12, 12), tick).notifications.map((n) => [n.reason, notificationText(n)]), [["cleared", "front door offline: cleared"]]);
  assert.deepEqual(activeList(hub.state), []);
});

test("flapping: down and up every 5 minutes for an hour tells it once, and its clear once at the end", () => {
  const hub = runner();
  for (let minute = 0; minute < 60; minute += 5) {
    hub.at(day(12, minute), minute % 10 === 0 ? raised("plug") : cleared("plug"));
    hub.at(day(12, minute, 1), tick);
  }
  for (let minute = 60; minute <= 80; minute += 1) hub.at(day(12, minute), tick);
  assert.deepEqual(hub.told.map(([reason, id]) => [reason, id]), [["raised", "plug"], ["cleared", "plug"]]);
});

test("repeats per severity, capped; acknowledging stops them without clearing; info never repeats", () => {
  const hub = runner();
  hub.at(day(0), raised("leak", "urgent"));
  hub.at(day(0), raised("battery", "warning"));
  hub.at(day(0), raised("note", "info"));
  for (let minute = 1; minute <= 3 * 24 * 60; minute += 1) hub.at(day(0, minute), tick);
  const reasons = (id: string) => hub.told.filter(([, which]) => which === id).map(([reason, , at]) => [reason, at]);
  assert.deepEqual(reasons("leak").map(([reason]) => reason), ["raised", "repeat", "repeat", "repeat"]);
  assert.deepEqual(reasons("leak").map(([, at]) => at), [0, 60, 120, 180].map((m) => day(0, m).toISOString()));
  assert.deepEqual(reasons("battery").map(([, at]) => at), [0, 1440, 2880].map((m) => day(0, m).toISOString()));
  assert.deepEqual(reasons("note").map(([reason]) => reason), ["raised"]);
  // Acknowledged at once: no repeats, still active.
  const quiet = runner();
  quiet.at(day(0), raised("leak", "urgent"));
  quiet.at(day(0, 1), {kind: "alert", alert: {kind: "acknowledge", id: "leak"}});
  for (let minute = 2; minute <= 300; minute += 1) quiet.at(day(0, minute), tick);
  assert.deepEqual(quiet.told.map(([reason]) => reason), ["raised"]);
  assert.deepEqual(activeList(quiet.state).map(({id, acknowledged}) => [id, acknowledged]), [["leak", true]]);
  quiet.at(day(5), raised("door"));
  quiet.at(day(5, 1), {kind: "alert", alert: {kind: "acknowledge", all: true}});
  assert.ok(activeList(quiet.state).every(({acknowledged}) => acknowledged));
  assert.throws(() => quiet.at(day(6), {kind: "alert", alert: {kind: "acknowledge"}}), /needs an id, or all/);
  assert.deepEqual(quiet.at(day(6), {kind: "alert", alert: {kind: "acknowledge", id: "lek"}}).unknown, ["lek"]);
  assert.deepEqual(quiet.at(day(6), {kind: "alert", alert: {kind: "acknowledge", id: "leak"}}).unknown, [], "already acknowledged: quiet");
  assert.throws(() => quiet.at(day(6), {kind: "alert", alert: {kind: "panic", id: "x"}}), /raised, cleared or acknowledge/);
});

test("quiet hours: warnings wait, urgent goes through, and at wake one summary drops what was raised and cleared overnight", () => {
  const hub = runner(night);
  hub.at(day(22, 59), tick);
  hub.at(day(23, 30), raised("battery"));
  hub.at(day(1, 0, 2), raised("leak", "urgent"));
  hub.at(day(2, 0, 2), raised("window"));
  hub.at(day(3, 0, 2), cleared("window"));
  for (let minute = 3 * 60; minute <= 8 * 60; minute += 1) hub.at(new Date(2026, 6, 2, 0, minute), tick);
  const summary = transitionAlertHub(undefined, tick, config, night, day(12));
  assert.equal(summary.notifications.length, 0, "nothing to sum up from nothing");
  assert.deepEqual(hub.told.filter(([reason]) => reason !== "repeat").map(([reason, id, at]) => [reason, id, at]), [
    ["raised", "leak", day(1, 0, 2).toISOString()],
    ["summary", null, day(7, 0, 2).toISOString()]
  ]);
  // The urgent leak repeats hourly through the night, three times.
  assert.equal(hub.told.filter(([reason, id]) => reason === "repeat" && id === "leak").length, 3);
});

test("the summary's words, and that it tells what it lists: no repeat on its heels", () => {
  const hub = runner(night);
  hub.at(day(22), tick);
  hub.at(day(23, 30), raised("battery", "warning", "hall/contact battery low"));
  hub.at(day(2, 0, 2), raised("window"));
  hub.at(day(3, 0, 2), cleared("window"));
  hub.at(day(6, 59, 2), tick);
  const wake = hub.at(day(7, 0, 2), tick);
  assert.deepEqual(wake.notifications.map((n) => [n.reason, n.severity, notificationText(n), n.alerts]), [
    ["summary", "warning", "1 alert active: hall/contact battery low; overnight: 1 raised and cleared", [{id: "battery", severity: "warning", title: "hall/contact battery low"}]]
  ]);
  for (let minute = 1; minute < 24 * 60; minute += 1) assert.deepEqual(hub.at(new Date(2026, 6, 2, 7, minute), tick).notifications.filter((n) => n.reason === "repeat"), []);
});

test("both clock-change nights: quiet from 23:00 to 07:00 local, one summary at 07:00 local", () => {
  for (const [month, date, wakeUtcHour] of [[2, 29, 6], [9, 25, 7]] as const) {
    const hub = runner(night);
    hub.at(new Date(2026, month, date - 1, 22, 0), tick);
    hub.at(new Date(2026, month, date - 1, 23, 30), raised("battery"));
    // Every minute of the night, by UTC so the repeated autumn hour is stepped through twice.
    for (let at = new Date(2026, month, date - 1, 23, 31).getTime(); at <= new Date(2026, month, date, 9, 0).getTime(); at += 60_000) hub.at(new Date(at), tick);
    assert.deepEqual(hub.told.map(([reason, , at]) => [reason, at]), [["summary", new Date(Date.UTC(2026, month, date, wakeUtcHour)).toISOString()]], `${month + 1}/${date}`);
  }
});

test("a start tells nothing: the list goes out again, and a repeat due while it was down waits a full interval", () => {
  const hub = runner();
  hub.at(day(0), raised("leak", "urgent"));
  const start = hub.at(day(5), {kind: "start"});
  assert.deepEqual([start.notifications, start.changed], [[], true]);
  assert.deepEqual(hub.at(day(5, 1), tick).notifications, []);
  assert.deepEqual(hub.at(day(6), tick).notifications.map((n) => n.reason), ["repeat"]);
});

test("down at wake: a start after it sends the summary it missed, once; a start in quiet hours, or with nothing held, tells nothing", () => {
  for (const hours of [night, {bedTime: "00:30", wakeTime: "07:00"}]) {
    const hub = runner(hours);
    hub.at(day(22), tick);
    hub.at(day(2, 0, 2), raised("window", "warning", "kitchen window offline"));
    for (let minute = 2 * 60 + 1; minute <= 6 * 60 + 30; minute += 1) hub.at(new Date(2026, 6, 2, 0, minute), tick);
    // Down from 06:30 to 08:00.
    hub.at(day(8, 0, 2), {kind: "start"});
    for (let minute = 8 * 60 + 1; minute <= 12 * 60; minute += 1) hub.at(new Date(2026, 6, 2, 0, minute), tick);
    assert.deepEqual(hub.told.map(([reason, , at]) => [reason, at]), [["summary", day(8, 0, 2).toISOString()]], JSON.stringify(hours));
  }
  // Restarted at 03:00, still quiet: nothing until 07:00.
  const early = runner(night);
  early.at(day(22), tick);
  early.at(day(2, 0, 2), raised("window"));
  early.at(day(3, 0, 2), {kind: "start"});
  for (let minute = 3 * 60 + 1; minute <= 7 * 60; minute += 1) early.at(new Date(2026, 6, 2, 0, minute), tick);
  assert.deepEqual(early.told.map(([reason, , at]) => [reason, at]), [["summary", day(7, 0, 2).toISOString()]]);
  // A clock jump past wake with an alert held: the next tick sums up.
  const jump = runner(night);
  jump.at(day(22), tick);
  jump.at(day(2, 0, 2), raised("window"));
  jump.at(day(2, 1, 2), tick);
  const state = {...jump.state, quiet: false};
  assert.deepEqual(transitionAlertHub(state, tick, config, night, day(9, 0, 2)).notifications.map((n) => n.reason), ["summary"]);
});

test("Home Assistant's side: the acknowledge set topic reads all or an id; the last notification is kept, a start's summary too", () => {
  const publishing = {topicRoot: "home", area: "House", publishState: true, discovery: true, discoveryPrefix: "homeassistant", nodeId: "hub", idScheme: "node" as const};
  assert.deepEqual(alertHubInbound({topic: "home/house/alerts/acknowledge/set", payload: "all"}, publishing)?.acknowledge, {kind: "acknowledge", all: true});
  assert.deepEqual(alertHubInbound({topic: "home/house/alerts/acknowledge/set", payload: Buffer.from(" zigbee:0xfake000000000002/offline ")}, publishing)?.acknowledge,
    {kind: "acknowledge", id: "zigbee:0xfake000000000002/offline"});
  assert.equal(alertHubInbound({topic: "home/house/alerts/acknowledge/set", payload: "all", retain: true}, publishing)?.traces[0]?.reason, "retained-message");
  assert.equal(alertHubInbound({topic: "home/house/alerts/acknowledge/set", payload: " "}, publishing)?.traces[0]?.reason, "empty");
  assert.equal(alertHubInbound({topic: "home/house/other", payload: "all"}, publishing), null);
  assert.equal(alertHubInbound({topic: "home/house/alerts/acknowledge/set", payload: "all"}, {...publishing, publishState: false, discovery: false}), null);
  // The last notification, and a long one cut to Home Assistant's 255.
  const hub = runner(night);
  hub.at(day(12), raised("door", "warning", "x".repeat(300)));
  assert.equal(hub.state.last?.reason, "raised");
  const outputs = alertHubStateOutputs(publishing, {active: activeList(hub.state), last: hub.state.last});
  assert.equal(outputs.find(({topic}) => topic === "home/house/alerts/last/state")?.payload.length, 255);
  // Held overnight, down at wake: the start's summary is the last.
  const late = runner(night);
  late.at(day(22), tick);
  late.at(day(2, 0, 2), raised("window"));
  late.at(day(8, 0, 2), {kind: "start"});
  assert.equal(late.state.last?.reason, "summary");
});

test("quiet hours take only real clock times: 24:00 to 99:99 make no quiet hours, as an unset schedule doesn't", () => {
  const leak = raised("leak", "warning");
  for (const hours of [{bedTime: "24:00", wakeTime: "07:00"}, {bedTime: "23:00", wakeTime: "99:99"}, {bedTime: "2300", wakeTime: "07:00"}]) {
    const result = transitionAlertHub(undefined, leak, config, hours, day(23, 30));
    assert.deepEqual(result.notifications.map((n) => n.reason), ["raised"], JSON.stringify(hours));
    assert.equal(result.state.quiet, false);
  }
  // A real night holds it.
  assert.deepEqual(transitionAlertHub(undefined, leak, config, night, day(23, 30)).notifications, []);
});
