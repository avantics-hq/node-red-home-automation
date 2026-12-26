"use strict";

// The heating request contract: what a heating or hot water node asks of a
// receiver, and what the receiver's device node says became of it. Neutral:
// no device's vocabulary. A device node that commands a receiver (the
// zigbee2mqtt heating node, lib/z2m-heating-requests.ts) takes these
// requests, translates them for its device, confirms them from what it reads
// back, and answers with results; the generic nodes depend only on this.
//
// - A request: {kind: "request", channel, id, generation} with one ask: a
//   mode (auto: the receiver's own schedule; heat, held, with a setpoint on
//   the heat channel; off), a setpoint, a boost for some minutes, or ending
//   a boost.
// - generation orders requests to a channel: a newer one supersedes the one
//   in hand; an older one, or another ask with the same generation, is
//   refused; the same request again is a repeat (lib/request-core.ts).
// - A result: {kind: "result", channel, id, generation, request (in words),
//   outcome, reason, attempt, observed, observedAt}.

import {isObject} from "./mqtt-message";

// A receiver's channels: heating, and hot water on some.
export type HeatingChannel = "heat" | "water";
export const CHANNELS: readonly HeatingChannel[] = ["heat", "water"];

export const SETPOINT_MIN_C = 5;
export const SETPOINT_MAX_C = 32;
export const BOOST_MINUTES_MAX = 360;

export type HeatingMode = "auto" | "heat" | "off";

// One of these, for one channel.
export type HeatingAsk =
  | {mode: HeatingMode; setpointC?: number}
  | {setpointC: number}
  | {boost: {minutes: number; setpointC?: number}}
  // Aim for setpointC until a time (ISO), then return to normal: an
  // override, the heat channel only. A device node fulfils it as its
  // receiver can (lib/z2m-heating-requests.ts: a boost to then).
  | {hold: {setpointC: number; until: string}}
  | {endBoost: true};

// Who asked, and why: a Home Assistant control, a policy, the heating node
// itself (ending its own boost or hold the receiver didn't keep), or a flow
// wired in by a user (a request without an origin). Carried into its
// results, so a result says what it answers.
export type HeatingOrigin = "control" | "hygiene" | "frost" | "node" | "flow";

// A failed boost's or hold's reason when the receiver took its mode and hold
// but didn't keep its setpoint; also the reason the heating node gives for
// ending one.
export const SETPOINT_NOT_KEPT = "setpoint-not-kept";

// What a request asks, in a word: for a result, and a history.
export const ASK_KINDS = ["mode", "setpoint", "boost", "hold", "endBoost"] as const;
export type AskKind = typeof ASK_KINDS[number];
export function askKind(request: HeatingAsk): AskKind {
  return "boost" in request ? "boost" : "hold" in request ? "hold" : "endBoost" in request ? "endBoost" : "mode" in request ? "mode" : "setpoint";
}
export const ORIGINS: readonly HeatingOrigin[] = ["control", "hygiene", "frost", "node", "flow"];

export type HeatingRequest = {channel: HeatingChannel; id: string; generation: number; origin: HeatingOrigin; reason: string | null} & HeatingAsk;

// A request's origin as sent: one of ORIGINS, else "flow" (never refused);
// unknown: the value that wasn't one, to trace.
export function requestOrigin(raw: unknown): {origin: HeatingOrigin; unknown: string | null} {
  if (raw === undefined || raw === null) return {origin: "flow", unknown: null};
  return ORIGINS.includes(raw as HeatingOrigin) ? {origin: raw as HeatingOrigin, unknown: null} : {origin: "flow", unknown: String(raw)};
}

export type RequestOutcomeName = "sent" | "retry" | "confirmed" | "failed" | "superseded" | "refused";

// What the device node says of a request, on the channel's output.
export interface HeatingResult {
  kind: "result";
  channel: HeatingChannel;
  id: string | null;
  generation: number | null;
  // What was asked, in words: "mode auto", "setpoint 20.5°C", "boost 30 min", "end boost".
  request: string;
  outcome: RequestOutcomeName;
  // The request's origin and reason, as it carried them, and what kind of ask it was.
  origin: HeatingOrigin;
  requestReason: string | null;
  ask: AskKind | null;
  reason: string | null;
  attempt: number | null;
  // The channel as read back when confirmed or failed; null otherwise.
  observed: {mode: string | null; hold: boolean | null; holdDurationMin: number | null; setpointC: number | null; targetOff: boolean | null; displayMode: string | null;
    boost: boolean | null; boostMinutesLeft: number | null} | null;
  observedAt: string;
}

