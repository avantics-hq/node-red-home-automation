"use strict";

// A Zigbee2MQTT heating receiver (a boiler's wireless receiver, with a
// heating channel and, on some, a hot water channel) as neutral readings.
// Later nodes judge the heating and the hot water from these readings; this
// one reports what the receiver says, and how often it says it. It sets
// nothing unless a request arrives on its input (lib/z2m-heating-requests.ts).
//
// From Zigbee2MQTT's documentation (MQTT topics and messages, device
// availability, exposes):
// - <base>/bridge/devices, retained, lists each device with its exposes: a
//   multi-endpoint device's properties carry the endpoint as a suffix
//   (local_temperature_heat, system_mode_water) and an access bit field, 4
//   meaning the value can be read with a get;
// - the device publishes its state as JSON on <base>/<name> (not retained
//   unless set for the device);
// - <base>/<name>/get with {"<property>": ""} asks it to report those
//   properties: a read, never a change;
// - availability is {"state": "online" | "offline"} on
//   <base>/<name>/availability, retained.
// - every message carries the device's whole cached state, not only what it
//   just sent (cache_state, on by default), and Zigbee2MQTT may send it again
//   when it starts (cache_state_send_on_startup), so a message proves only
//   that something was sent. With last_seen set, each message also says
//   when the device itself was last heard (an ISO date or epoch ms):
//   passed on as lastSeenAt, so the heating and hot water nodes can tell a
//   real report from a cached one.

import type {TraceEntry} from "./bounded-trace";
import {isObject, parsedPayload, type MqttPublication} from "./mqtt-message";
import {mergeSchedule, restoreSchedule, scheduledNow, weekSteps, type ScheduleByDay, type ScheduleNow} from "./weekly-schedule";
import {CHANNELS, parseRequest, requestOrigin, type HeatingChannel, type HeatingResult, type HeatingTarget, type HeatingThen, type HeatingWeek} from "./heating-requests";
import {dropOverdue, heardChannel, restoreRequestState, takeRequest, thenOf, tickRequests, type RequestState} from "./z2m-heating-requests";

// Its channels, as the heating request contract names them.
export {CHANNELS, type HeatingChannel};

// The properties read for each channel, as <name>_<channel>; each only if
// the receiver exposes it readable. A setpoint hold (on some receivers, as
// a boost or an override of the schedule) and its minutes left.
const FIELDS = ["local_temperature", "occupied_heating_setpoint", "system_mode", "running_state",
  "temperature_setpoint_hold", "temperature_setpoint_hold_duration"] as const;

export interface Z2mHeatingConfig {
  baseTopic: string;
  friendlyName: string;
}

// What a channel last said; null where it hasn't said. mode is the
// receiver's own system mode, never relabelled.
export interface ChannelReading {
  temperatureC: number | null;
  setpointC: number | null;
  mode: string | null;
  running: boolean | null;
  hold: boolean | null;
  holdDurationMin: number | null;
}

