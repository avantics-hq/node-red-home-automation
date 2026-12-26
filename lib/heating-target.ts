"use strict";

// The heating node's Target: one thermostat-style number, the temperature
// the heating is aiming for now, and what changing it asks for. Neutral:
// it reads the heat channel's neutral reading and schedule reading, and asks
// through the heating request contract (lib/heating-requests.ts); how a
// receiver carries out a hold is its device node's business.
//
// The target now, by the receiver's mode as its app shows it:
// - auto: the schedule's current step (blank in an off period). The
//   schedule reading is the only source in auto, so a schedule kept in
//   Node-RED can later feed the same reading;
// - heat (manual): the receiver's setpoint;
// - a boost or a hold: its setpoint;
// - off: blank;
// - its mode not known (no hold reported): the receiver's setpoint, to show;
//   a change is refused until the mode is known.
//
// Changing it asks, by mode:
// - auto: a hold at the new target until the schedule's next change, then
//   back to the schedule; with no next change known, refused;
// - heat: heat at the new target;
// - a boost or a hold: a hold at the new target with the same end;
// - off: refused (heating is off).

import type {HeatingAsk} from "./heating-requests";
import {SETPOINT_NOT_KEPT, halfDegrees} from "./heating-requests";
import type {ScheduleNow, ScheduleStep, ScheduleSteps} from "./weekly-schedule";
import {formatClock} from "./wall-clock";

// The heat channel's reading, as the heating node keeps it.
export interface TargetReading {
  setpointC?: unknown;
  targetOff?: unknown;
  displayMode?: unknown;
  boost?: unknown;
  boostMinutesLeft?: unknown;
  // A hold made on the receiver itself: heat with the hold on and minutes left.
  hold?: unknown;
  holdDurationMin?: unknown;
}

// The node's own last hold or boost, with its end: what a boost's target
// and end are when the receiver doesn't read them back.
export interface Override {
  setpointC: number;
  until: string;
  // When it was asked for; absent: not known.
  from?: string;
  // A hold (a Target change), or a boost (a Boost control).
  kind?: "hold" | "boost";
  // Its request's id: its result and command are this request's.
  id?: string;
  // The receiver didn't keep its setpoint: it's being ended, and isn't shown as running.
  notKept?: boolean;
}

// Whether the receiver, boosting, went back to its schedule's off: the
// override's setpoint not kept. Another temperature is a person's change
// (the wall thermostat's dial during a boost): theirs, shown as read, never
// fought.
function setpointLost(reading: TargetReading): boolean {
  return reading.targetOff === true;
}

// Whether the node's own running boost or hold isn't being kept, so it ends
// it: its request failed for that (the device node saw its setpoint read back
// then not stay), or, confirmed, the receiver went back to its schedule's
// off. Only the node's own: a boost made on the wall is reported as read,
// and so is a temperature a person changed during the node's own.
export function overrideNotKept(override: Override | null | undefined, reading: TargetReading | null,
  command: {id: string | null; outcome: string; reason: string | null} | null, nowMs: number): boolean {
  const own = liveOverride(override, nowMs);
  if (!own || own.notKept || !own.id || command?.id !== own.id) return false;
  if (command.outcome === "failed" && command.reason === SETPOINT_NOT_KEPT) return true;
  return command.outcome === "confirmed" && reading?.boost === true && setpointLost(reading);
}

// receiver: its mode as its app shows it isn't known (a receiver that
// doesn't report its hold), so its own setpoint is all there is to show.
export type TargetSource = "schedule" | "heat" | "boost" | "hold" | "off" | "receiver" | null;

export interface TargetNow {
  setpointC: number | null;
  source: TargetSource;
  // The schedule's off period (auto, blank).
  offBySchedule: boolean;
  // When a hold or boost ends, if known, and when it began, if the node's own record says.
  until: string | null;
  from: string | null;
}

const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;

// The override still running: one whose end hasn't passed.
export function liveOverride(override: Override | null | undefined, nowMs: number): Override | null {
  return override && Date.parse(override.until) > nowMs ? override : null;
}

