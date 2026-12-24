"use strict";

// Requests to a Zigbee2MQTT heating receiver: a neutral request on the
// zigbee2mqtt heating node's input becomes one /set, confirmed only from a
// fresh read-back, through the shared request loop (lib/request-core.ts).
// Nothing is ever sent without a request.
//
// The /set payloads follow Zigbee2MQTT's documentation for a dual-channel
// receiver (properties suffixed with the endpoint, _heat or _water), each
// sent as one command:
// - heat: system_mode heat, temperature_setpoint_hold 1, and on the heat
//   channel the setpoint (the water channel is on/off, with a fixed one);
// - off: system_mode off, temperature_setpoint_hold 0;
// - auto (the receiver's own schedule): system_mode heat with
//   temperature_setpoint_hold 0 and temperature_setpoint_hold_duration 0
//   (the documented stop): heat with the hold off follows the schedule.
//   A receiver of this kind was seen to read back system_mode auto when
//   set to it, yet hold its setpoint at 1 °C through a scheduled slot, so
//   auto isn't written, and a read-back of it doesn't confirm a request;
//   read back, heat with the hold off is auto, and with it on, heat
//   (lib/z2m-heating.ts displayedMode);
// - a boost: system_mode emergency_heating, temperature_setpoint_hold 1,
//   temperature_setpoint_hold_duration in minutes (360 at most), and on the
//   heat channel the setpoint if one is asked for;
// - ending a boost: the mode it had before, which clears the hold.
// It never writes a hold duration other than a boost's 1 to 360 minutes,
// or auto's 0 (the hold stopped): never 65535, an indefinite hold.
//
// Confirmed only from a reading that arrived after a read-back (a /get) was
// sent, judged a poll later, when the receiver has answered all it was
// asked: Zigbee2MQTT repeats its cached state, and echoes what was just set,
// in every message, so a message before the read-back, or one in the middle
// of its answer, can show a value the receiver doesn't hold. What counts as
// done is what the request asked of the mode and hold, and the setpoint
// where it was asked for; a boost's setpoint and minutes left are reported
// as read back (a receiver may read its duration back as null, and may not
// keep the setpoint), never assumed.

import {isObject, type MqttPublication} from "./mqtt-message";
import {judgeReading, readingFreshness, requestArrival, sendOperation, settledReading, tickRequest, type RequestSlot, type RequestTiming} from "./request-core";
import type {TraceEntry} from "./bounded-trace";
import {CHANNELS, displayedMode, neutralTarget, type ChannelReading} from "./z2m-heating";
import {SETPOINT_NOT_KEPT, askKey, askKind, describeRequest, halfDegrees, type HeatingAsk, type HeatingChannel, type HeatingMode, type AskKind, type HeatingOrigin, type HeatingRequest, type HeatingResult, type HeatingThen, type RequestOutcomeName} from "./heating-requests";

// Read back every 5 s; a send not confirmed in 30 s is sent again, 3 times in all, then failed.
export const REQUEST_TIMING: RequestTiming = {confirmationTimeoutMs: 30_000, pollMs: 5_000, maxAttempts: 3};

// A boost or hold with a setpoint is confirmed only once that setpoint has
// read back for this long. This kind of receiver was seen taking a boost's
// setpoint, reading it back, then going back to its schedule's 1 °C off
// about 5 s later with the boost's mode and minutes kept: a boost that heats
// nothing. 10 s is two read-backs past the first match.
export const SETPOINT_SETTLE_MS = 10_000;

// The one hot water boost this kind of receiver carries out: 60 minutes.
export const WATER_BOOST_MINUTES = 60;

// How far a boost's or hold's minutes left may read back from those asked
// (they count down while it's confirmed) and still be the one asked for.
export const DURATION_TOLERANCE_MIN = 2;

// Its reason when a boost's or hold's mode and hold read back, but minutes
// left other than those asked for: the receiver runs another length.
export const DURATION_DIFFERS = "duration-differs";


// What a read-back must show: the mode and hold, and a setpoint where asked,
// for at least settleMs (absent: confirmed at the first match).
interface Expected {
  mode: string;
  hold: boolean;
  setpointC: number | null;
  settleMs?: number;
  // A boost's or hold's minutes: a read-back of other minutes (not null) isn't it.
  durationMin?: number;
}