export interface WeeklySchedule {
  days: string[];
  transitions: Array<{setpointC: number; minute: number}>;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

// Zigbee2MQTT's weekly_schedule: {days: [weekday names], transitions:
// [{heating_setpoint: °C, time: minutes from midnight}]}, one or more days
// a message. Anything else, or no valid transition: null.
export function parseWeeklySchedule(raw: unknown): WeeklySchedule | null {
  if (!isObject(raw) || !Array.isArray(raw.days) || !Array.isArray(raw.transitions)) return null;
  const days = raw.days.filter((day): day is string => typeof day === "string" && WEEKDAYS.includes(day.toLowerCase())).map((day) => day.toLowerCase());
  const transitions = raw.transitions
    .filter((transition) => isObject(transition) && typeof transition.heating_setpoint === "number" && Number.isFinite(transition.heating_setpoint) &&
      typeof transition.time === "number" && Number.isInteger(transition.time) && transition.time >= 0 && transition.time < 1440)
    .map((transition) => ({setpointC: (transition as {heating_setpoint: number}).heating_setpoint, minute: (transition as {time: number}).time}))
    .sort((a, b) => a.minute - b.minute);
  return days.length && transitions.length ? {days, transitions} : null;
}

// What an app for the receiver shows, from its reading: its mode as auto,
// heat or off, and whether it's boosting and for how much longer.
export interface DisplayedMode {
  displayMode: "auto" | "heat" | "off" | null;
  boost: boolean | null;
  boostMinutesLeft: number | null;
}

// The longest a boost is taken to run: a longer hold, or the receiver's
// "for ever" value, is not a boost's time left.
const BOOST_MINUTES_MAX = 360;

// Off when its mode is off; heat while it boosts (emergency_heating) or
// holds a setpoint; auto when it doesn't hold. Nothing it hasn't said is
// assumed: an unknown mode, or an unknown hold outside off and a boost, is
// null.
export function displayedMode(reading: Pick<ChannelReading, "mode" | "hold" | "holdDurationMin">): DisplayedMode {
  const {mode, hold, holdDurationMin} = reading;
  const boost = mode === null ? null : mode === "emergency_heating";
  const displayMode = mode === null ? null
    : mode === "off" ? "off"
    : boost || hold === true ? "heat"
    : hold === false ? "auto"
    : null;
  const boostMinutesLeft = typeof holdDurationMin === "number" && Number.isFinite(holdDurationMin) &&
    holdDurationMin >= 1 && holdDurationMin <= BOOST_MINUTES_MAX ? holdDurationMin : null;
  return {displayMode, boost, boostMinutesLeft};
}

// The lowest setpoint the receiver can be set to (Zigbee2MQTT's exposes
// give 5 °C). It reports a setpoint below that, 1 °C, for off: in a
// schedule's off period, or switched off. That's the receiver's way of
// saying it, not a temperature: its readings say target off instead, with
// no setpoint, so no node downstream sees 1 °C.
export const RECEIVER_SETPOINT_MIN_C = 5;

export function neutralTarget(setpointC: number | null): HeatingTarget {
  if (setpointC === null) return {setpointC: null, targetOff: null};
  return setpointC < RECEIVER_SETPOINT_MIN_C ? {setpointC: null, targetOff: true} : {setpointC, targetOff: false};
}

// Its schedules, read actively, never written: a week known only from
// what the receiver chose to report can stay incomplete for good (after a
// context loss, or on a new install). A /get of weekly_schedule_<channel>
// brings all seven days.
// - On start, once the receiver is online: each channel it has whose week
//   is incomplete, once.
// - Daily, to catch changes made on the receiver: a day after the channel's
//   schedule was last read or asked for, plus a spread (SCHEDULE_SPREAD_MS,
//   fixed by its name and channel) so several receivers or channels don't
//   ask at once.
// - Never while it's offline, and a channel never more than once an hour
//   whatever happens (no retry storm when the receiver doesn't answer).
export const SCHEDULE_READ_EVERY_MS = 24 * 60 * 60_000;
export const SCHEDULE_READ_GAP_MS = 60 * 60_000;
export const SCHEDULE_SPREAD_MS = 60 * 60_000;

function spreadMs(config: Z2mHeatingConfig, channel: HeatingChannel): number {
  let hash = 0;
  for (const char of `${config.friendlyName}/${channel}`) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % SCHEDULE_SPREAD_MS;
}

const weekComplete = (byDay: ScheduleByDay | undefined) => !!byDay && weekSteps(byDay, () => ({setpointC: null, off: false})) !== null;

// When each channel's daily read is next due (ms), or null: not one it has.
function dailyReadAt(state: Z2mHeatingState, config: Z2mHeatingConfig, channel: HeatingChannel): number | null {
  if (!state.channels[channel]) return null;
  const read = state.scheduleReadAt?.[channel] ? Date.parse(state.scheduleReadAt[channel]!) : NaN;
  const last = Math.max(Number.isFinite(read) ? read : -Infinity, state.scheduleAskedAt?.[channel] ?? -Infinity);
  return Number.isFinite(last) ? last + SCHEDULE_READ_EVERY_MS + spreadMs(config, channel) : null;
}

export function scheduleReadsDue(state: Z2mHeatingState, config: Z2mHeatingConfig, nowMs: number): HeatingChannel[] {
  if (state.online !== true) return [];
  return CHANNELS.filter((channel) => {
    // Only a channel the receiver has (it has reported it).
    if (!state.channels[channel]) return false;
    const asked = state.scheduleAskedAt?.[channel];
    if (asked !== undefined && nowMs - asked < SCHEDULE_READ_GAP_MS) return false;
    if (!weekComplete(state.schedules[channel]) && !state.scheduleAskedSinceStart?.includes(channel)) return true;
    const daily = dailyReadAt(state, config, channel);
    return daily !== null && nowMs >= daily;
  });
}

// When its timer should next wake for a schedule read (ms), or null.
export function scheduleReadWakeAt(state: Z2mHeatingState, config: Z2mHeatingConfig): number | null {
  if (state.online !== true) return null;
  const times = CHANNELS.map((channel) => dailyReadAt(state, config, channel)).filter((time): time is number => time !== null);
  return times.length ? Math.min(...times) : null;
}

// The receiver's whole week, in neutral terms (lib/heating-requests.ts
// HeatingWeek): a step below the minimum is off with no setpoint, never its
// 1 °C. Hot water's steps are on or off: its receiver's setpoint is fixed,
// so an on step has no setpoint. null until the week has been read.
export function weekOf(channel: HeatingChannel, byDay: ScheduleByDay, readAt: string | null): HeatingWeek | null {
  if (!readAt) return null;
  const days = weekSteps(byDay, (setpointC) => {
    const target = neutralTarget(setpointC);
    return {setpointC: channel === "water" ? null : target.setpointC, off: target.targetOff === true};
  });
  return days ? {source: "receiver", days, readAt} : null;
}

// A schedule as said: a step below the minimum is off, with no setpoint.
export function neutralSchedule(now: ScheduleNow): ScheduleNow {
  const current = neutralTarget(now.currentSetpointC);
  const next = neutralTarget(now.nextSetpointC);
  return {currentSetpointC: current.setpointC, nextSetpointC: next.setpointC, nextChangeAt: now.nextChangeAt, currentOff: current.targetOff, nextOff: next.targetOff};
}

export interface Z2mHeatingState extends RequestState {
  channels: Record<HeatingChannel, ChannelReading | null>;
  online: boolean | null;
  // Read since this connect.
  readSent: boolean;
  // Since start: when it last reported, and the gaps between its reports.
  lastReportAt: number | null;
  intervals: number[];
  longestMs: number;
  reports: number;
  // A channel's first reading since start is passed on even if unchanged.
  sentSinceStart: HeatingChannel[];
  // Results from its start (requests dropped while it was stopped), sent on
  // its first tick: as it starts, the flow's other nodes may not exist yet.
  startResults?: HeatingResult[];
  // Each channel's weekly schedule as last reported, and what was last said of it.
  schedules: Partial<Record<HeatingChannel, ScheduleByDay>>;
  // When each channel's schedule was last read (ISO).
  scheduleReadAt?: Partial<Record<HeatingChannel, string>>;
  // When it last asked the receiver for each channel's schedule (ms), and
  // which it asked for since this start (a week incomplete as it starts).
  scheduleAskedAt?: Partial<Record<HeatingChannel, number>>;
  scheduleAskedSinceStart?: HeatingChannel[];
  scheduleSent: Partial<Record<HeatingChannel, ScheduleNow & {week?: HeatingWeek | null}>>;
}

// lastSeenAt: when Zigbee2MQTT last heard the device (its last_seen), or
// null when it doesn't say. thenMode and thenSetpointC: while it boosts,
// what End boost goes back to (lib/z2m-heating-requests.ts thenOf).
export type HeatingReading =
  | ({kind: "observed"; channel: HeatingChannel; observedAt: string; lastSeenAt: string | null} & ChannelReading & HeatingTarget & DisplayedMode & HeatingThen)
  // A report that changed nothing: it still says the receiver is reporting.
  | {kind: "reported"; channel: HeatingChannel; observedAt: string; lastSeenAt: string | null}
  | {kind: "availability"; channel: HeatingChannel; online: boolean; observedAt: string}
  // What its schedule says now (lib/weekly-schedule.ts): sent when it changes.
  | ({kind: "schedule"; channel: HeatingChannel; observedAt: string; week: HeatingWeek | null} & ScheduleNow);

// tick: its own timer, when what a schedule says changes (lib/weekly-schedule.ts)
// or a request is due a read-back. request: msg.heating {kind: "request"} on its input.
export type Z2mHeatingEvent = {kind: "start"} | {kind: "connect"} | {kind: "tick"} | {kind: "message"; topic?: unknown; payload?: unknown; retain?: unknown}
  | {kind: "request"; request: Record<string, unknown>};

// The gaps kept for the typical one: enough for a week of five-minute reports.
const INTERVALS_KEPT = 2016;

export function normaliseZ2mHeatingConfig(config: {baseTopic?: unknown; friendlyName?: unknown}): Z2mHeatingConfig {
  const baseTopic = String(config.baseTopic ?? "").trim().replace(/^\/+|\/+$/g, "") || "zigbee2mqtt";
  // The user's own device's: no default.
  const friendlyName = String(config.friendlyName ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!friendlyName) throw new Error("the receiver's friendly name is required");
  if (/[+#]/.test(baseTopic) || /[+#]/.test(friendlyName)) throw new Error("the base topic and friendly name can't contain + or #");
  return {baseTopic, friendlyName};
}

export function z2mHeatingTopics(config: Z2mHeatingConfig) {
  const device = `${config.baseTopic}/${config.friendlyName}`;
  return {device, get: `${device}/get`, set: `${device}/set`, availability: `${device}/availability`, devices: `${config.baseTopic}/bridge/devices`};
}

// The receiver's readable channel properties, from its exposes.
export function readableProperties(exposes: unknown): string[] {
  const found = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!isObject(node)) return;
    const property = typeof node.property === "string" ? node.property : null;
    // 4: can be read with a get.
    if (property && typeof node.access === "number" && (node.access & 4) &&
      FIELDS.some((field) => CHANNELS.some((channel) => property === `${field}_${channel}`))) found.add(property);
    if (node.features) visit(node.features);
  };
  visit(exposes);
  return [...found].sort();
}

function restore(saved: Partial<Z2mHeatingState> | undefined): Z2mHeatingState {
  const channel = (value: unknown): ChannelReading | null => isObject(value) ? {
    temperatureC: typeof value.temperatureC === "number" ? value.temperatureC : null,
    setpointC: typeof value.setpointC === "number" ? value.setpointC : null,
    mode: typeof value.mode === "string" ? value.mode : null,
    running: typeof value.running === "boolean" ? value.running : null,
    hold: typeof value.hold === "boolean" ? value.hold : null,
    holdDurationMin: typeof value.holdDurationMin === "number" ? value.holdDurationMin : null
  } : null;
  return {
    channels: {heat: channel(saved?.channels?.heat), water: channel(saved?.channels?.water)},
    online: typeof saved?.online === "boolean" ? saved.online : null,
    readSent: saved?.readSent === true,
    lastReportAt: typeof saved?.lastReportAt === "number" ? saved.lastReportAt : null,
    intervals: Array.isArray(saved?.intervals) ? saved!.intervals.filter((gap) => typeof gap === "number") : [],
    longestMs: typeof saved?.longestMs === "number" ? saved.longestMs : 0,
    reports: typeof saved?.reports === "number" ? saved.reports : 0,
    sentSinceStart: Array.isArray(saved?.sentSinceStart) ? saved!.sentSinceStart.filter((c): c is HeatingChannel => CHANNELS.includes(c)) : [],
    schedules: Object.fromEntries(CHANNELS.filter((channel) => isObject(saved?.schedules?.[channel])).map((channel) => [channel, restoreSchedule(saved!.schedules![channel])])),
    scheduleSent: isObject(saved?.scheduleSent) ? {...saved!.scheduleSent} : {},
    scheduleReadAt: Object.fromEntries(CHANNELS.filter((channel) => typeof saved?.scheduleReadAt?.[channel] === "string")
      .map((channel) => [channel, saved!.scheduleReadAt![channel]])),
    scheduleAskedAt: Object.fromEntries(CHANNELS.filter((channel) => typeof saved?.scheduleAskedAt?.[channel] === "number")
      .map((channel) => [channel, saved!.scheduleAskedAt![channel]])),
    scheduleAskedSinceStart: Array.isArray(saved?.scheduleAskedSinceStart) ? saved!.scheduleAskedSinceStart.filter((channel) => CHANNELS.includes(channel)) : [],
    // Requests in hand survive a restart, and carry on.
    ...restoreRequestState(saved),
    startResults: Array.isArray(saved?.startResults) ? saved!.startResults.filter((result) => result && typeof result === "object") : []
  };
}

const sameReading = (a: ChannelReading | null, b: ChannelReading) =>
  a !== null && a.temperatureC === b.temperatureC && a.setpointC === b.setpointC && a.mode === b.mode && a.running === b.running &&
  a.hold === b.hold && a.holdDurationMin === b.holdDurationMin;

export function transitionZ2mHeating(saved: Partial<Z2mHeatingState> | undefined, event: Z2mHeatingEvent, config: Z2mHeatingConfig, now: Date) {
  const state = restore(saved);
  const topics = z2mHeatingTopics(config);
  const publications: MqttPublication[] = [];
  const readings: HeatingReading[] = [];
  const results: HeatingResult[] = [];
  // A request refused as sent: for the node to say.
  let refused: string | null = null;
  const traces: TraceEntry[] = [];
  const trace = (kind: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event: kind, outcome, reason, details});
  const observedAt = now.toISOString();