export const MODES: readonly HeatingMode[] = ["auto", "heat", "off"];
// A setpoint a request can ask for.
export const halfDegrees = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= SETPOINT_MIN_C && value <= SETPOINT_MAX_C &&
  Number.isInteger(value * 2);
const SETPOINT_RULE = `a setpoint is ${SETPOINT_MIN_C} to ${SETPOINT_MAX_C} °C in half degrees`;

// A request as sent, checked: the request, or why it's refused (and its
// channel, when that much could be read).
export function parseRequest(raw: Record<string, unknown>): {request: HeatingRequest} | {refused: string; channel: HeatingChannel | null} {
  const channel: HeatingChannel | null = raw.channel === "heat" || raw.channel === "water" ? raw.channel : null;
  const refuse = (refused: string) => ({refused, channel});
  if (!channel) return refuse(`a request needs channel "heat" or "water"`);
  if (typeof raw.id !== "string" || !raw.id.trim()) return refuse("a request needs an id (text)");
  if (!Number.isInteger(raw.generation) || (raw.generation as number) < 1) return refuse("a request needs a generation (a whole number, 1 or more)");
  const asks = ["mode", "setpointC", "boost", "hold", "endBoost"].filter((field) => raw[field] !== undefined);
  // A mode of heat may carry its setpoint.
  const isModeWithSetpoint = asks.length === 2 && asks.includes("mode") && asks.includes("setpointC");
  if (asks.length !== 1 && !isModeWithSetpoint) return refuse("a request asks one thing: mode, setpointC, boost, hold or endBoost");
  const base = {channel, id: raw.id.trim(), generation: raw.generation as number, origin: requestOrigin(raw.origin).origin,
    reason: typeof raw.reason === "string" && raw.reason.trim() ? raw.reason.trim() : null};
  if (raw.mode !== undefined) {
    if (!MODES.includes(raw.mode as HeatingMode)) return refuse(`mode must be auto, heat or off, not ${JSON.stringify(raw.mode)}`);
    if (raw.setpointC !== undefined) {
      if (raw.mode !== "heat" || channel !== "heat") return refuse("only heat on the heat channel takes a setpoint with its mode");
      if (!halfDegrees(raw.setpointC)) return refuse(SETPOINT_RULE);
      return {request: {...base, mode: "heat", setpointC: raw.setpointC as number}};
    }
    return {request: {...base, mode: raw.mode as HeatingMode}};
  }
  if (raw.setpointC !== undefined) {
    if (channel !== "heat") return refuse("the water channel has no setpoint: ask for a mode or a boost");
    if (!halfDegrees(raw.setpointC)) return refuse(SETPOINT_RULE);
    return {request: {...base, setpointC: raw.setpointC as number}};
  }
  if (raw.hold !== undefined) {
    const hold = isObject(raw.hold) ? raw.hold : null;
    if (channel !== "heat") return refuse("a hold is for the heat channel");
    if (!hold || !halfDegrees(hold.setpointC)) return refuse(`a hold is {setpointC, until}: ${SETPOINT_RULE}`);
    if (typeof hold.until !== "string" || !Number.isFinite(Date.parse(hold.until))) return refuse("a hold's until must be an ISO time");
    return {request: {...base, hold: {setpointC: hold.setpointC as number, until: new Date(Date.parse(hold.until)).toISOString()}}};
  }
  if (raw.boost !== undefined) {
    const boost = isObject(raw.boost) ? raw.boost : null;
    const minutes = boost?.minutes;
    if (!boost || !Number.isInteger(minutes) || (minutes as number) < 1 || (minutes as number) > BOOST_MINUTES_MAX) {
      return refuse(`a boost is {minutes: 1 to ${BOOST_MINUTES_MAX}}`);
    }
    if (boost.setpointC !== undefined) {
      if (channel !== "heat") return refuse("a hot water boost has no setpoint");
      if (!halfDegrees(boost.setpointC)) return refuse(SETPOINT_RULE);
      return {request: {...base, boost: {minutes: minutes as number, setpointC: boost.setpointC as number}}};
    }
    return {request: {...base, boost: {minutes: minutes as number}}};
  }
  if (raw.endBoost !== true) return refuse("endBoost must be true");
  return {request: {...base, endBoost: true}};
}