// A request being carried out: the loop's slot, what was sent and is read
// back, and when the last read-back went (a reading after it is fresh).
export interface ChannelRequest extends RequestSlot<"set"> {
  id: string;
  generation: number;
  request: string;
  write: Record<string, unknown>;
  properties: string[];
  expected: Expected;
  readAt: number | null;
  // Whether the receiver has answered a read-back of this request.
  answered: boolean;
  // Who asked, and why: carried into its results.
  origin?: HeatingOrigin;
  requestReason?: string | null;
  ask?: AskKind;
  // A hold's or boost's end (ms): its minutes are worked out again from it on
  // every send, so a send after a gap never runs past it.
  endsAt?: number | null;
}

// What the device node keeps for requests, per channel: the one in hand,
// the last taken (for older and repeated ones), when it last heard the
// channel (for freshness), and its mode before a boost (to end one).
export interface RequestState {
  requests: Partial<Record<HeatingChannel, ChannelRequest>>;
  lastTaken: Partial<Record<HeatingChannel, {generation: number; id: string; ask: string}>>;
  heardAt: Partial<Record<HeatingChannel, number>>;
  beforeBoost: Partial<Record<HeatingChannel, {mode: HeatingMode; setpointC: number | null}>>;
}

export function restoreRequestState(saved: Partial<RequestState> | undefined): RequestState {
  const perChannel = <T>(value: unknown, keep: (entry: Record<string, unknown>) => boolean): Partial<Record<HeatingChannel, T>> =>
    Object.fromEntries(CHANNELS.filter((channel) => isObject(value) && isObject((value as Record<string, unknown>)[channel]) &&
      keep((value as Record<string, Record<string, unknown>>)[channel]!)).map((channel) => [channel, {...(value as Record<string, object>)[channel]} as T]));
  return {
    requests: perChannel<ChannelRequest>(saved?.requests, (entry) => typeof entry.id === "string" && typeof entry.generation === "number" && isObject(entry.write)),
    lastTaken: perChannel(saved?.lastTaken, (entry) => typeof entry.generation === "number" && typeof entry.id === "string"),
    heardAt: Object.fromEntries(CHANNELS.filter((channel) => typeof saved?.heardAt?.[channel] === "number").map((channel) => [channel, saved!.heardAt![channel]])),
    beforeBoost: perChannel(saved?.beforeBoost, (entry) => entry.mode === "auto" || entry.mode === "heat" || entry.mode === "off")
  };
}

// A mode as written, and what its read-back shows. setpointC: heat's, on the heat channel.
function modeWrite(channel: HeatingChannel, mode: HeatingMode, setpointC: number | null): {write: Record<string, unknown>; expected: Expected} {
  const p = (name: string) => `${name}_${channel}`;
  if (mode === "heat") {
    return {
      write: {[p("system_mode")]: "heat", [p("temperature_setpoint_hold")]: 1, ...(channel === "heat" ? {[p("occupied_heating_setpoint")]: setpointC} : {})},
      expected: {mode: "heat", hold: true, setpointC: channel === "heat" ? setpointC : null}
    };
  }
  if (mode === "auto") {
    return {write: {[p("system_mode")]: "heat", [p("temperature_setpoint_hold")]: 0, [p("temperature_setpoint_hold_duration")]: 0},
      expected: {mode: "heat", hold: false, setpointC: null}};
  }
  return {write: {[p("system_mode")]: "off", [p("temperature_setpoint_hold")]: 0}, expected: {mode: "off", hold: false, setpointC: null}};
}