  if (event.kind === "start") {
    // Intervals are measured from this start; each channel's first reading is passed on.
    Object.assign(state, {readSent: false, lastReportAt: null, intervals: [], longestMs: 0, reports: 0, sentSinceStart: [], scheduleSent: {}, scheduleAskedSinceStart: []});
    // A request whose deadline passed while it was stopped isn't sent again late.
    const dropped = dropOverdue(state, now.getTime(), now.toISOString());
    for (const result of dropped) trace("request", "failed", "node-red-was-down", {channel: result.channel, id: result.id});
    state.startResults = dropped;
    trace("start", "reset");
    return {state, publications, readings, results, refused, traces};
  }
  if (event.kind === "connect") {
    // Its state isn't retained: read it once per connect, as the device list says how.
    state.readSent = false;
    return {state, publications, readings, results, refused, traces};
  }
  // What each channel's schedule says now, sent when it changed.
  const sayScheduled = () => {
    for (const channel of CHANNELS) {
      const byDay = state.schedules[channel];
      if (!byDay) continue;
      const now = neutralSchedule(scheduledNow(byDay, at0));
      const week = weekOf(channel, byDay, state.scheduleReadAt?.[channel] ?? null);
      if (JSON.stringify({...now, week}) === JSON.stringify(state.scheduleSent[channel] ?? null)) continue;
      state.scheduleSent = {...state.scheduleSent, [channel]: {...now, week}};
      readings.push({kind: "schedule", channel, ...now, week, observedAt});
      trace("schedule", "said", null, {channel, ...now});
    }
  };
  const at0 = now.getTime();
  const take = (step: {publications: MqttPublication[]; results: HeatingResult[]; traces: TraceEntry[]}) => {
    publications.push(...step.publications);
    results.push(...step.results);
    traces.push(...step.traces);
  };
  // Its schedules read, never written (scheduleReadsDue).
  const askSchedules = () => {
    const due = scheduleReadsDue(state, config, at0);
    for (const channel of due) {
      publications.push({topic: topics.get, payload: JSON.stringify({[`weekly_schedule_${channel}`]: ""})});
      state.scheduleAskedAt = {...state.scheduleAskedAt, [channel]: at0};
      if (!state.scheduleAskedSinceStart?.includes(channel)) state.scheduleAskedSinceStart = [...(state.scheduleAskedSinceStart ?? []), channel];
      trace("schedule", "read", null, {channel});
    }
  };
  if (event.kind === "tick") {
    // Its start's results, now the flow's nodes exist.
    if (state.startResults?.length) results.push(...state.startResults);
    state.startResults = [];
    sayScheduled();
    askSchedules();
    take(tickRequests(state, state.channels, topics, at0, observedAt));
    return {state, publications, readings, results, refused, traces};
  }
  if (event.kind === "request") {
    const parsed = parseRequest(event.request);
    // An origin that isn't one: taken as a flow's, and traced, never refused.
    const unknownOrigin = requestOrigin(event.request.origin).unknown;
    if (unknownOrigin !== null) trace("request", "origin", "unknown-origin", {origin: unknownOrigin});
    if ("refused" in parsed) {
      refused = parsed.refused;
      if (parsed.channel) {
        results.push({kind: "result", channel: parsed.channel, id: typeof event.request.id === "string" ? event.request.id : null,
          generation: typeof event.request.generation === "number" ? event.request.generation : null, request: "request", outcome: "refused",
          reason: parsed.refused, origin: requestOrigin(event.request.origin).origin,
          requestReason: typeof event.request.reason === "string" && event.request.reason.trim() ? event.request.reason.trim() : null, ask: null, attempt: null, observed: null, observedAt});
      }
      trace("request", "refused", parsed.refused);
    } else {
      take(takeRequest(state, parsed.request, state.channels[parsed.request.channel], topics, at0, observedAt));
      const own = results.find((result) => result.outcome === "refused" && result.id === parsed.request.id);
      if (own) refused = own.reason;
    }
    return {state, publications, readings, results, refused, traces};
  }

