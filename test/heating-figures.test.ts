"use strict";

// Read-only heating figures (lib/heating-figures.ts): the room temperature frozen,
// and on-time and cycles. UK time, for midnight and the clock changes.

import assert from "node:assert/strict";
import test from "node:test";
import {coolingRate, cylinderToday, hoursSince, hygieneAtSetting, hygieneFromReading, learnCooling, temperatureFrozen, frozenAfterSetting, frozenRecheckAt, observeCylinderDay, observeRunning,
  restoreCooling, restoreRuntime, runtimeFigures, runtimeUnknown, warmupRate, watchTemperature, WARMUP_RULES, type TemperatureWatch, type Runtime} from "../lib/heating-figures";
import {learnFromReading, type ReadyLearning} from "../lib/hot-water-ready";

function ukTime(t: {after(fn: () => void): void}) {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
}

const HOUR = 3_600_000;
const at = (iso: string) => Date.parse(iso);

test("room temperature frozen: after N hours unchanged while reporting; clear on a 0.1 °C change; off when unset; unknown unless reporting is fine", () => {
  const lostAfter = 6 * HOUR;
  let link: TemperatureWatch = {value: null, changedAt: null, since: null};
  link = watchTemperature(link, 18.42, "2026-12-22T06:00:00.000Z");
  // Reported again unchanged (hourly, or a cached state sent again): no change.
  link = watchTemperature(link, 18.42, "2026-12-22T07:00:00.000Z");
  link = watchTemperature(link, 18.46, "2026-12-22T08:00:00.000Z");
  assert.deepEqual(link, {value: 18.42, changedAt: null, since: "2026-12-22T06:00:00.000Z"}, "0.04 °C isn't a change");
  assert.equal(temperatureFrozen(link, at("2026-12-22T11:59:59.000Z"), lostAfter, false), false);
  assert.equal(temperatureFrozen(link, at("2026-12-22T12:00:00.000Z"), lostAfter, false), true, "6 hours unchanged since first seen");
  assert.equal(frozenRecheckAt(link, lostAfter), at("2026-12-22T12:00:00.000Z"));
  // Off, offline or stale, or not yet heard: not known.
  assert.equal(temperatureFrozen(link, at("2026-12-22T13:00:00.000Z"), null, false), null);
  assert.equal(temperatureFrozen(link, at("2026-12-22T13:00:00.000Z"), lostAfter, true), null);
  assert.equal(temperatureFrozen(link, at("2026-12-22T13:00:00.000Z"), lostAfter, null), null);
  assert.equal(temperatureFrozen({value: null, changedAt: null, since: null}, at("2026-12-22T13:00:00.000Z"), lostAfter, false), null);
  // A 0.1 °C change brings it back; small drifts add up from the last change.
  link = watchTemperature(link, 18.52, "2026-12-22T13:00:00.000Z");
  assert.deepEqual([link.value, link.changedAt], [18.52, "2026-12-22T13:00:00.000Z"]);
  assert.equal(temperatureFrozen(link, at("2026-12-22T13:00:00.000Z"), lostAfter, false), false);
  link = watchTemperature(link, 18.58, "2026-12-22T14:00:00.000Z");
  link = watchTemperature(link, 18.63, "2026-12-22T15:00:00.000Z");
  assert.equal(link.changedAt, "2026-12-22T15:00:00.000Z", "0.11 °C from the last change");
  // The setting: no default.
  assert.deepEqual([frozenAfterSetting(undefined), frozenAfterSetting(""), frozenAfterSetting("6"), frozenAfterSetting(0.5)], [null, null, 6, 0.5]);
  for (const bad of ["0", "-1", "169", "soon"]) assert.throws(() => frozenAfterSetting(bad), /Frozen after/);
});