// The request in words, for its result and the status.
export function describeRequest(request: HeatingAsk): string {
  if ("boost" in request) return `boost ${request.boost.minutes} min` + (request.boost.setpointC !== undefined ? ` at ${request.boost.setpointC}°C` : "");
  if ("endBoost" in request) return "end boost";
  if ("hold" in request) {
    const until = new Date(request.hold.until);
    return `hold ${request.hold.setpointC}°C until ${String(until.getHours()).padStart(2, "0")}:${String(until.getMinutes()).padStart(2, "0")}`;
  }
  if ("mode" in request) return `mode ${request.mode}` + (request.setpointC !== undefined ? ` at ${request.setpointC}°C` : "");
  return `setpoint ${request.setpointC}°C`;
}

// The ask without its id and generation, to tell a repeat from a conflict.
export const askKey = (request: HeatingRequest) => {
  // Who asked, and why, aren't what was asked.
  const {channel: _channel, id: _id, generation: _generation, origin: _origin, reason: _reason, ...ask} = request;
  return JSON.stringify(ask);
};

// The channel as read back, in a result: the receiver's own mode, its hold,
// and what its app would show (see the readings of lib/z2m-heating.ts).
export type HeatingObserved = NonNullable<HeatingResult["observed"]>;

// A channel's target in a reading: a setpoint, or off. A receiver whose
// target is off (it holds no temperature, as in a schedule's off period)
// reads setpointC null and targetOff true; targetOff null while unknown.
// Its schedule reading says the same of its current and next steps:
// currentOff and nextOff, with their setpoints null.
export interface HeatingTarget {
  setpointC: number | null;
  targetOff: boolean | null;
}

// What follows a boost, in a reading: the mode ending it goes back to, and
// on the heat channel heat's setpoint (null for auto, off and hot water).
// Both null while the channel isn't boosting, or when that isn't known. A
// hold a receiver carries out as a boost is followed the same way.
export interface HeatingThen {
  thenMode: HeatingMode | null;
  thenSetpointC: number | null;
}

// A channel's 7-day schedule, read-only: whose plan it is ("receiver": the
// receiver's own; "node": a later plan kept in Node-RED, the same shape), each
// day Monday first, and when it was last read. Each step lasts until the
// next; every day's first is "00:00", carried over from the day before, so a
// consumer never works out midnight. An off period is off: true with
// setpointC null; a step that is on but has no setpoint (hot water) has
// setpointC null and off false.
export const WEEK_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type WeekDayName = typeof WEEK_DAYS[number];
export interface WeekStep {
  from: string;
  setpointC: number | null;
  off: boolean;
}
export interface HeatingWeek {
  source: "receiver" | "node";
  days: Array<{day: WeekDayName; steps: WeekStep[]}>;
  readAt: string;
}

// A week as received: the shape above, or null (not read yet, or not one).
export function restoreWeek(value: unknown): HeatingWeek | null {
  if (!value || typeof value !== "object") return null;
  const week = value as Partial<HeatingWeek>;
  if ((week.source !== "receiver" && week.source !== "node") || typeof week.readAt !== "string" || !Number.isFinite(Date.parse(week.readAt))) return null;
  if (!Array.isArray(week.days) || week.days.length !== 7) return null;
  const days = week.days.map((entry, index) => {
    const day = entry as {day?: unknown; steps?: unknown};
    if (day?.day !== WEEK_DAYS[index] || !Array.isArray(day.steps) || !day.steps.length) return null;
    const steps = day.steps.map((raw) => {
      const step = raw as Partial<WeekStep>;
      const ok = typeof step?.from === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(step.from) && typeof step.off === "boolean" &&
        (step.setpointC === null || (typeof step.setpointC === "number" && Number.isFinite(step.setpointC))) && !(step.off && step.setpointC !== null);
      return ok ? {from: step.from!, setpointC: step.setpointC!, off: step.off!} : null;
    });
    return steps.every(Boolean) && steps[0]!.from === "00:00" ? {day: WEEK_DAYS[index]!, steps: steps as WeekStep[]} : null;
  });
  return days.every(Boolean) ? {source: week.source, days: days as HeatingWeek["days"], readAt: week.readAt} : null;
}