// What to send for a request, given the channel as last read: or why it can't be.
export function writeFor(request: HeatingRequest, reading: ChannelReading | null, beforeBoost: RequestState["beforeBoost"][HeatingChannel], nowMs = Date.now()):
  {write: Record<string, unknown>; expected: Expected} | {refused: string} {
  const {channel} = request;
  const p = (name: string) => `${name}_${channel}`;
  // Heat on the heat channel needs a setpoint: the one asked for, else the receiver's own while it's a real one.
  const heatSetpoint = (asked: number | undefined, fallback: number | null | undefined) =>
    asked ?? (halfDegrees(fallback) ? fallback! : null);
  if ("mode" in request) {
    if (request.mode === "heat" && channel === "heat") {
      const setpointC = heatSetpoint(request.setpointC, reading?.setpointC);
      if (setpointC === null) return {refused: "heat needs a setpoint: the receiver doesn't hold one, so ask with setpointC"};
      return modeWrite(channel, "heat", setpointC);
    }
    return modeWrite(channel, request.mode, null);
  }
  if ("setpointC" in request) {
    return {write: {[p("occupied_heating_setpoint")]: request.setpointC}, expected: {mode: reading?.mode ?? "", hold: reading?.hold ?? false, setpointC: request.setpointC}};
  }
  // A hold, as this receiver can: a boost to its until, to the minute up,
  // at most 360 (the receiver may still end it at its next schedule change).
  // Never a boost or a hold into a channel that's off: a boost written while
  // off was seen never to end on this kind of receiver. Ask for a mode first.
  if ("hold" in request || "boost" in request) {
    const mode = reading?.mode ?? null;
    if (mode === "off") return {refused: "boost needs the channel on: it's off"};
    // Not known yet (no reading since a restart): it may be off, so not now.
    if (mode === null) return {refused: "the channel's mode isn't known yet: wait for a reading"};
  }
  // Written in order, the duration before the setpoint: Zigbee2MQTT writes a
  // set's keys in the order given, and with the setpoint before the duration
  // this kind of receiver was seen to drop a half-degree boost setpoint to its
  // base within about 5 s, never heating (2026-12-24); with the duration first
  // it holds.
  // This kind of receiver boosts hot water for exactly 60 minutes: boosts of
  // 30, 90 and 120 were echoed, then read back 59 at the first read-back.
  // Any other length is refused rather than reported as what it isn't.
  if ("boost" in request && channel === "water" && request.boost.minutes !== WATER_BOOST_MINUTES) {
    return {refused: `this receiver boosts hot water for exactly ${WATER_BOOST_MINUTES} minutes`};
  }
  if ("hold" in request) {
    const minutes = Math.ceil((Date.parse(request.hold.until) - nowMs) / 60_000);
    if (minutes < 1) return {refused: "the hold's until has passed"};
    if (minutes > 360) return {refused: "the hold's until is more than 360 minutes ahead, longer than this receiver can boost"};
    return {
      write: {[p("system_mode")]: "emergency_heating", [p("temperature_setpoint_hold")]: 1, [p("temperature_setpoint_hold_duration")]: minutes,
        [p("occupied_heating_setpoint")]: request.hold.setpointC},
      // A hold is a target: confirmed only once its setpoint reads back, and stays.
      expected: {mode: "emergency_heating", hold: true, setpointC: request.hold.setpointC, settleMs: SETPOINT_SETTLE_MS, durationMin: minutes}
    };
  }
  if ("boost" in request) {
    return {
      write: {[p("system_mode")]: "emergency_heating", [p("temperature_setpoint_hold")]: 1, [p("temperature_setpoint_hold_duration")]: request.boost.minutes,
        ...(request.boost.setpointC !== undefined ? {[p("occupied_heating_setpoint")]: request.boost.setpointC} : {})},
      // The mode and hold, and a heating boost's setpoint, which must stay:
      // a boost the receiver doesn't hold the setpoint for heats nothing. Its
      // duration read back must be the one asked for, near enough (it counts
  // down), though a receiver may not read it back at all (null).
      expected: request.boost.setpointC !== undefined
        ? {mode: "emergency_heating", hold: true, setpointC: request.boost.setpointC, settleMs: SETPOINT_SETTLE_MS, durationMin: request.boost.minutes}
        : {mode: "emergency_heating", hold: true, setpointC: null, durationMin: request.boost.minutes}
    };
  }
  if (reading && reading.mode !== null && reading.mode !== "emergency_heating") return {refused: "there's no boost to end"};
  if (!beforeBoost) return {refused: "its mode before the boost isn't known: ask for a mode instead"};
  const after = afterBoost(channel, beforeBoost);
  if (!after) return {refused: "its setpoint before the boost isn't known: ask for mode heat with a setpoint instead"};
  return modeWrite(channel, after.mode, after.setpointC);
}

// What ending a boost goes back to: its mode before the boost, and on the
// heat channel heat's setpoint; null when that isn't known (ending it is
// then refused). A hold is written as a boost, so it ends the same way.
export function afterBoost(channel: HeatingChannel, beforeBoost: RequestState["beforeBoost"][HeatingChannel]): {mode: HeatingMode; setpointC: number | null} | null {
  if (!beforeBoost) return null;
  if (beforeBoost.mode !== "heat" || channel !== "heat") return {mode: beforeBoost.mode, setpointC: null};
  return halfDegrees(beforeBoost.setpointC) ? {mode: "heat", setpointC: beforeBoost.setpointC} : null;
}

