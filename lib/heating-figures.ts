"use strict";

// Read-only figures from what a heating or hot water node already receives:
// whether the room temperature is frozen (the heating node), and how long
// each channel has been on and how often it started (both).
//
// Room temperature frozen: a receiver sends its room temperature when it
// changes by 0.1 °C or more, and at least hourly, and Zigbee2MQTT repeats
// the whole state on every message. So a receiver that keeps reporting
// while its room temperature hasn't moved by 0.1 °C for hours has a frozen
// reading: a stuck sensor, flat batteries, or cached values; on a receiver
// fed by a separate thermostat, usually a lost thermostat-to-receiver link.
// How long counts as frozen is the user's setting, with no default; until
// it's set the check is off.
//
// On-time: time is credited between two known moments while the channel
// runs, and never more than the node's Stale after past the last report:
// time the receiver wasn't heard from, or was offline, is unknown, counted
// neither on nor off. It's split at local midnights (lib/wall-clock.ts), so
// a day of a clock change is 23 or 25 hours long. A cycle is an off to on
// change between two known readings.

import {RATES_KEPT, STALE_MS, learnedRate, medianOfEnough, type ReadyLearning, type RunRules} from "./hot-water-ready";
import {localDate, localInstant} from "./wall-clock";

// A change smaller than this isn't one: the receiver's reporting step.
export const TEMPERATURE_STEP_C = 0.1;
// Days kept: today and the six before it.
export const DAYS_KEPT = 7;

export interface TemperatureWatch {
  // The room temperature as of its last change, when that was, and when it
  // was first seen (what "unchanged" is measured from before any change).
  value: number | null;
  changedAt: string | null;
  since: string | null;
}

export function restoreTemperatureWatch(saved: unknown): TemperatureWatch {
  const value = saved && typeof saved === "object" ? saved as Partial<TemperatureWatch> : {};
  return {
    value: typeof value.value === "number" ? value.value : null,
    changedAt: typeof value.changedAt === "string" ? value.changedAt : null,
    since: typeof value.since === "string" ? value.since : null
  };
}

// A room temperature reported at `at`. The same value again (a report, or a
// cached state sent again) changes nothing.
export function watchTemperature(watch: TemperatureWatch, temperatureC: number, at: string): TemperatureWatch {
  if (watch.value === null) return {value: temperatureC, changedAt: null, since: at};
  // Within a rounding error of the receiver's own step.
  if (Math.abs(temperatureC - watch.value) < TEMPERATURE_STEP_C - 1e-9) return watch;
  return {value: temperatureC, changedAt: at, since: watch.since ?? at};
}

// Whether the room temperature is frozen: true once the receiver, reporting,
// hasn't moved it for frozenAfterMs; false while it has; null with the
// check off, before a temperature, or while reporting isn't known to be
// fine (offline, stale, not yet heard).
export function temperatureFrozen(watch: TemperatureWatch, nowMs: number, frozenAfterMs: number | null, reportingProblem: boolean | null): boolean | null {
  if (frozenAfterMs === null || reportingProblem !== false || watch.value === null) return null;
  const from = Date.parse(watch.changedAt ?? watch.since ?? "");
  if (!Number.isFinite(from)) return null;
  return nowMs - from >= frozenAfterMs;
}

export function frozenRecheckAt(watch: TemperatureWatch, frozenAfterMs: number | null): number | null {
  if (frozenAfterMs === null || watch.value === null) return null;
  const from = Date.parse(watch.changedAt ?? watch.since ?? "");
  return Number.isFinite(from) ? from + frozenAfterMs : null;
}

// Frozen after, in hours: no default (empty: off), more than 0, a week at most.
export function frozenAfterSetting(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return null;
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 168) throw new Error("Frozen after must be hours, more than 0 and at most 168, or empty for off");
  return hours;
}

export interface Runtime {
  // The stretch being timed, from its last known moment; null when unknown.
  current: {running: boolean; since: number} | null;
  // The last known running, for counting off to on.
  lastRunning: boolean | null;
  // By local date (YYYY-MM-DD): time on and cycles.
  days: Record<string, {onMs: number; cycles: number}>;
}

export function restoreRuntime(saved: unknown): Runtime {
  const value = saved && typeof saved === "object" ? saved as Partial<Runtime> : {};
  const current = value.current;
  const days: Runtime["days"] = {};
  for (const [date, day] of Object.entries(value.days && typeof value.days === "object" ? value.days : {})) {
    if (/^\d{4}-\d\d-\d\d$/.test(date) && day && typeof day.onMs === "number" && typeof day.cycles === "number") days[date] = {onMs: day.onMs, cycles: day.cycles};
  }
  return {
    current: current && typeof current.running === "boolean" && typeof current.since === "number" ? {...current} : null,
    lastRunning: typeof value.lastRunning === "boolean" ? value.lastRunning : null,
    days
  };
}

const dayKey = (ms: number) => {
  const {year, month, day} = localDate(ms);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};
const nextMidnight = (ms: number) => localInstant(localDate(ms), 0, 1).getTime();