export function currentTarget(reading: TargetReading | null, scheduled: ScheduleNow | null, override: Override | null, nowMs: number): TargetNow {
  const none = (source: TargetSource, offBySchedule = false): TargetNow => ({setpointC: null, source, offBySchedule, until: null, from: null});
  if (!reading) return none(null);
  const own = liveOverride(override, nowMs);
  if (reading.boost === true) {
    // Its own boost or hold the receiver went back to off on: not shown as
    // running. At another temperature (a person's change), shown as read.
    if (own && (own.notKept || setpointLost(reading))) return none(null);
    const minutes = number(reading.boostMinutesLeft);
    const until = own?.until ?? (minutes !== null ? new Date(nowMs + minutes * 60_000).toISOString() : null);
    // The receiver's real target: off (its 1 °C) is blank, whatever was asked.
    const setpointC = reading.targetOff === true ? null : number(reading.setpointC) ?? own?.setpointC ?? null;
    return {setpointC, source: own?.kind === "hold" ? "hold" : "boost", offBySchedule: false, until, from: own?.from ?? null};
  }
  if (reading.displayMode === "off") return none("off");
  if (reading.displayMode === "heat") {
    // A hold made on the receiver: heat with the hold on and the minutes it has left. With no minutes, manual heat.
    const minutes = number(reading.holdDurationMin);
    if (reading.hold === true && minutes !== null && minutes > 0) {
      return {setpointC: number(reading.setpointC), source: "hold", offBySchedule: false, until: new Date(nowMs + minutes * 60_000).toISOString(), from: null};
    }
    return {setpointC: number(reading.setpointC), source: "heat", offBySchedule: false, until: null, from: null};
  }
  if (reading.displayMode === "auto") {
    if (!scheduled) return none("schedule");
    if (scheduled.currentOff === true) return none("schedule", true);
    return {setpointC: scheduled.currentSetpointC, source: "schedule", offBySchedule: false, until: null, from: null};
  }
  const reported = number(reading.setpointC);
  return reported === null ? none(null) : {setpointC: reported, source: "receiver", offBySchedule: false, until: null, from: null};
}

// A Target change: what to ask for, or why it can't be one.
export function targetChange(setpointC: number, target: TargetNow, scheduled: ScheduleNow | null, nowMs: number): {ask: HeatingAsk} | {refused: string} {
  if (!halfDegrees(setpointC)) return {refused: `a target is 5 to 32 °C in half degrees, not ${setpointC}`};
  if (target.source === "off") return {refused: "heating is off: set the Mode to auto or heat first"};
  if (target.source === "heat") return {ask: {mode: "heat", setpointC}};
  if (target.source === "boost" || target.source === "hold") {
    if (!target.until || Date.parse(target.until) <= nowMs) return {refused: "the boost's end isn't known"};
    return {ask: {hold: {setpointC, until: target.until}}};
  }
  if (target.source === "schedule") {
    const next = scheduled?.nextChangeAt ?? null;
    if (!next || Date.parse(next) <= nowMs) return {refused: "no schedule change known: the hold would have no end"};
    // At most HOLD_MAX_MINUTES: a receiver boosts no longer, and a shorter hold is still one that ends.
    const until = Math.min(Date.parse(next), nowMs + HOLD_MAX_MINUTES * 60_000);
    return {ask: {hold: {setpointC, until: new Date(until).toISOString()}}};
  }
  return {refused: "the receiver's mode isn't known yet"};
}

// The longest hold asked for: to the schedule's next change, or 6 hours if that's further.
export const HOLD_MAX_MINUTES = 360;

// The one override state every client reads: what is overriding the
// schedule now. From the target now (currentTarget, so one classifier): its
// source, with the node's own record telling its hold from a boost. Hot
// water has no hold: its heat with the hold on is manual. Unknown with no
// reading, or while reporting is a problem (stale or offline).
export type OverrideState = "schedule" | "manual" | "hold" | "boost" | "off" | "unknown";

// One state, as now, then and next say it: its kind, its target (null when
// off, and always for hot water, whose receiver's setpoint is fixed), whether
// it heats nothing, and from and until when. Each null where not known.
export interface OverrideStep {
  kind: Exclude<OverrideState, "unknown">;
  targetC: number | null;
  off: boolean | null;
  from: string | null;
  until: string | null;
}