  const topic = typeof event.topic === "string" ? event.topic : null;
  if (topic === topics.devices) {
    const list = parsedPayload(event.payload);
    const entry = Array.isArray(list) ? list.find((device) => isObject(device) && device.friendly_name === config.friendlyName) : undefined;
    if (!isObject(entry)) {
      trace("devices", "ignored", "not-listed");
    } else if (!state.readSent) {
      const properties = readableProperties(isObject(entry.definition) ? entry.definition.exposes : undefined);
      if (properties.length) {
        // A get: it asks the receiver to report; it changes nothing.
        publications.push({topic: topics.get, payload: JSON.stringify(Object.fromEntries(properties.map((property) => [property, ""])))});
        state.readSent = true;
        trace("read", "sent", null, {properties});
      } else {
        trace("read", "ignored", "nothing-readable");
      }
    }
  } else if (topic === topics.device) {
    const report = parsedPayload(event.payload);
    if (!isObject(report)) throw new Error(`${topics.device} must carry the receiver's state object`);
    if (event.retain === true) {
      // An old report (with retain set for the receiver): the read on connect brings a fresh one.
      trace("report", "ignored", "retained");
    } else {
      state.online = true;
      // How often it reports: the gap since its last report.
      const at = now.getTime();
      if (state.lastReportAt !== null) {
        const gap = at - state.lastReportAt;
        state.intervals = [...state.intervals, gap].slice(-INTERVALS_KEPT);
        state.longestMs = Math.max(state.longestMs, gap);
      }
      state.lastReportAt = at;
      state.reports += 1;
      const lastSeenAt = lastSeen(report.last_seen);
      for (const channel of CHANNELS) {
        const value = (field: string) => report[`${field}_${channel}`];
        if (!FIELDS.some((field) => value(field) !== undefined) && value("weekly_schedule") === undefined) continue;
        const before = state.channels[channel];
        const number = (field: string, kept: number | null) => typeof value(field) === "number" && Number.isFinite(value(field)) ? value(field) as number : kept;
        const running = value("running_state");
        // Not in this report: as it was. Reported null, or not understood: null.
        const reported = <T>(field: string, kept: T | null, take: (raw: unknown) => T | null): T | null =>
          value(field) === undefined ? kept : take(value(field));
        const reading: ChannelReading = {
          temperatureC: number("local_temperature", before?.temperatureC ?? null),
          setpointC: number("occupied_heating_setpoint", before?.setpointC ?? null),
          mode: typeof value("system_mode") === "string" ? value("system_mode") as string : before?.mode ?? null,
          // "idle" is off; anything else ("heat") is running.
          running: typeof running === "string" ? running !== "idle" : before?.running ?? null,
          hold: reported("temperature_setpoint_hold", before?.hold ?? null, (raw) => typeof raw === "boolean" ? raw : null),
          holdDurationMin: reported("temperature_setpoint_hold_duration", before?.holdDurationMin ?? null,
            (raw) => typeof raw === "number" && Number.isFinite(raw) ? raw : null)
        };
        // Its weekly schedule: the days this message is for, kept until another comes.
        const schedule = parseWeeklySchedule(value("weekly_schedule"));
        if (schedule) {
          state.schedules[channel] = mergeSchedule(restoreSchedule(state.schedules[channel]), schedule.days, schedule.transitions);
          state.scheduleReadAt = {...state.scheduleReadAt, [channel]: observedAt};
        }
        state.channels[channel] = reading;
        // Heard now: a read-back's answer, and its mode before any boost.
        heardChannel(state, channel, reading, at);
        const fresh = !state.sentSinceStart.includes(channel);
        if (fresh || !sameReading(before, reading)) {
          // Its target as the contract has it: off, not 1 °C. What follows a
          // boost can't change while it boosts (its mode before is kept only
          // while not boosting), so it's sent with the reading that starts one.
          const shown = displayedMode(reading);
          readings.push({kind: "observed", channel, ...reading, ...neutralTarget(reading.setpointC), ...shown, ...thenOf(state, channel, shown.boost),
            observedAt, lastSeenAt});
          if (fresh) state.sentSinceStart = [...state.sentSinceStart, channel];
          trace("reading", fresh ? "first" : "changed", null, {channel, ...reading});
        } else {
          // Nothing new, but it reported: a consumer can tell it from silence.
          readings.push({kind: "reported", channel, observedAt, lastSeenAt});
        }
      }
      sayScheduled();
      askSchedules();
    }
  } else if (topic === topics.availability) {
    // {"state": "online"}, or the plain "online" of older setups.
    const received = parsedPayload(event.payload);
    const value = isObject(received) ? received.state : received;
    if (value !== "online" && value !== "offline") throw new Error(`${topics.availability} must say online or offline`);
    state.online = value === "online";
    for (const channel of CHANNELS) readings.push({kind: "availability", channel, online: state.online, observedAt});
    trace("availability", value);
  } else {
    trace("message", "ignored", "other-topic", {topic});
  }
  return {state, publications, readings, results, refused, traces};
}

