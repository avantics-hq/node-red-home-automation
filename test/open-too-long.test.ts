"use strict";

// Bedtime is local wall-clock time: the UK's.
process.env.TZ = "Europe/London";

import assert from "node:assert/strict";
import test from "node:test";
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
  assert.deepEqual(fridge, {id: "open-too-long:n1", name: "Fridge door", area: "", minutes: 10, severity: "warning", atBedtime: false});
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

test("at bedtime: open during bed to wake raises at once; before bed it waits for its minutes", () => {
  const window = normaliseOpenTooLongConfig({name: "Bedroom window", minutes: 120, atBedtime: true, area: "Bedroom"}, "w1");
  const run = runner(window, night);
  run(at(22, 0), open);
  assert.deepEqual(run(at(22, 59), tick).alerts, []);
  const raised = run(at(23, 0), tick).alerts;
  assert.deepEqual(raised.map(({message, area}) => [message, area]), [["Bedroom window is open at bedtime", "Bedroom"]]);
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