function addOn(days: Runtime["days"], fromMs: number, toMs: number): void {
  // Split at each local midnight between.
  let start = fromMs;
  while (start < toMs) {
    const end = Math.min(toMs, nextMidnight(start));
    const key = dayKey(start);
    days[key] = {onMs: (days[key]?.onMs ?? 0) + (end - start), cycles: days[key]?.cycles ?? 0};
    start = end;
  }
}

function prune(days: Runtime["days"], nowMs: number): Runtime["days"] {
  const oldest = dayKey(localInstant(localDate(nowMs), 0, -(DAYS_KEPT - 1)).getTime());
  return Object.fromEntries(Object.entries(days).filter(([date]) => date >= oldest));
}

// Credit the stretch being timed up to `untilMs`, at most capMs (Stale
// after; 0: no cap) past its last known moment. Past the cap, unknown.
function credit(runtime: Runtime, untilMs: number, capMs: number): Runtime {
  const current = runtime.current;
  if (!current || untilMs <= current.since) return runtime;
  const capped = capMs > 0 ? Math.min(untilMs, current.since + capMs) : untilMs;
  const days = {...runtime.days};
  if (current.running) addOn(days, current.since, capped);
  return {...runtime, days, current: capped < untilMs ? null : {running: current.running, since: untilMs}};
}

// A known running state at atMs: what came before credited, an off to on
// change counted, and timing on from here.
export function observeRunning(runtime: Runtime, running: boolean, atMs: number, capMs: number): Runtime {
  const credited = credit(runtime, atMs, capMs);
  const days = {...credited.days};
  if (credited.lastRunning === false && running) {
    const key = dayKey(atMs);
    days[key] = {onMs: days[key]?.onMs ?? 0, cycles: (days[key]?.cycles ?? 0) + 1};
  }
  return {current: {running, since: atMs}, lastRunning: running, days: prune(days, atMs)};
}

// The channel can't be known from atMs (offline): credited to there, then
// unknown; coming back on isn't counted as a start.
export function runtimeUnknown(runtime: Runtime, atMs: number, capMs: number): Runtime {
  const credited = credit(runtime, atMs, capMs);
  return {current: null, lastRunning: null, days: prune(credited.days, atMs)};
}

export interface RuntimeFigures {
  onTodayMin: number | null;
  onSevenDaysH: number | null;
  cyclesToday: number | null;
}

// As of nowMs, the stretch in progress included. All null before anything
// was known.
export function runtimeFigures(runtime: Runtime, nowMs: number, capMs: number): RuntimeFigures {
  if (!runtime.current && !Object.keys(runtime.days).length) return {onTodayMin: null, onSevenDaysH: null, cyclesToday: null};
  const days = prune(credit(runtime, nowMs, capMs).days, nowMs);
  const today = days[dayKey(nowMs)];
  const totalMs = Object.values(days).reduce((sum, day) => sum + day.onMs, 0);
  return {
    onTodayMin: Math.round((today?.onMs ?? 0) / 60_000),
    onSevenDaysH: Math.round(totalMs / 360_000) / 10,
    cyclesToday: today?.cycles ?? 0
  };
}

// When the figures next change with no message: the next minute while on,
// and the next local midnight (today starts again).
export function runtimeRecheckAt(runtime: Runtime, nowMs: number): number | null {
  if (!runtime.current && !Object.keys(runtime.days).length) return null;
  const midnight = nextMidnight(nowMs);
  return runtime.current?.running ? Math.min(midnight, nowMs + 60_000) : midnight;
}

// ---- Heating warm-up rate (the heating node) ----
//
// Learned as the cylinder's heat-up rate is (lib/hot-water-ready.ts): a
// run's rise to its peak over the time to it, the median of recent runs.
// A room heats more slowly and is reported on a 0.1 °C change or hourly,
// so a run counts at 1 °C over at least 30 minutes (the 0.1 °C step is then
// at most a tenth of the rise), and readings up to 70 minutes apart (an
// hour and a margin) are one run.
export const WARMUP_RULES: RunRules = {minRiseC: 1, minMinutes: 30, maxGapMs: 70 * 60_000};

// °C an hour, to a tenth, once enough runs are learned; else null.
export function warmupRate(learning: ReadyLearning): number | null {
  const perMinute = learnedRate(learning);
  return perMinute === null ? null : Math.round(perMinute * 600) / 10;
}

// ---- The hot water cylinder (the hot water node) ----

// Hygiene at, °C: no default (empty: off), 40 to 80.
export function hygieneAtSetting(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return null;
  const celsius = Number(value);
  if (!Number.isFinite(celsius) || celsius < 40 || celsius > 80) throw new Error("Hygiene at must be a temperature from 40 to 80 °C, or empty for off");
  return celsius;
}

