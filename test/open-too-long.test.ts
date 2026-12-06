"use strict";

// Bedtime is local wall-clock time: the UK's.
process.env.TZ = "Europe/London";

import assert from "node:assert/strict";
import test from "node:test";
import {normaliseAlertHubConfig, transitionAlertHub} from "../lib/alert-hub";
import {contactReading} from "../lib/contact";
import {normaliseOpenTooLongConfig, openTooLongStatus, transitionOpenTooLong, type OpenTooLongEvent, type OpenTooLongState} from "../lib/open-too-long";

const fridge = normaliseOpenTooLongConfig({name: "Fridge door", minutes: "10"}, "n1");
const night = {bedTime: "23:00", wakeTime: "07:00"};
const at = (hours: number, minutes = 0) => new Date(2026, 6, 1, hours, minutes);
const open = {kind: "contact", state: "open"} as OpenTooLongEvent;
const closed = {kind: "contact", state: "closed"} as OpenTooLongEvent;
const tick = {kind: "tick"} as OpenTooLongEvent;

function runner(config = fridge, hours: typeof night | null = null) {
  let state: Partial<OpenTooLongState> | undefined;
  return (time: Date, event: OpenTooLongEvent) => {
    const result = transitionOpenTooLong(state, event, config, hours, time);
    state = result.state;
    return result;
  };
}

test("open too long settings: a Name, minutes, severity; ids from the node", () => {
  assert.deepEqual(fridge, {id: "open-too-long:n1", name: "Fridge door", area: "", minutes: 10, severity: "warning", atBedtime: false, beforeBedtime: 15});
  assert.throws(() => normaliseOpenTooLongConfig({name: "x", beforeBedtime: "-5"}, "n"), /Check before bedtime must be whole minutes/);
  assert.throws(() => normaliseOpenTooLongConfig({}, "n"), /give it a Name/);
  assert.throws(() => normaliseOpenTooLongConfig({name: "x", minutes: 0}, "n"), /more than 0/);
  assert.throws(() => normaliseOpenTooLongConfig({name: "x", severity: "loud"}, "n"), /info, warning or urgent/);
  assert.deepEqual(["open", true, false, " Unavailable ", "ajar", 1].map(contactReading), ["open", "open", "closed", "unavailable", null, null]);
});

test("open for its minutes: raised once; closed: cleared with when it was raised", () => {
  const run = runner();
  assert.deepEqual(run(at(12), open).alerts, []);
  assert.deepEqual(run(at(12, 9), tick).alerts, []);
  // Another open reading doesn't restart its clock.
  run(at(12, 9), open);
  const raised = run(at(12, 10), tick).alerts;
  assert.deepEqual(raised, [{kind: "raised", id: "open-too-long:n1", severity: "warning", title: "Fridge door open", message: "Fridge door has been open for 10 minutes",
    area: null, since: at(12, 10).toISOString(), source: "open-too-long"}]);
  assert.deepEqual(run(at(12, 30), tick).alerts, [], "once");
  assert.deepEqual(run(at(12, 31), closed).alerts.map(({kind, message, since}) => [kind, message, since]), [["cleared", "Fridge door is closed", at(12, 10).toISOString()]]);
  // Closed before its minutes: nothing.
  const quick = runner();
  quick(at(12), open);
  quick(at(12, 5), closed);
  assert.deepEqual(quick(at(12, 30), tick).alerts, []);
});

test("unavailable isn't open: nothing raised and its clock stops; a raised alert stays until closed", () => {
  const run = runner();
  run(at(12), open);
  run(at(12, 5), {kind: "contact", state: "unavailable"});
  assert.deepEqual(run(at(13), tick).alerts, []);
  run(at(13), open);
  assert.deepEqual(run(at(13, 9), tick).alerts, [], "its clock restarted");
  assert.equal(run(at(13, 10), tick).alerts[0]?.kind, "raised");
  assert.deepEqual(run(at(13, 20), {kind: "contact", state: "unavailable"}).alerts, [], "not cleared");
  assert.equal(run(at(13, 30), closed).alerts[0]?.kind, "cleared");
});

test("at bedtime: open from 15 minutes before bed time raises at once, so the hub tells it before quiet hours; before that it waits for its minutes", () => {
  const window = normaliseOpenTooLongConfig({name: "Bedroom window", minutes: 120, atBedtime: true, area: "Bedroom"}, "w1");
  const run = runner(window, night);
  run(at(22, 30), open);
  assert.deepEqual(run(at(22, 44), tick).alerts, []);
  const raised = run(at(22, 45), tick).alerts;
  assert.deepEqual(raised.map(({message, area}) => [message, area]), [["Bedroom window is open at bedtime", "Bedroom"]]);
  // Opened in the night, it raises at once too.
  const late = runner(window, night);
  assert.equal(late(at(2, 0), open).alerts[0]?.message, "Bedroom window is open at bedtime");
  // Check 0: at bed time itself.
  const exact = runner(normaliseOpenTooLongConfig({name: "Window", minutes: 120, atBedtime: true, beforeBedtime: 0}, "w3"), night);
  exact(at(22, 30), open);
  assert.deepEqual(exact(at(22, 59), tick).alerts, []);
  assert.equal(exact(at(23, 0), tick).alerts.length, 1);
  // Without At bedtime, the same night waits its 120 minutes.
  const plain = runner(normaliseOpenTooLongConfig({name: "Bedroom window", minutes: 120}, "w2"), night);
  plain(at(22, 0), open);
  assert.deepEqual(plain(at(23, 0), tick).alerts, []);
  assert.equal(plain(at(24, 0), tick).alerts[0]?.message, "Bedroom window has been open for 120 minutes");
});

test("its status: what it reads and when it will raise", () => {
  const run = runner();
  assert.deepEqual(openTooLongStatus(run(at(12), tick).state, fridge, at(12)), {fill: "grey", text: "waiting for the contact"});
  assert.deepEqual(openTooLongStatus(run(at(12), open).state, fridge, at(12, 3)), {fill: "green", text: "open · alert in 7 min"});
  assert.deepEqual(openTooLongStatus(run(at(12, 10), tick).state, fridge, at(12, 10)), {fill: "yellow", text: "open: alert raised"});
  assert.deepEqual(openTooLongStatus(run(at(12, 11), closed).state, fridge, at(12, 11)), {fill: "green", text: "closed"});
});

test("through the alert hub: a window open from 22:30 with bed at 23:00 is told at 22:45, not held for the morning", () => {
  const window = normaliseOpenTooLongConfig({name: "Bedroom window", minutes: 120, atBedtime: true}, "w1");
  const run = runner(window, night);
  const hub = normaliseAlertHubConfig({});
  let hubState: Parameters<typeof transitionAlertHub>[0];
  const told: string[] = [];
  for (let minute = 22 * 60 + 30; minute <= 23 * 60 + 30; minute += 1) {
    const time = new Date(2026, 6, 1, 0, minute);
    const result = run(time, minute === 22 * 60 + 30 ? open : tick);
    for (const alert of result.alerts) {
      const hubbed = transitionAlertHub(hubState, {kind: "alert", alert}, hub, night, time);
      hubState = hubbed.state;
      told.push(...hubbed.notifications.map((n) => `${n.reason} ${time.getHours()}:${time.getMinutes()}`));
    }
  }
  assert.deepEqual(told, ["raised 22:45"]);
});