test("on-time and cycles: credited while on, split at midnight, a clock change's day 23 hours; gaps past Stale after and offline unknown; restart", (t) => {
  ukTime(t);
  const cap = 30 * 60_000;
  let runtime: Runtime = restoreRuntime(undefined);
  assert.deepEqual(runtimeFigures(runtime, at("2026-12-22T12:00:00Z"), cap), {onTodayMin: null, onSevenDaysH: null, cyclesToday: null}, "unknown before anything");
  // Off, then on at 23:30, reports every 10 minutes, off at 00:20: 30 min on the 22nd, 20 on the 23rd; one cycle on the 22nd.
  runtime = observeRunning(runtime, false, at("2026-12-22T23:00:00Z"), cap);
  runtime = observeRunning(runtime, true, at("2026-12-22T23:30:00Z"), cap);
  for (const minute of [40, 50]) runtime = observeRunning(runtime, true, at(`2026-12-22T23:${minute}:00Z`), cap);
  for (const minute of ["00", "10"]) runtime = observeRunning(runtime, true, at(`2026-12-23T00:${minute}:00Z`), cap);
  runtime = observeRunning(runtime, false, at("2026-12-23T00:20:00Z"), cap);
  assert.deepEqual(runtime.days, {"2026-12-22": {onMs: 30 * 60_000, cycles: 1}, "2026-12-23": {onMs: 20 * 60_000, cycles: 0}});
  assert.deepEqual(runtimeFigures(runtime, at("2026-12-23T01:00:00Z"), cap), {onTodayMin: 20, onSevenDaysH: 0.8, cyclesToday: 0});
  // Running now, mid-stretch: counted as of now.
  runtime = observeRunning(runtime, true, at("2026-12-23T06:00:00Z"), cap);
  assert.deepEqual(runtimeFigures(runtime, at("2026-12-23T06:15:00Z"), cap), {onTodayMin: 35, onSevenDaysH: 1.1, cyclesToday: 1});
  // A silence longer than Stale after: only up to it is counted; the rest is unknown.
  runtime = observeRunning(runtime, true, at("2026-12-23T07:30:00Z"), cap);
  assert.equal(runtime.days["2026-12-23"]!.onMs, (20 + 30) * 60_000, "30 of the 90 minutes");
  // Offline: counted to then, unknown after; coming back on isn't a start.
  runtime = observeRunning(runtime, true, at("2026-12-23T07:40:00Z"), cap);
  runtime = runtimeUnknown(runtime, at("2026-12-23T07:50:00Z"), cap);
  runtime = observeRunning(runtime, true, at("2026-12-23T09:00:00Z"), cap);
  assert.deepEqual(runtime.days["2026-12-23"], {onMs: (20 + 30 + 10 + 10) * 60_000, cycles: 1});
  // A restart: saved and read back, it carries on.
  runtime = restoreRuntime(JSON.parse(JSON.stringify(runtime)));
  runtime = observeRunning(runtime, false, at("2026-12-23T09:10:00Z"), cap);
  assert.equal(runtime.days["2026-12-23"]!.onMs, 80 * 60_000);
  // Seven days: older days drop off.
  runtime = observeRunning(runtime, false, at("2026-12-30T12:00:00Z"), cap);
  assert.deepEqual(Object.keys(runtime.days), [], "the 22nd and 23rd are more than 7 days back");
});

test("on-time across the spring clock change: the 29 March 2026 day has 23 hours, and on all day counts 23 hours", (t) => {
  ukTime(t);
  let runtime = restoreRuntime(undefined);
  // On from local midnight on the 29th (00:00 GMT) to local midnight on the 30th (23:00 UTC on the 29th), reported every 20 minutes.
  for (let ms = at("2026-03-29T00:00:00Z"); ms <= at("2026-03-29T23:00:00Z"); ms += 20 * 60_000) runtime = observeRunning(runtime, true, ms, 0);
  runtime = observeRunning(runtime, false, at("2026-03-29T23:00:00Z"), 0);
  assert.deepEqual(runtime.days, {"2026-03-29": {onMs: 23 * HOUR, cycles: 0}});
  // And the autumn one: 25 October 2026 has 25 hours.
  let autumn = restoreRuntime(undefined);
  for (let ms = at("2026-10-24T23:00:00Z"); ms <= at("2026-10-26T00:00:00Z"); ms += 20 * 60_000) autumn = observeRunning(autumn, true, ms, 0);
  assert.equal(autumn.days["2026-10-25"]!.onMs, 25 * HOUR);
});