// A reading's thenMode and thenSetpointC: while it boosts, what ending the
// boost goes back to (afterBoost); otherwise, or not known, null. Ending a
// boost here means End boost; what this receiver does when a boost it was
// written runs out on its own isn't assumed.
export function thenOf(state: RequestState, channel: HeatingChannel, boosting: boolean | null): HeatingThen {
  const after = boosting === true ? afterBoost(channel, state.beforeBoost[channel]) : null;
  return {thenMode: after?.mode ?? null, thenSetpointC: after?.setpointC ?? null};
}

// Whether a read-back shows what was asked. The setpointC-only request
// checks only the setpoint.
export function satisfies(expected: Expected, reading: ChannelReading | null, setpointOnly: boolean): boolean {
  if (!reading) return false;
  const setpointOk = expected.setpointC === null || (reading.setpointC !== null && Math.abs(reading.setpointC - expected.setpointC) < 0.01);
  if (setpointOnly) return setpointOk;
  return reading.mode === expected.mode && reading.hold === expected.hold && setpointOk && durationOk(expected, reading);
}

// Its minutes left, where read back, near those asked for. Unread (null),
// or 0 (a running boost never has none left: the receiver was seen reading
// back 0 before the boost's minutes), is no evidence either way.
function durationOk(expected: Expected, reading: ChannelReading): boolean {
  if (expected.durationMin === undefined || typeof reading.holdDurationMin !== "number" || reading.holdDurationMin <= 0) return true;
  return Math.abs(reading.holdDurationMin - expected.durationMin) <= DURATION_TOLERANCE_MIN;
}

export function observedOf(reading: ChannelReading | null): HeatingResult["observed"] {
  if (!reading) return null;
  const shown = displayedMode(reading);
  // Its target as the contract has it: off, not 1 °C.
  return {mode: reading.mode, hold: reading.hold, holdDurationMin: reading.holdDurationMin, ...neutralTarget(reading.setpointC), ...shown};
}

const getProperties = (channel: HeatingChannel) =>
  ["system_mode", "temperature_setpoint_hold", "temperature_setpoint_hold_duration", ...(channel === "heat" ? ["occupied_heating_setpoint"] : [])]
    .map((name) => `${name}_${channel}`);

interface Topics {set: string; get: string}

// A request arriving: refused, a repeat, older than one taken, or taken
// (superseding one in hand), its /set sent.
export function takeRequest(state: RequestState, request: HeatingRequest, reading: ChannelReading | null, topics: Topics, nowMs: number, observedAt: string) {
  const publications: MqttPublication[] = [];
  const results: HeatingResult[] = [];
  const traces: TraceEntry[] = [];
  const {channel} = request;
  const words = describeRequest(request);
  const result = (outcome: RequestOutcomeName, reason: string | null, extra: Partial<HeatingResult> = {}): HeatingResult =>
    ({kind: "result", channel, id: request.id, generation: request.generation, request: words, outcome, reason, origin: request.origin, requestReason: request.reason,
      ask: askKind(request), attempt: null, observed: null, observedAt, ...extra});
  const last = state.lastTaken[channel];
  const arrival = requestArrival(last ? {generation: last.generation, requestId: last.id} : null, request.generation, request.id, last?.ask === askKey(request));
  if (arrival === "duplicate") {
    traces.push({event: "request", outcome: "duplicate", reason: null, details: {channel, id: request.id}});
    return {publications, results, traces};
  }
  if (arrival === "stale" || arrival === "conflict") {
    const reason = arrival === "stale" ? "older-generation" : "generation-conflict";
    results.push(result("refused", reason));
    traces.push({event: "request", outcome: "refused", reason, details: {channel, id: request.id, generation: request.generation}});
    return {publications, results, traces};
  }
  const write = writeFor(request, reading, state.beforeBoost[channel], nowMs);
  // Taken, whether or not it can be carried out: a later one with this generation is a repeat or a conflict.
  state.lastTaken = {...state.lastTaken, [channel]: {generation: request.generation, id: request.id, ask: askKey(request)}};
  const before = state.requests[channel];
  if (before) {
    results.push({...result("superseded", "newer-request"), id: before.id, generation: before.generation, request: before.request,
      origin: before.origin ?? "flow", requestReason: before.requestReason ?? null, ask: before.ask ?? null});
    traces.push({event: "request", outcome: "superseded", reason: null, details: {channel, id: before.id, by: request.id}});
  }
  if ("refused" in write) {
    state.requests = withoutChannel(state.requests, channel);
    results.push(result("refused", write.refused));
    traces.push({event: "request", outcome: "refused", reason: write.refused, details: {channel, id: request.id}});
    return {publications, results, traces};
  }
  const carried: ChannelRequest = {pending: null, lastAttempt: 0, id: request.id, generation: request.generation, request: words, write: write.write,
    properties: getProperties(channel), expected: write.expected, readAt: null, answered: false, origin: request.origin, requestReason: request.reason, ask: askKind(request),
    endsAt: "hold" in request ? Date.parse(request.hold.until) : "boost" in request ? nowMs + request.boost.minutes * 60_000 : null};
  sendOperation(carried, "set", 1, nowMs, REQUEST_TIMING, () => publications.push({topic: topics.set, payload: JSON.stringify(write.write)}));
  state.requests = {...state.requests, [channel]: carried};
  results.push(result("sent", null, {attempt: 1}));
  traces.push({event: "request", outcome: "sent", reason: null, details: {channel, id: request.id, write: write.write}});
  return {publications, results, traces};
}