// now: what's in charge; null when unknown. then: what ending a hold or
// boost now (End boost) hands back to, as the device node's reading says
// (thenMode, thenSetpointC), with the schedule's step now for auto; null
// otherwise, or when not known (a hold made on the receiver itself isn't a
// boost, and what follows it isn't known). next: what the schedule does at
// now's end if nobody acts, under the schedule only: what a hold or boost
// does when it runs out on its own hasn't been seen, so isn't said.
export interface OverrideNow {
  state: OverrideState;
  now: OverrideStep | null;
  then: OverrideStep | null;
  next: OverrideStep | null;
}

export function overrideNow(target: TargetNow, problem: boolean | null, channel: "heat" | "water",
  reading: {thenMode?: unknown; thenSetpointC?: unknown} | null, schedule: ScheduleSteps | null): OverrideNow {
  const unknown: OverrideNow = {state: "unknown", now: null, then: null, next: null};
  if (problem !== false) return unknown;
  const source = target.source;
  const state: OverrideState | null = source === "schedule" ? "schedule" : source === "heat" ? "manual" : source === "off" ? "off"
    : source === "boost" ? "boost" : source === "hold" ? (channel === "water" ? "manual" : "hold") : null;
  if (!state) return unknown;
  const step = (kind: OverrideStep["kind"], targetC: number | null, off: boolean | null, from: string | null = null, until: string | null = null): OverrideStep =>
    ({kind, targetC: channel === "water" || off === true ? null : targetC, off, from, until});
  const scheduleStep = (at: ScheduleStep | null | undefined) => step("schedule", at?.setpointC ?? null, at?.off ?? null, at?.from ?? null, at?.until ?? null);
  const timed = state === "hold" || state === "boost";
  const now = state === "schedule" ? scheduleStep(schedule?.current)
    : state === "off" ? step("off", null, true)
    : timed ? step(state, target.setpointC, false, target.from, target.until)
    : step("manual", target.setpointC, false);
  const thenMode = timed ? reading?.thenMode : null;
  const then = thenMode === "auto" ? scheduleStep(schedule?.current)
    : thenMode === "heat" ? step("manual", number(reading?.thenSetpointC), false)
    : thenMode === "off" ? step("off", null, true) : null;
  const next = state === "schedule" && schedule?.next ? scheduleStep(schedule.next) : null;
  return {state, now, then, next};
}

// What Heat and the heating Boost heat to: the current target if there is
// one, else Heat target (the setting).
export function heatTo(target: TargetNow, heatTargetC: number): number {
  return halfDegrees(target.setpointC) ? target.setpointC! : heatTargetC;
}

const clock = (iso: string) => {
  const at = new Date(iso);
  return formatClock(at.getHours() * 60 + at.getMinutes());
};

// The status's target, with where it comes from: "auto: schedule 20°C, next
// 16:30 → 16°C", "heat: 20.5°C", "hold 21°C until 22:00", "off by schedule".
export function targetStatus(target: TargetNow, scheduled: ScheduleNow | null): string {
  const degrees = (value: number | null) => value === null ? "" : `${value}°C`;
  const next = scheduled?.nextChangeAt
    ? `, next ${clock(scheduled.nextChangeAt)} → ${scheduled.nextOff === true ? "off" : degrees(scheduled.nextSetpointC) || "?"}` : "";
  switch (target.source) {
    case "schedule":
      if (target.offBySchedule) return `off by schedule${next}`;
      return target.setpointC === null ? "" : `auto: schedule ${degrees(target.setpointC)}${next}`;
    case "heat":
      return target.setpointC === null ? "heat" : `heat: ${degrees(target.setpointC)}`;
    case "hold":
    case "boost":
      return [target.source, degrees(target.setpointC), target.until ? `until ${clock(target.until)}` : ""].filter(Boolean).join(" ");
    case "off":
      return "off";
    case "receiver":
      return `target ${degrees(target.setpointC)}`;
    default:
      return "";
  }
}

// Heat target, °C, the setting: what Heat and Boost heat to with no current
// target; 5 to 32 in half degrees.
export const HEAT_TARGET_DEFAULT_C = 20.5;

// compat: lasting-defaults
// Heat target: the person's chosen default, an exception to no assumed
// defaults; missing or empty (a node saved before it existed) reads as it,
// and stays so.
export function heatTargetSetting(value: unknown): number {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return HEAT_TARGET_DEFAULT_C;
  const celsius = Number(value);
  if (!halfDegrees(celsius)) throw new Error("Heat target must be 5 to 32 °C in half degrees");
  return celsius;
}
