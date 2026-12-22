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
