"use strict";

// The hot water ready estimate (lib/hot-water-ready.ts).

import assert from "node:assert/strict";
import test from "node:test";
import {MIN_RUNS, STALE_MS, endLearning, learnFromReading, learnedRate, readyAtSetting, readyEstimate, restoreLearning, type ReadyLearning} from "../lib/hot-water-ready";

const t0 = Date.parse("2026-12-21T06:00:00.000Z");
const at = (minutes: number) => new Date(t0 + minutes * 60_000).toISOString();
const empty: ReadyLearning = {rates: [], run: null};

// A heat-up: from startC, rising ratePerMin, a reading every 30 s for `minutes`, then stopped.
function heatUp(learning: ReadyLearning, startMinute: number, startC: number, ratePerMin: number, minutes: number): ReadyLearning {
  let next = learning;
  for (let s = 0; s <= minutes * 2; s += 1) next = learnFromReading(next, startC + ratePerMin * s / 2, at(startMinute + s / 2), true);
  return endLearning(next);
}

test("learning: a heat-up's rate is learned once it rises enough over long enough; a short or small one isn't; a gap starts again", () => {
  assert.deepEqual(heatUp(empty, 0, 30, 0.5, 20).rates, [0.5], "10 °C in 20 min");
  assert.deepEqual(heatUp(empty, 0, 30, 0.5, 5).rates, [], "2.5 °C in 5 min: too little, too short");
  assert.deepEqual(heatUp(empty, 0, 30, 0.1, 20).rates, [], "2 °C in 20 min: too little");
  assert.deepEqual(heatUp(empty, 0, 30, 1, 8).rates, [], "8 °C in 8 min: too short");
  // Not running: nothing measured; a reading while off ends any run.
  assert.deepEqual(learnFromReading(empty, 30, at(0), false), empty);
  assert.deepEqual(learnFromReading(empty, 30, at(0), null), empty);
  // A gap longer than a stale reading: the run starts again from after it.
  let learning = learnFromReading(empty, 30, at(0), true);
  learning = learnFromReading(learning, 35, at(10), true);
  learning = learnFromReading(learning, 40, at(10 + STALE_MS / 60_000 + 1), true);
  assert.deepEqual(learning.run, {startC: 40, startAt: at(21), peakC: 40, peakAt: at(21), lastAt: at(21)});
  // Kept as saved, and anything not a rate dropped.
  assert.deepEqual(restoreLearning({rates: [0.4, -1, "x", 0.5], run: null}), {rates: [0.4, 0.5], run: null});
});

test("a run that plateaus once the cylinder is hot learns the rise, not the window: rate to the peak, over the time to the peak", () => {
  // 30 °C rising 0.5 °C a minute for 20 minutes to 40 °C, then flat for another 20 while still "running".
  let learning = empty;
  for (let s = 0; s <= 40; s += 1) learning = learnFromReading(learning, 30 + s / 4, at(s / 2), true);
  for (let s = 41; s <= 80; s += 1) learning = learnFromReading(learning, 40, at(s / 2), true);
  learning = endLearning(learning);
  assert.deepEqual(learning.rates, [0.5], "not 0.25, diluted over 40 minutes");
  // A dip after the peak (water drawn) doesn't move it either.
  let dipped = empty;
  for (let s = 0; s <= 40; s += 1) dipped = learnFromReading(dipped, 30 + s / 4, at(s / 2), true);
  dipped = endLearning(learnFromReading(dipped, 36, at(25), true));
  assert.deepEqual(dipped.rates, [0.5]);
});

test("the rate is the median of the runs learned, so one odd run doesn't wreck it; none until enough runs", () => {
  let learning = empty;
  learning = heatUp(learning, 0, 30, 0.5, 20);
  learning = heatUp(learning, 100, 30, 0.5, 20);
  assert.equal(learnedRate(learning), null, `${MIN_RUNS} runs needed`);
  // An outlier: a bath drawn mid-reheat makes one run look very slow.
  learning = heatUp(learning, 200, 30, 0.15, 40);
  assert.equal(learnedRate(learning), 0.5);
  learning = heatUp(learning, 300, 30, 0.55, 20);
  assert.equal(learnedRate(learning), 0.5, "median of 0.15, 0.5, 0.5, 0.55");
});

test("the estimate: ready at or above Ready at; minutes and a time while heating; unknown with no current reading, offline, not heating, or still learning", () => {
  const learning: ReadyLearning = {rates: [0.5, 0.5, 0.5], run: null};
  const estimate = (temperatureC: number | null, minutesOld: number, options: {online?: boolean | null; running?: boolean | null; available?: boolean; learning?: ReadyLearning} = {}) => readyEstimate({
    cylinder: {temperatureC, observedAt: at(0), available: options.available ?? true},
    receiverOnline: options.online === undefined ? true : options.online,
    running: options.running === undefined ? true : options.running,
    learning: options.learning ?? learning,
    readyAtC: 50,
    nowMs: t0 + minutesOld * 60_000
  });
  // 40 °C, heating at 0.5 °C a minute: 20 minutes to 50 °C.
  assert.deepEqual(estimate(40, 0), {state: "heating", readyAt: at(20), minutes: 20});
  assert.deepEqual(estimate(40, 5), {state: "heating", readyAt: at(20), minutes: 15}, "from the reading's time");
  assert.deepEqual(estimate(50, 0), {state: "ready", readyAt: null, minutes: 0});
  assert.deepEqual(estimate(55, 0, {running: false, online: false}), {state: "ready", readyAt: null, minutes: 0}, "measured, not estimated");
  assert.equal(estimate(49.9, 0, {running: false}).state, "unknown");
  const reason = (value: ReturnType<typeof estimate>) => value.state === "unknown" ? value.reason : value.state;
  assert.equal(reason(estimate(40, 0, {running: false})), "not-heating");
  assert.equal(reason(estimate(40, 0, {running: null})), "not-heating");
  assert.equal(reason(estimate(40, 0, {online: false})), "offline");
  assert.equal(reason(estimate(40, 0, {learning: {rates: [0.5, 0.5], run: null}})), "learning");
  assert.equal(reason(estimate(40, 11)), "stale");
  assert.equal(reason(estimate(60, 11)), "stale", "an old reading isn't ready either");
  assert.equal(reason(estimate(null, 0, {available: false})), "no-reading");
  assert.equal(readyEstimate({cylinder: null, receiverOnline: true, running: true, learning, readyAtC: 50, nowMs: t0}).state, "unknown");
});

test("Ready at: no default, so missing or empty is null (no readiness); 20 to 80 °C; anything else refused", () => {
  assert.deepEqual([readyAtSetting(undefined), readyAtSetting(null), readyAtSetting(""), readyAtSetting("  "), readyAtSetting("55"), readyAtSetting(20), readyAtSetting(80)],
    [null, null, null, null, 55, 20, 80]);
  for (const bad of ["hot", 19.9, 81, "-5"]) assert.throws(() => readyAtSetting(bad), /20 to 80/, String(bad));
});