// Cool-down: learned while the hot water is off, from the probe's readings
// in a span. A span ends when the hot water runs, or at a gap of more than
// STALE_MS; a fall of COOL_DRAW_C or more between two readings is water
// drawn off, so the span ends at the reading before it and a new one
// starts after. A span counts at COOL_MIN_MINUTES and a COOL_MIN_FALL_C
// fall (the probe's 0.1 °C step is then at most half of it, over two hours
// at least); the rate is the median of the last RATES_KEPT, once MIN_RUNS.
export const COOL_DRAW_C = 1;
export const COOL_MIN_MINUTES = 120;
export const COOL_MIN_FALL_C = 0.2;

export interface CoolLearning {
  // °C an hour, oldest first.
  rates: number[];
  span: {startC: number; startAt: string; lastC: number; lastAt: string} | null;
}

export function restoreCooling(saved: unknown): CoolLearning {
  const value = saved && typeof saved === "object" ? saved as Partial<CoolLearning> : {};
  const span = value.span;
  return {
    rates: Array.isArray(value.rates) ? value.rates.filter((rate) => typeof rate === "number" && Number.isFinite(rate) && rate > 0).slice(-RATES_KEPT) : [],
    span: span && typeof span.startC === "number" && typeof span.startAt === "string" && typeof span.lastC === "number" && typeof span.lastAt === "string" ? {...span} : null
  };
}

function endSpan(learning: CoolLearning): CoolLearning {
  const span = learning.span;
  if (!span) return learning;
  const fall = span.startC - span.lastC;
  const minutes = (Date.parse(span.lastAt) - Date.parse(span.startAt)) / 60_000;
  const rates = fall >= COOL_MIN_FALL_C && minutes >= COOL_MIN_MINUTES ? [...learning.rates, fall / (minutes / 60)].slice(-RATES_KEPT) : learning.rates;
  return {rates, span: null};
}

// A probe reading, with whether hot water is running as it's taken.
export function learnCooling(learning: CoolLearning, temperatureC: number, at: string, running: boolean | null): CoolLearning {
  if (running !== false) return endSpan(learning);
  const fresh = {startC: temperatureC, startAt: at, lastC: temperatureC, lastAt: at};
  const span = learning.span;
  if (!span) return {rates: learning.rates, span: fresh};
  if (Date.parse(at) <= Date.parse(span.lastAt)) return learning;
  // A gap, or water drawn: what came before is a span of its own; a new one starts here.
  if (Date.parse(at) - Date.parse(span.lastAt) > STALE_MS || span.lastC - temperatureC >= COOL_DRAW_C) return {...endSpan(learning), span: fresh};
  return {rates: learning.rates, span: {...span, lastC: temperatureC, lastAt: at}};
}

// The hot water ran, or the probe can't be read: the span ends.
export const endCooling = endSpan;

// °C an hour, to a tenth, once enough spans are learned; else null.
export function coolingRate(learning: CoolLearning): number | null {
  const rate = medianOfEnough(learning.rates);
  return rate === null ? null : Math.round(rate * 10) / 10;
}

// The cylinder today: its lowest and highest probe reading since local midnight.
export interface CylinderDay {
  date: string;
  minC: number;
  maxC: number;
}

export function restoreCylinderDay(saved: unknown): CylinderDay | null {
  const value = saved && typeof saved === "object" ? saved as Partial<CylinderDay> : null;
  return value && typeof value.date === "string" && typeof value.minC === "number" && typeof value.maxC === "number" ? {date: value.date, minC: value.minC, maxC: value.maxC} : null;
}

export function observeCylinderDay(day: CylinderDay | null, temperatureC: number, atMs: number): CylinderDay {
  const date = dayKey(atMs);
  if (!day || day.date !== date) return {date, minC: temperatureC, maxC: temperatureC};
  return {date, minC: Math.min(day.minC, temperatureC), maxC: Math.max(day.maxC, temperatureC)};
}

// Today's, or null once the day it's from has passed.
export function cylinderToday(day: CylinderDay | null, nowMs: number): CylinderDay | null {
  return day && day.date === dayKey(nowMs) ? day : null;
}

// Hygiene: when the probe last read at or above Hygiene at, and the hours since.
export function hygieneFromReading(lastAt: string | null, temperatureC: number, at: string, hygieneC: number | null): string | null {
  return hygieneC !== null && temperatureC >= hygieneC ? at : lastAt;
}

export function hoursSince(lastAt: string | null, nowMs: number): number | null {
  if (lastAt === null) return null;
  const ms = nowMs - Date.parse(lastAt);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 3_600_000)) : null;
}

// When those change with no message: the next local midnight (today's
// minimum and maximum), and the next whole hour since the last hygiene heat.
export function figuresRecheckAt(nowMs: number, hygieneLastAt: string | null): number | null {
  const times = [nextMidnight(nowMs)];
  if (hygieneLastAt) {
    const since = Date.parse(hygieneLastAt);
    if (Number.isFinite(since)) times.push(since + (Math.floor((nowMs - since) / 3_600_000) + 1) * 3_600_000);
  }
  const future = times.filter((time) => Number.isFinite(time) && time > nowMs);
  return future.length ? Math.min(...future) : null;
}