const withoutChannel = <T>(record: Partial<Record<HeatingChannel, T>>, channel: HeatingChannel) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== channel)) as Partial<Record<HeatingChannel, T>>;

const setpointOnly = (request: ChannelRequest) => Object.keys(request.write).length === 1 && Object.keys(request.write)[0]!.startsWith("occupied_heating_setpoint");

// Its timer: for each request in hand, a fresh read-back judged (confirmed),
// else read back, sent again or failed, as the loop says.
export function tickRequests(state: RequestState, readings: Record<HeatingChannel, ChannelReading | null>, topics: Topics, nowMs: number, observedAt: string) {
  const publications: MqttPublication[] = [];
  const results: HeatingResult[] = [];
  const traces: TraceEntry[] = [];
  for (const channel of CHANNELS) {
    const carried = state.requests[channel];
    if (!carried) continue;
    const result = (outcome: RequestOutcomeName, reason: string | null, extra: Partial<HeatingResult> = {}): HeatingResult =>
      ({kind: "result", channel, id: carried.id, generation: carried.generation, request: carried.request, outcome, reason,
        origin: carried.origin ?? "flow", requestReason: carried.requestReason ?? null, ask: carried.ask ?? null, attempt: carried.lastAttempt,
        observed: null, observedAt, ...extra});
    const heard = state.heardAt[channel];
    // Only what the receiver said after the read-back went: never its cached state.
    const fresh = carried.readAt !== null && heard !== undefined && readingFreshness(heard, carried.readAt, null) === "fresh";
    if (fresh) carried.answered = true;
    const settled = fresh && settledReading(carried, satisfies(carried.expected, readings[channel], setpointOnly(carried)), nowMs, carried.expected.settleMs ?? 0);
    if (fresh && judgeReading(carried, settled, false, false) === "confirmed") {
      state.requests = withoutChannel(state.requests, channel);
      // What it confirmed is its mode now: a boost after it ends back to that
      // (manual heat at its setpoint, say), though the receiver reports
      // nothing more until something changes.
      keepBeforeBoost(state, channel, readings[channel]);
      results.push(result("confirmed", null, {observed: observedOf(readings[channel])}));
      traces.push({event: "request", outcome: "confirmed", reason: null, details: {channel, id: carried.id}});
      continue;
    }
    // A hold or boost whose end has come: not sent again.
    const duration = Object.keys(carried.write).find((key) => key.startsWith("temperature_setpoint_hold_duration"));
    const minutesLeft = typeof carried.endsAt === "number" ? Math.ceil((carried.endsAt - nowMs) / 60_000) : null;
    if (minutesLeft !== null && minutesLeft < 1 && carried.pending && nowMs >= carried.pending.deadlineAt) {
      state.requests = withoutChannel(state.requests, channel);
      results.push(result("failed", "its end has passed", {observed: observedOf(readings[channel])}));
      traces.push({event: "request", outcome: "failed", reason: "ended", details: {channel, id: carried.id}});
      continue;
    }
    const outcome = tickRequest(carried, nowMs, REQUEST_TIMING, () => true,
      // Sent again: a hold's or boost's minutes as there are now left.
      () => publications.push({topic: topics.set, payload: JSON.stringify(duration && minutesLeft !== null
        ? {...carried.write, [duration]: Math.min(360, minutesLeft)} : carried.write)}),
      () => publications.push({topic: topics.get, payload: JSON.stringify(Object.fromEntries(carried.properties.map((property) => [property, ""])))}));
    if (outcome.kind === "polled") {
      carried.readAt = nowMs;
      traces.push({event: "request", outcome: "read-back", reason: null, details: {channel, id: carried.id}});
    } else if (outcome.kind === "retry") {
      // Sent again: what was read since says nothing of this send.
      carried.readAt = null;
      results.push(result("retry", "not-confirmed", {attempt: outcome.attempt, observed: observedOf(readings[channel])}));
      traces.push({event: "request", outcome: "retry", reason: null, details: {channel, id: carried.id, attempt: outcome.attempt}});
    } else if (outcome.kind === "failed") {
      state.requests = withoutChannel(state.requests, channel);
      // Read back but not as asked: its mode and hold but not its setpoint (a
      // boost or hold the receiver didn't keep); or otherwise; or never answered at all.
      const reading = readings[channel];
      const setpointLost = carried.expected.setpointC !== null && satisfies({...carried.expected, setpointC: null, durationMin: undefined}, reading, false) &&
        !satisfies({...carried.expected, durationMin: undefined}, reading, false);
      // Its mode, hold and setpoint, but other minutes left: the receiver runs another length.
      const durationDiffers = !setpointLost && carried.expected.durationMin !== undefined &&
        satisfies({...carried.expected, durationMin: undefined}, reading, false) && !satisfies(carried.expected, reading, false);
      results.push(result("failed", !carried.answered ? "no-read-back" : setpointLost ? SETPOINT_NOT_KEPT : durationDiffers ? DURATION_DIFFERS : "read-back-differs",
        {observed: observedOf(reading)}));
      traces.push({event: "request", outcome: "failed", reason: outcome.reason, details: {channel, id: carried.id}});
    }
    if (state.requests[channel]) state.requests = {...state.requests, [channel]: carried};
  }
  return {publications, results, traces};
}

