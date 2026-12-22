"use strict";

// Read-only heating figures (lib/heating-figures.ts): the room temperature frozen,
// and on-time and cycles. UK time, for midnight and the clock changes.

import assert from "node:assert/strict";
import test from "node:test";
import {temperatureFrozen, frozenAfterSetting, frozenRecheckAt, observeRunning, restoreRuntime, runtimeFigures, runtimeUnknown, watchTemperature, type TemperatureWatch, type Runtime} from "../lib/heating-figures";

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