test("warm-up rate: a room's runs, rise to peak, 1 °C over 30 minutes at least, readings up to 70 minutes apart; °C an hour once 3 runs", () => {
  let learning: ReadyLearning = {rates: [], run: null};
  const t0 = Date.parse("2026-12-22T06:00:00.000Z");
  const iso = (minutes: number) => new Date(t0 + minutes * 60_000).toISOString();
  // 18.0 to 19.2 °C over an hour (readings on each 0.1 °C, the last after an hour's gap), then level for an hour.
  const run = (offset: number) => {
    for (let step = 0; step <= 12; step += 1) learning = learnFromReading(learning, 18 + step / 10, iso(offset + step * 5), true, WARMUP_RULES);
    learning = learnFromReading(learning, 19.2, iso(offset + 120), true, WARMUP_RULES);
    learning = learnFromReading(learning, 19.2, iso(offset + 125), false, WARMUP_RULES);
  };
  run(0);
  run(300);
  assert.equal(warmupRate(learning), null, "two runs");
  run(600);
  assert.equal(warmupRate(learning), 1.2, "1.2 °C in 60 minutes, not diluted by the level hour");
  // Too small a rise isn't learned: 0.8 °C.
  let small: ReadyLearning = {rates: [], run: null};
  for (let step = 0; step <= 8; step += 1) small = learnFromReading(small, 18 + step / 10, iso(step * 10), true, WARMUP_RULES);
  assert.deepEqual(learnFromReading(small, 18.8, iso(90), false, WARMUP_RULES).rates, []);
});

test("cool-down: learned while the hot water is off from fresh readings; water drawn splits a span; a gap ends one; °C an hour, the median once 3", () => {
  const t0 = Date.parse("2026-12-22T20:00:00.000Z");
  const iso = (minutes: number) => new Date(t0 + minutes * 60_000).toISOString();
  let cooling = restoreCooling(undefined);
  // 3 hours off, 55.0 °C falling 0.5 °C an hour, a reading every 10 minutes; then the hot water runs.
  const span = (offset: number, rate: number) => {
    for (let m = 0; m <= 180; m += 10) cooling = learnCooling(cooling, 55 - rate * m / 60, iso(offset + m), false);
    cooling = learnCooling(cooling, 50, iso(offset + 190), true);
  };
  span(0, 0.5);
  span(300, 0.5);
  assert.equal(coolingRate(cooling), null, "two spans");
  span(600, 0.6);
  assert.equal(coolingRate(cooling), 0.5);
  // Water drawn: a 4 °C drop. The 3 hours before it are a span; it isn't counted.
  let drawn = restoreCooling(undefined);
  for (let m = 0; m <= 180; m += 10) drawn = learnCooling(drawn, 55 - 0.5 * m / 60, iso(m), false);
  drawn = learnCooling(drawn, 49.5, iso(190), false);
  assert.deepEqual(drawn.rates, [0.5]);
  assert.deepEqual(drawn.span, {startC: 49.5, startAt: iso(190), lastC: 49.5, lastAt: iso(190)});
  // A gap over 10 minutes ends a span; too short a span isn't learned.
  let gap = restoreCooling(undefined);
  gap = learnCooling(gap, 55, iso(0), false);
  gap = learnCooling(gap, 54.9, iso(60), false);
  assert.deepEqual(gap.rates, [], "an hour's span, ended by the gap, too short");
  assert.equal(gap.span?.startAt, iso(60));
});

test("hygiene: when the probe last read at or above Hygiene at, and the hours since; off when unset. Today's min and max reset at local midnight", (t) => {
  ukTime(t);
  let last: string | null = null;
  last = hygieneFromReading(last, 58, "2026-12-22T06:00:00.000Z", 60);
  assert.equal(last, null);
  last = hygieneFromReading(last, 60.2, "2026-12-22T06:30:00.000Z", 60);
  last = hygieneFromReading(last, 59, "2026-12-22T07:00:00.000Z", 60);
  assert.equal(last, "2026-12-22T06:30:00.000Z");
  assert.equal(hoursSince(last, Date.parse("2026-12-22T09:29:00Z")), 2);
  assert.equal(hygieneFromReading(null, 65, "2026-12-22T06:30:00.000Z", null), null, "off");
  assert.deepEqual([hygieneAtSetting(""), hygieneAtSetting("60")], [null, 60]);
  assert.throws(() => hygieneAtSetting("90"), /Hygiene at/);
  let day = observeCylinderDay(null, 52, Date.parse("2026-12-22T22:00:00Z"));
  day = observeCylinderDay(day, 48, Date.parse("2026-12-22T23:00:00Z"));
  assert.deepEqual(cylinderToday(day, Date.parse("2026-12-22T23:30:00Z")), {date: "2026-12-22", minC: 48, maxC: 52});
  assert.equal(cylinderToday(day, Date.parse("2026-12-23T00:00:00Z")), null, "a new day: not known yet");
  day = observeCylinderDay(day, 47, Date.parse("2026-12-23T00:10:00Z"));
  assert.deepEqual(day, {date: "2026-12-23", minC: 47, maxC: 47});
});
