"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {leakReading, leakStatus, normaliseLeakConfig, transitionLeak, type LeakEvent, type LeakState} from "../lib/leak";

const sink = normaliseLeakConfig({name: "Under the sink", area: "Kitchen"}, "s1");
const at = (minutes: number) => new Date(Date.UTC(2026, 6, 1, 12, minutes));
function runner() {
  let state: Partial<LeakState> | undefined;
  return (minute: number, event: LeakEvent) => {
    const result = transitionLeak(state, event, sink, at(minute));
    state = result.state;
    return result;
  };
}
const reading = (value: "wet" | "dry" | "unavailable") => ({kind: "reading", reading: value}) as LeakEvent;
const clear = {kind: "clear"} as LeakEvent;

test("leak settings and readings: urgent by default; wet, dry, unavailable, true and false", () => {
  assert.deepEqual(sink, {id: "leak:s1", name: "Under the sink", area: "Kitchen", severity: "urgent"});
  assert.throws(() => normaliseLeakConfig({}, "x"), /give it a Name/);
  assert.deepEqual([true, false, " WET ", "dry", "unavailable", "damp", 1].map(leakReading), ["wet", "dry", "wet", "dry", "unavailable", null, null]);
});

test("wet raises at once, urgent; latched until dry and a person's clear; a clear while wet is refused", () => {
  const run = runner();
  assert.deepEqual(run(0, reading("dry")).alerts, []);
  const raised = run(1, reading("wet")).alerts;
  assert.deepEqual(raised, [{kind: "raised", id: "leak:s1", severity: "urgent", title: "Under the sink leak", message: "Water detected: Under the sink is wet",
    area: "Kitchen", since: at(1).toISOString(), source: "leak"}]);
  assert.deepEqual(run(2, reading("wet")).alerts, [], "once");
  const early = run(3, clear);
  assert.deepEqual([early.alerts, early.traces.map(({reason, details, notice}) => [reason, details, notice?.note])], [[], [["clear-refused", {why: "still wet"}, "clear refused: still wet"]]]);
  // Dry by itself doesn't clear it.
  assert.deepEqual(run(10, reading("dry")).alerts, []);
  assert.deepEqual(leakStatus(run(10, reading("dry")).state), {fill: "yellow", text: "dry: clear the alert when it's dealt with"});
  const done = run(20, clear);
  assert.deepEqual(done.alerts.map(({kind, message, since}) => [kind, message, since]), [["cleared", "Under the sink: dry, and cleared", at(1).toISOString()]]);
  assert.deepEqual(leakStatus(done.state), {fill: "green", text: "dry"});
});

test("unavailable raises nothing and clears nothing; a clear after unavailable is refused until it reads dry", () => {
  const run = runner();
  assert.deepEqual(run(0, reading("unavailable")).alerts, []);
  run(1, reading("wet"));
  run(2, reading("unavailable"));
  assert.equal(run(3, clear).traces[0]?.notice?.note, "clear refused: not read dry yet");
  run(4, reading("dry"));
  assert.equal(run(5, clear).alerts[0]?.kind, "cleared");
  // A clear with nothing raised: nothing, and nothing refused.
  assert.deepEqual([run(6, clear).alerts, run(6, clear).traces.filter(({notice}) => notice)], [[], []]);
});