// A report of the channel: heard now (for freshness), and, with no request
// in hand (whose own echoes it could be), its mode before any boost.
export function heardChannel(state: RequestState, channel: HeatingChannel, reading: ChannelReading, nowMs: number): void {
  state.heardAt = {...state.heardAt, [channel]: nowMs};
  if (state.requests[channel]) return;
  keepBeforeBoost(state, channel, reading);
}

// Its mode while not boosting, to end a boost by: as the receiver's app
// shows it (heat with the hold off is auto, the schedule), so ending a boost
// goes back to the schedule, not to a hold; or to manual heat at its setpoint.
function keepBeforeBoost(state: RequestState, channel: HeatingChannel, reading: ChannelReading | null): void {
  if (!reading) return;
  const shown = displayedMode(reading);
  if (shown.boost === false && shown.displayMode !== null) {
    state.beforeBoost = {...state.beforeBoost, [channel]: {mode: shown.displayMode, setpointC: reading.setpointC}};
  }
}

// When its timer should next wake for the requests in hand.
export function requestsWakeAt(state: RequestState): number | null {
  const times = CHANNELS.map((channel) => state.requests[channel]).filter((carried): carried is ChannelRequest => !!carried?.pending)
    .map((carried) => Math.min(carried.pending!.nextAt, carried.pending!.deadlineAt));
  return times.length ? Math.min(...times) : null;
}

// Requests restored on start whose deadline passed while Node-RED was down:
// dropped, never sent again late, with a failed result.
export function dropOverdue(state: RequestState, nowMs: number, observedAt: string): HeatingResult[] {
  const results: HeatingResult[] = [];
  for (const channel of CHANNELS) {
    const carried = state.requests[channel];
    if (!carried?.pending || nowMs < carried.pending.deadlineAt) continue;
    state.requests = withoutChannel(state.requests, channel);
    results.push({kind: "result", channel, id: carried.id, generation: carried.generation, request: carried.request, outcome: "failed",
      origin: carried.origin ?? "flow", requestReason: carried.requestReason ?? null, ask: carried.ask ?? null,
      reason: "Node-RED was down", attempt: carried.lastAttempt, observed: null, observedAt});
  }
  return results;
}
