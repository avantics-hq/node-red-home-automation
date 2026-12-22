"use strict";

// When the hot water will be ready: an estimate from how fast the cylinder
// has heated before, read-only. It learns the cylinder's heat-up rate (°C a
// minute) from its own probe's readings while the receiver's hot water
// channel is running, and from nothing else; until it has learned enough,
// or while it can't see the cylinder or the receiver, it says nothing.
//
// - A run is a stretch of hot water running, measured from the probe's
//   first reading in it to its highest. Running is the receiver's call for
//   hot water (a schedule or boost window), not the boiler heating the
//   cylinder: once the cylinder's own thermostat is satisfied the
//   temperature plateaus for the rest of the window, and a rate over the
//   whole run would be diluted by it. So the rate is the rise to the peak
//   over the time to the peak. It counts once that has risen at least
//   MIN_RISE_C over at least MIN_RUN_MINUTES: a probe reads to 0.0625 or
//   0.1 °C and reports about every 30 s, so over that span its resolution
//   and timing add well under 5% to the rate, and a brief burst of heat,
//   which tells little about a full reheat, isn't learned from.
// - A gap of more than STALE_MS between the probe's readings ends the run
//   without learning from it: a rate across a gap isn't one it measured.
// - The rate used is the median of the last RATES_KEPT runs' rates, so one
//   odd run (a bath drawn mid-reheat, a cold morning) doesn't drag it; it
//   needs MIN_RUNS of them first, so the median can outvote one.
// - It doesn't learn the cooling rate while off: standing loss is slow and
//   swamped by hot water drawn off, which it can't see.

export const MIN_RISE_C = 3;
export const MIN_RUN_MINUTES = 10;
export const MIN_RUNS = 3;
export const RATES_KEPT = 10;
// A probe reading older than this isn't current.
export const STALE_MS = 10 * 60_000;

// What makes a heat-up run worth learning from, and the longest gap between
// readings it's measured across. The cylinder's are the defaults; a room,
// which heats more slowly and is reported on a 0.1 °C change or hourly,
// has its own (lib/heating-figures.ts).
export interface RunRules {
  minRiseC: number;
  minMinutes: number;
  maxGapMs: number;
}

export const CYLINDER_RULES: RunRules = {minRiseC: MIN_RISE_C, minMinutes: MIN_RUN_MINUTES, maxGapMs: STALE_MS};

export interface ReadyLearning {
  // Learned heat-up rates, °C a minute, oldest first.
  rates: number[];
  // The run being measured: its first reading, its highest so far and when
  // (the rise, without the plateau after it), and its latest (for gaps).
  run: {startC: number; startAt: string; peakC: number; peakAt: string; lastAt: string} | null;
}

export function restoreLearning(saved: unknown): ReadyLearning {
  const value = saved && typeof saved === "object" ? saved as Partial<ReadyLearning> : {};
  const run = value.run;
  return {
    rates: Array.isArray(value.rates) ? value.rates.filter((rate) => typeof rate === "number" && Number.isFinite(rate) && rate > 0).slice(-RATES_KEPT) : [],
    run: run && typeof run.startC === "number" && typeof run.startAt === "string" && typeof run.peakC === "number" && typeof run.peakAt === "string" &&
      typeof run.lastAt === "string" ? {...run} : null
  };
}

// The run ended (hot water stopped, or the probe went away): learned from
// if it was long and large enough.
function endRun(learning: ReadyLearning, rules: RunRules = CYLINDER_RULES): ReadyLearning {
  const run = learning.run;
  if (!run) return learning;
  const rise = run.peakC - run.startC;
  const minutes = (Date.parse(run.peakAt) - Date.parse(run.startAt)) / 60_000;
  const rates = rise >= rules.minRiseC && minutes >= rules.minMinutes ? [...learning.rates, rise / minutes].slice(-RATES_KEPT) : learning.rates;
  return {rates, run: null};
}