// Zigbee2MQTT's last_seen as ISO, from an ISO date (with or without its
// offset) or epoch ms; null when absent or not a time.
function lastSeen(value: unknown): string | null {
  const ms = typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

// "45s", "12m", "2h 5m".
export function duration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 90) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

// How often it has reported since start: the median gap, the longest.
export function reportingSummary(state: Z2mHeatingState): {typicalMs: number | null; longestMs: number | null} {
  if (!state.intervals.length) return {typicalMs: null, longestMs: null};
  const sorted = [...state.intervals].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const typicalMs = sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return {typicalMs, longestMs: state.longestMs};
}

// Its status: the heating's reading, then how often it reports.
export function heatingStatus(state: Z2mHeatingState, clock: (at: number) => string): {fill: "green" | "grey" | "yellow"; text: string} {
  if (state.online === false) return {fill: "grey", text: "offline"};
  if (state.lastReportAt === null) return {fill: "grey", text: "waiting for a report"};
  const heat = state.channels.heat;
  const parts: string[] = [];
  if (heat) {
    const temperature = heat.temperatureC !== null ? `${heat.temperatureC}°C` : "";
    const setpoint = heat.setpointC !== null ? `→ ${heat.setpointC}°C` : "";
    parts.push(["heat", heat.running ? "on" : heat.running === false ? "off" : "", temperature, setpoint].filter(Boolean).join(" "));
  }
  const water = state.channels.water;
  if (water && water.running !== null) parts.push(`water ${water.running ? "on" : "off"}`);
  const {typicalMs, longestMs} = reportingSummary(state);
  parts.push(`last ${clock(state.lastReportAt)}`);
  if (typicalMs !== null) parts.push(`typical ${duration(typicalMs)}, longest ${duration(longestMs!)}`);
  return {fill: heat?.running ? "yellow" : "green", text: parts.join(" · ")};
}