// A reading, with whether the heat is running as it was taken: a cylinder's
// by default, or one measured by other rules.
export function learnFromReading(learning: ReadyLearning, temperatureC: number, at: string, running: boolean | null, rules: RunRules = CYLINDER_RULES): ReadyLearning {
  if (running !== true) return endRun(learning, rules);
  const run = learning.run;
  const fresh = {startC: temperatureC, startAt: at, peakC: temperatureC, peakAt: at, lastAt: at};
  // A gap: not measured across. A new run starts here.
  if (run && Date.parse(at) - Date.parse(run.lastAt) > rules.maxGapMs) return {rates: learning.rates, run: fresh};
  if (!run) return {rates: learning.rates, run: fresh};
  if (Date.parse(at) <= Date.parse(run.lastAt)) return learning;
  const peak = temperatureC > run.peakC ? {peakC: temperatureC, peakAt: at} : {};
  return {rates: learning.rates, run: {...run, ...peak, lastAt: at}};
}

// Hot water stopped running, or the probe can't be read: the run ends.
export const endLearning = endRun;

export function learnedRate(learning: ReadyLearning): number | null {
  return medianOfEnough(learning.rates);
}

// The median of rates once there are MIN_RUNS of them, else null: so one
// odd run doesn't drag it.
export function medianOfEnough(rates: readonly number[]): number | null {
  if (rates.length < MIN_RUNS) return null;
  const sorted = [...rates].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export type ReadyEstimate =
  | {state: "ready"; readyAt: null; minutes: 0}
  | {state: "heating"; readyAt: string; minutes: number}
  // Why it can't say: no probe reading, or an old one; the receiver offline;
  // not heating and below ready; still learning.
  | {state: "unknown"; readyAt: null; minutes: null; reason: "no-reading" | "stale" | "offline" | "not-heating" | "learning"};

export function readyEstimate(input: {
  cylinder: {temperatureC: number | null; observedAt: string; available: boolean} | null;
  receiverOnline: boolean | null;
  running: boolean | null;
  learning: ReadyLearning;
  readyAtC: number;
  nowMs: number;
}): ReadyEstimate {
  const unknown = (reason: Extract<ReadyEstimate, {state: "unknown"}>["reason"]): ReadyEstimate => ({state: "unknown", readyAt: null, minutes: null, reason});
  const {cylinder} = input;
  if (!cylinder || !cylinder.available || cylinder.temperatureC === null) return unknown("no-reading");
  const observedMs = Date.parse(cylinder.observedAt);
  if (!Number.isFinite(observedMs) || input.nowMs - observedMs > STALE_MS) return unknown("stale");
  if (cylinder.temperatureC >= input.readyAtC) return {state: "ready", readyAt: null, minutes: 0};
  if (input.receiverOnline === false) return unknown("offline");
  if (input.running !== true) return unknown("not-heating");
  const rate = learnedRate(input.learning);
  if (rate === null) return unknown("learning");
  const minutes = (input.readyAtC - cylinder.temperatureC) / rate;
  // From the reading it's based on; to the minute, as an estimate.
  const readyMs = Math.round((observedMs + minutes * 60_000) / 60_000) * 60_000;
  return {state: "heating", readyAt: new Date(readyMs).toISOString(), minutes: Math.max(0, Math.round((readyMs - input.nowMs) / 60_000))};
}

// When the estimate next changes with no new message: the probe's reading
// going stale.
export function readyRecheckAt(cylinder: {observedAt: string; available: boolean} | null): number | null {
  if (!cylinder || !cylinder.available) return null;
  const observedMs = Date.parse(cylinder.observedAt);
  return Number.isFinite(observedMs) ? observedMs + STALE_MS : null;
}

// Ready at has no default: what counts as ready is the user's to say, and
// an assumed value would be reported as if it were theirs. Empty or missing:
// null, so no readiness is said at all. Learning still runs meanwhile.
export function readyAtSetting(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return null;
  const celsius = Number(value);
  if (!Number.isFinite(celsius) || celsius < 20 || celsius > 80) throw new Error("Ready at must be a temperature from 20 to 80 °C, or empty for none");
  return celsius;
}
