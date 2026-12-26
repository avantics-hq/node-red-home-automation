"use strict";

// What the heating and hot water nodes share, and only that: following one
// channel of a zigbee2mqtt heating node's readings (msg.heating), when it
// last reported and whether it's reporting, and those two as Home
// Assistant entities. Each node keeps its own fields and status.
//
// Reporting is a problem while the receiver is offline, or once it hasn't
// reported for longer than the node's stale setting; unknown until it first
// reports. What a report proves is that the receiver reported: Zigbee2MQTT
// sends its whole cached state each time, so it doesn't prove any one
// value is new.

import type {TraceEntry} from "./bounded-trace";
import {
  discoveryEntry,
  publishesState,
  publishingNode,
  retainedText,
  type OptInPublishingConfig,
  type RetainedText
} from "./publishing-node";
import {WARMUP_RULES, coolingRate, cylinderToday, endCooling, figuresRecheckAt, hoursSince, hygieneFromReading, learnCooling, observeCylinderDay, restoreCooling, restoreCylinderDay, warmupRate, type CoolLearning, type CylinderDay} from "./heating-figures";
import {scheduleStepsAt, type ScheduleNow, type ScheduleSteps} from "./weekly-schedule";
import {restoreRoom, roomNow, roomRecheckAt, takeRoom, type RoomInput, type RoomReading} from "./room-temperature";
import {temperatureFrozen, frozenRecheckAt, observeRunning, restoreTemperatureWatch, restoreRuntime, runtimeFigures, runtimeRecheckAt, runtimeUnknown, watchTemperature, type TemperatureWatch, type Runtime, type RuntimeFigures} from "./heating-figures";
import {endLearning, learnFromReading, readyEstimate, readyRecheckAt, restoreLearning, type ReadyEstimate, type ReadyLearning} from "./hot-water-ready";
import {convertUnit, parseReading} from "./readings";
import {homeTopic} from "./topic-names";
import type {HeatingChannel} from "./heating-requests";
import {controlEntries, lastRequest, lastRequestJson, restoreCommand, targetStateTopic, type CommandRecord} from "./heating-controls";
import {currentTarget, overrideNow, type Override, type OverrideNow, type OverrideStep, type TargetNow} from "./heating-target";
import {halfDegrees, restoreWeek, type HeatingWeek} from "./heating-requests";
import {restorePolicy, type FrostState, type HygieneState, type PolicyShown, type PolicyState} from "./heating-policies";

// The hold, boost and displayed mode both nodes pass on (lib/z2m-heating.ts
// displayedMode), with what follows a boost (thenMode, thenSetpointC), and
// what their status says of them: "(auto)", the displayed mode, or the
// receiver's own when that's unknown, then a boost with its minutes:
// "(heat) · boost 30m".
export const MODE_FIELDS = ["hold", "holdDurationMin", "displayMode", "boost", "boostMinutesLeft", "thenMode", "thenSetpointC"] as const;

export function modeStatus(reading: Record<string, unknown>): string {
  const shown = typeof reading.displayMode === "string" ? reading.displayMode : typeof reading.mode === "string" ? reading.mode : null;
  const boost = reading.boost === true ? (typeof reading.boostMinutesLeft === "number" ? `boost ${reading.boostMinutesLeft}m` : "boost") : "";
  return [shown === null ? "" : `(${shown})`, boost].filter(Boolean).join(" · ");
}

export interface ChannelReport {
  // The fields the node keeps, as the device node last said them.
  reading: Record<string, unknown> | null;
  online: boolean | null;
  // When the receiver last reported this channel (ISO), from any reading.
  lastReportedAt: string | null;
  // The hot water cylinder's own temperature, from a probe on the node's
  // input: never the receiver's. Its time says how old it is.
  cylinder?: CylinderReading | null;
  // What the hot water node has learned of how fast the cylinder heats
  // (lib/hot-water-ready.ts); only ever from cylinder readings.
  ready?: ReadyLearning;
  // Whether the room temperature still moves (the heating node), and how
  // long and how often the channel ran (lib/heating-figures.ts).
  temperatureWatch?: TemperatureWatch;
  runtime?: Runtime;
  // The heating node: its learned warm-up, and what the receiver's schedule
  // says, as its device node last sent it (a neutral schedule reading).
  warmup?: ReadyLearning;
  // An independent room temperature from any device node (lib/room-temperature.ts),
  // and the warm-up learned from it, kept apart from the receiver's.
  room?: RoomReading | null;
  warmupRoom?: ReadyLearning;
  scheduled?: ScheduleNow | null;
  // The channel's whole week as its device node last said it, or null.
  week?: HeatingWeek | null;
  // The hot water node: the last hygiene heat, its cool-down, and today's range.
  hygieneLastAt?: string | null;
  cooling?: CoolLearning;
  cylinderDay?: CylinderDay | null;
  // The last request it knows of, and what became of it (lib/heating-controls.ts).
  command?: CommandRecord | null;
  // The last control refused before it became a request (refusedControl).
  refused?: CommandRecord | null;
  // The heating node's own last hold or boost, with its end (lib/heating-target.ts).
  override?: Override | null;
  // The hygiene (hot water) and frost (heating) policies: what each keeps,
  // and what it last said (lib/heating-policies.ts).
  hygienePolicy?: {state: PolicyState; shown: PolicyShown<HygieneState>};
  frostPolicy?: {state: PolicyState; shown: PolicyShown<FrostState>};
}

// The probe's last value and when. Once it can't be read (available false)
// the value is dropped: one from before isn't current when it comes back, so
// none is shown until its next reading.
export interface CylinderReading {
  temperatureC: number | null;
  observedAt: string;
  available: boolean;
}

export type CylinderInput =
  | {kind: "value"; temperatureC: number; observedAt: string | null}
  | {kind: "availability"; available: boolean; observedAt: string | null}
  | {kind: "refused"; reason: "not-a-number" | "wrong-unit" | "wrong-source"; detail: string};

// A cylinder temperature on the input, as the readings contract
// (lib/readings.ts) has it: {source: "temperature", payload, unit:
// "celsius" or "fahrenheit", observedAt}, or its availability; or a plain
// number of °C in msg.payload. Fahrenheit is converted, so the cylinder is
// always kept in °C; a unit of another quantity is refused.
// null: not one (msg.heating, or nothing like it).
export function cylinderInput(msg: {heating?: unknown; source?: unknown; payload?: unknown; unit?: unknown; observedAt?: unknown; available?: unknown}): CylinderInput | null {
  if (msg.heating !== undefined) return null;
  if (msg.source === undefined) {
    if (typeof msg.payload !== "number") return null;
    return Number.isFinite(msg.payload) ? {kind: "value", temperatureC: msg.payload, observedAt: null} : {kind: "refused", reason: "not-a-number", detail: String(msg.payload)};
  }
  const parsed = parseReading(msg, "temperature")!;
  if (parsed.kind === "value") return {kind: "value", temperatureC: convertUnit(parsed.value, parsed.unit, "celsius"), observedAt: parsed.observedAt};
  return parsed;
}

// A cylinder reading or availability taken (at its own time, else now): the
// report with it, and the water channel's reading to pass on, the
// receiver's fields as it last said them.
export function transitionCylinder(saved: Partial<ChannelReport> | undefined, input: Exclude<CylinderInput, {kind: "refused"}>, now: string, channel: HeatingChannel, fields: readonly string[]) {
  const report = restoreReport(saved);
  const observedAt = input.observedAt ?? now;
  report.cylinder = input.kind === "value"
    ? {temperatureC: input.temperatureC, observedAt, available: true}
    : input.available
      ? {temperatureC: report.cylinder?.available ? report.cylinder.temperatureC : null, observedAt: report.cylinder?.available ? report.cylinder.observedAt : observedAt, available: true}
      : {temperatureC: null, observedAt, available: false};
  // Learned from while hot water runs; a probe that can't be read ends the run.
  const learning = restoreLearning(report.ready);
  report.ready = input.kind === "value"
    ? learnFromReading(learning, input.temperatureC, observedAt, report.reading?.running === true ? true : report.reading?.running === false ? false : null)
    : input.available ? learning : endLearning(learning);
  const reading = Object.fromEntries(fields.map((field) => [field, report.reading?.[field] ?? null]));
  return {
    report,
    out: {kind: "observed", channel, ...reading, ...cylinderFields(report), observedAt} as Record<string, unknown>,
    traces: [{event: "cylinder", outcome: input.kind === "value" ? "observed" : input.available ? "available" : "unavailable", reason: null,
      details: input.kind === "value" ? {temperatureC: input.temperatureC} : {}}] as TraceEntry[]
  };
}

// What a hot water reading carries of the cylinder: its temperature while
// it can be read, null before the first and while it can't.
export function cylinderFields(report: ChannelReport) {
  const cylinder = report.cylinder;
  return {
    cylinderTemperatureC: cylinder?.available ? cylinder.temperatureC : null,
    cylinderObservedAt: cylinder?.observedAt ?? null,
    cylinderAvailable: cylinder ? cylinder.available : null
  };
}

function restoreReport(saved: Partial<ChannelReport> | undefined): ChannelReport {
  const cylinder = saved?.cylinder;
  return {
    reading: saved?.reading && typeof saved.reading === "object" ? {...saved.reading} : null,
    online: typeof saved?.online === "boolean" ? saved.online : null,
    lastReportedAt: typeof saved?.lastReportedAt === "string" ? saved.lastReportedAt : null,
    // Available unless it says it isn't.
    cylinder: cylinder && (typeof cylinder.temperatureC === "number" || cylinder.temperatureC === null) && typeof cylinder.observedAt === "string"
      ? {temperatureC: cylinder.temperatureC, observedAt: cylinder.observedAt, available: cylinder.available !== false} : null,
    ...(saved?.ready !== undefined ? {ready: restoreLearning(saved.ready)} : {}),
    ...(saved?.temperatureWatch !== undefined ? {temperatureWatch: restoreTemperatureWatch(saved.temperatureWatch)} : {}),
    ...(saved?.runtime !== undefined ? {runtime: restoreRuntime(saved.runtime)} : {}),
    ...(saved?.warmup !== undefined ? {warmup: restoreLearning(saved.warmup)} : {}),
    ...(saved?.room !== undefined ? {room: restoreRoom(saved.room)} : {}),
    ...(saved?.warmupRoom !== undefined ? {warmupRoom: restoreLearning(saved.warmupRoom)} : {}),
    ...(saved?.scheduled !== undefined ? {scheduled: restoreScheduled(saved.scheduled)} : {}),
    ...(saved?.week !== undefined ? {week: restoreWeek(saved.week)} : {}),
    ...(saved?.hygieneLastAt !== undefined ? {hygieneLastAt: typeof saved.hygieneLastAt === "string" ? saved.hygieneLastAt : null} : {}),
    ...(saved?.cooling !== undefined ? {cooling: restoreCooling(saved.cooling)} : {}),
    ...(saved?.cylinderDay !== undefined ? {cylinderDay: restoreCylinderDay(saved.cylinderDay)} : {}),
    ...(saved?.command !== undefined ? {command: restoreCommand(saved.command)} : {}),
    ...(saved?.refused !== undefined ? {refused: restoreCommand(saved.refused)} : {}),
    ...(saved?.override && typeof saved.override.setpointC === "number" && typeof saved.override.until === "string" ? {override: {setpointC: saved.override.setpointC, until: saved.override.until,
      ...(typeof saved.override.from === "string" ? {from: saved.override.from} : {}), ...(saved.override.kind === "hold" || saved.override.kind === "boost" ? {kind: saved.override.kind} : {}),
      ...(typeof saved.override.id === "string" ? {id: saved.override.id} : {}), ...(saved.override.notKept === true ? {notKept: true} : {})}} : {}),
    ...(saved?.hygienePolicy ? {hygienePolicy: {state: restorePolicy(saved.hygienePolicy.state), shown: restoreShown(saved.hygienePolicy.shown)}} : {}),
    ...(saved?.frostPolicy ? {frostPolicy: {state: restorePolicy(saved.frostPolicy.state), shown: restoreShown(saved.frostPolicy.shown)}} : {})
  };
}

function restoreShown<State extends string>(saved: unknown): PolicyShown<State> {
  const value = saved && typeof saved === "object" ? saved as Partial<PolicyShown<State>> : {};
  return {state: (typeof value.state === "string" ? value.state : "off") as State, reason: typeof value.reason === "string" ? value.reason : "",
    ...(value.due !== undefined ? {due: typeof value.due === "boolean" ? value.due : null} : {})};
}

export interface HeatingInput {
  kind?: unknown;
  channel?: unknown;
  online?: unknown;
  observedAt?: unknown;
  [field: string]: unknown;
}

// Whether reporting is a problem at nowMs: true while the receiver is
// offline, or when its last report is more than staleMs old (0: never
// stale); false after a report within that; null before any report, as
// nothing yet says it's reporting (an availability of online alone, which
// a retained or replayed message can carry, doesn't).
export function reportingProblem(report: ChannelReport, nowMs: number, staleMs: number): boolean | null {
  if (report.online === false) return true;
  const due = staleAt(report, staleMs);
  if (due !== null && nowMs >= due) return true;
  return report.lastReportedAt === null ? null : false;
}

// When the last report goes stale (ms), or null: no report, or no setting.
export function staleAt(report: ChannelReport, staleMs: number): number | null {
  const last = report.lastReportedAt === null ? NaN : Date.parse(report.lastReportedAt);
  return staleMs > 0 && Number.isFinite(last) ? last + staleMs : null;
}

// What the node shows and publishes at a moment: its report with the
// problem as of then.
// scheduleSteps: the schedule's step then and the next, at real instants.
export type ShownReport = ChannelReport & {target: TargetNow; scheduleSteps: ScheduleSteps | null; problem: boolean | null; readiness: ReadyEstimate | null;
  temperatureFrozen: boolean | null; figures: RuntimeFigures; rates: ShownRates};

// The learned rates and the schedule as of a moment: null until known.
export interface ShownRates {
  warmupCPerH: number | null;
  // What the warm-up rate is learned from: the independent room sensor once
  // one has given a reading, else the receiver's own room temperature.
  warmupSource: "room" | "receiver";
  // The independent room temperature now: null when none, unavailable or stale.
  roomTemperatureC: number | null;
  scheduled: ScheduleNow | null;
  cooldownCPerH: number | null;
  hygieneHours: number | null;
  cylinderToday: CylinderDay | null;
}

// readyAtC: the hot water node's Ready at; without it, no readiness.
// frozenAfterMs: the heating node's Frozen after; without it, no frozen check.
export function shownReport(report: ChannelReport, nowMs: number, staleMs: number, readyAtC?: number, frozenAfterMs: number | null = null): ShownReport {
  const readiness = readyAtC === undefined ? null : readyEstimate({
    cylinder: report.cylinder ?? null,
    receiverOnline: report.online,
    running: typeof report.reading?.running === "boolean" ? report.reading.running : null,
    learning: restoreLearning(report.ready),
    readyAtC,
    nowMs
  });
  const problem = reportingProblem(report, nowMs, staleMs);
  return {
    ...report, problem, readiness,
    // The heat channel's target now (the heating node shows it).
    target: currentTarget(report.reading, report.scheduled ?? null, report.override ?? null, nowMs),
    scheduleSteps: scheduleStepsAt(report.week ?? null, report.scheduled ?? null, nowMs),
    temperatureFrozen: temperatureFrozen(restoreTemperatureWatch(report.temperatureWatch), nowMs, frozenAfterMs, problem),
    figures: runtimeFigures(restoreRuntime(report.runtime), nowMs, staleMs),
    rates: {
      warmupCPerH: warmupRate(restoreLearning(report.warmupRoom ?? report.warmup)),
      warmupSource: report.warmupRoom ? "room" : "receiver",
      roomTemperatureC: roomNow(report.room ?? null, nowMs, staleMs),
      scheduled: report.scheduled ?? null,
      cooldownCPerH: coolingRate(restoreCooling(report.cooling)),
      hygieneHours: hoursSince(report.hygieneLastAt ?? null, nowMs),
      cylinderToday: cylinderToday(restoreCylinderDay(report.cylinderDay), nowMs)
    }
  };
}

// When what it shows next changes with no new message: its reporting or
// its cylinder reading going stale.
export function shownRecheckAt(report: ChannelReport, staleMs: number, frozenAfterMs: number | null = null): number | null {
  const times = [staleAt(report, staleMs), readyRecheckAt(report.cylinder ?? null), frozenRecheckAt(restoreTemperatureWatch(report.temperatureWatch), frozenAfterMs),
    runtimeRecheckAt(restoreRuntime(report.runtime), Date.now()),
    figuresRecheckAt(Date.now(), report.hygieneLastAt ?? null), roomRecheckAt(report.room ?? null, staleMs)]
    .filter((time): time is number => time !== null && time > Date.now());
  return times.length ? Math.min(...times) : null;
}

// One msg.heating from the device node, for this channel: the report
// updated, and what to pass on (null: nothing).
export function transitionChannelReport(saved: Partial<ChannelReport> | undefined, input: HeatingInput, channel: HeatingChannel, fields: readonly string[]) {
  const report = restoreReport(saved);
  const traces: TraceEntry[] = [];
  const kind = input.kind;
  if (kind !== "observed" && kind !== "reported" && kind !== "availability" && kind !== "schedule") {
    throw new Error("msg.heating must be a zigbee2mqtt heating node's reading: observed, reported, availability or schedule");
  }
  if (input.channel !== channel) {
    // The other channel's: wired to the wrong output.
    return {report, out: null, wrongChannel: typeof input.channel === "string" ? input.channel : null, traces: [{event: "reading", outcome: "ignored", reason: "other-channel", details: {channel: input.channel}}]};
  }
  const observedAt = typeof input.observedAt === "string" ? input.observedAt : null;
  let out: Record<string, unknown> | null = null;
  if (kind === "schedule") {
    // What the receiver's schedule says, as its device node worked it out: kept to show, and passed on.
    report.scheduled = restoreScheduled(input);
    report.week = restoreWeek((input as {week?: unknown}).week);
    out = {kind: "schedule", channel, ...report.scheduled, week: report.week, observedAt};
    traces.push({event: "schedule", outcome: "observed", reason: null, details: {...report.scheduled}});
  } else if (kind === "availability") {
    report.online = input.online === true;
    // Offline: whether it heats can't be seen, so a run being measured ends.
    if (!report.online && report.ready) report.ready = endLearning(restoreLearning(report.ready));
    out = {kind: "availability", channel, online: report.online, observedAt};
    traces.push({event: "availability", outcome: report.online ? "online" : "offline", reason: null, details: {}});
  } else {
    // A report, changed or not: it's reporting, so online. When it was: when
    // Zigbee2MQTT last heard the receiver, if it says, else when the message
    // came; never earlier than a report already taken, so a cached state
    // sent again (a Zigbee2MQTT restart) with an old last_seen refreshes
    // nothing.
    report.online = true;
    const reportedAt = typeof input.lastSeenAt === "string" && Number.isFinite(Date.parse(input.lastSeenAt)) ? input.lastSeenAt : observedAt;
    if (reportedAt !== null && (report.lastReportedAt === null || Date.parse(reportedAt) > Date.parse(report.lastReportedAt))) {
      report.lastReportedAt = reportedAt;
    }
    if (kind === "observed") {
      report.reading = Object.fromEntries(fields.map((field) => [field, input[field] ?? null]));
      // Hot water stopped: a run being measured ends, learned from if it can be.
      if (report.reading.running !== true && report.ready) report.ready = endLearning(restoreLearning(report.ready));
      out = {kind: "observed", channel, ...report.reading, observedAt};
      traces.push({event: "reading", outcome: "observed", reason: null, details: report.reading});
    }
  }
  return {report, out, wrongChannel: null, traces};
}

// Its two Home Assistant entities: when it last reported (a timestamp
// sensor), and whether its reporting is a problem (on while offline).
// `name` names its topics, home/<area>/<name>/..., and its device.
export interface HeatingPublishingConfig extends OptInPublishingConfig {
  name: "heating" | "hot-water";
  label: string;
  // A Cylinder temperature sensor too, and Hot water ready at and Hot water
  // ready (the hot water node): always announced, blank (None) without a
  // value, so entities never come and go with a setting.
  cylinder?: boolean;
  // Room temperature frozen and Room temperature last changed too (the heating node).
  frozen?: boolean;
}

const topic = (config: HeatingPublishingConfig, path: string) => homeTopic(config, config.name, path);
export const heatingLastReportedTopic = (config: HeatingPublishingConfig) => topic(config, "last-reported/state");
export const heatingModeTopic = (config: HeatingPublishingConfig) => topic(config, "mode/state");
export const heatingBoostTopic = (config: HeatingPublishingConfig) => topic(config, "boost/state");
export const heatingBoostMinutesTopic = (config: HeatingPublishingConfig) => topic(config, "boost-minutes-left/state");
export const overrideTopic = (config: HeatingPublishingConfig) => topic(config, "override/state");
export const roomTemperatureTopic = (config: HeatingPublishingConfig) => topic(config, "room-temperature/state");
export const callingTopic = (config: HeatingPublishingConfig) => topic(config, "calling/state");
export const lastRequestTopic = (config: HeatingPublishingConfig) => topic(config, "request/state");
export const scheduleTopic = (config: HeatingPublishingConfig) => topic(config, "schedule/state");
export const overrideAttributesTopic = (config: HeatingPublishingConfig) => topic(config, "override/attributes");
export const overrideEndsTopic = (config: HeatingPublishingConfig) => topic(config, "override-ends/state");
export const cylinderTemperatureTopic = (config: HeatingPublishingConfig) => topic(config, "cylinder-temperature/state");
export const readyAtTopic = (config: HeatingPublishingConfig) => topic(config, "ready-at/state");
export const onTodayTopic = (config: HeatingPublishingConfig) => topic(config, "on-today/state");
export const onSevenDaysTopic = (config: HeatingPublishingConfig) => topic(config, "on-7-days/state");
export const cyclesTodayTopic = (config: HeatingPublishingConfig) => topic(config, "cycles-today/state");
export const temperatureFrozenTopic = (config: HeatingPublishingConfig) => topic(config, "room-temperature-frozen/state");
export const warmupRateTopic = (config: HeatingPublishingConfig) => topic(config, "warm-up-rate/state");
export const nextScheduleChangeTopic = (config: HeatingPublishingConfig) => topic(config, "next-schedule-change/state");
export const lastHygieneTopic = (config: HeatingPublishingConfig) => topic(config, "last-hygiene-heat/state");
export const hoursSinceHygieneTopic = (config: HeatingPublishingConfig) => topic(config, "hours-since-hygiene-heat/state");
export const cooldownRateTopic = (config: HeatingPublishingConfig) => topic(config, "cool-down-rate/state");
export const cylinderMinTopic = (config: HeatingPublishingConfig) => topic(config, "cylinder-min-today/state");
export const cylinderMaxTopic = (config: HeatingPublishingConfig) => topic(config, "cylinder-max-today/state");
export const roomTemperatureChangedTopic = (config: HeatingPublishingConfig) => topic(config, "room-temperature-changed/state");
export const readyTopic = (config: HeatingPublishingConfig) => topic(config, "ready/state");
export const hygieneDueTopic = (config: HeatingPublishingConfig) => topic(config, "hygiene-due/state");
export const hygienePolicyTopic = (config: HeatingPublishingConfig) => topic(config, "hygiene-policy/state");
export const frostProtectionTopic = (config: HeatingPublishingConfig) => topic(config, "frost-protection/state");
export const heatingReportingTopic = (config: HeatingPublishingConfig) => topic(config, "reporting/state");
export const heatingAvailabilityTopic = (config: HeatingPublishingConfig) => topic(config, "availability");

export function heatingDiscovery(config: HeatingPublishingConfig): RetainedText[] {
  const device = {kind: config.name.replace("-", "_"), label: config.label, model: config.label + " node"};
  const availability = heatingAvailabilityTopic(config);
  const id = config.name.replace("-", "_");
  return [
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_last_reported`, name: "Last reported", fields: {
      device_class: "timestamp",
      state_topic: heatingLastReportedTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "binary_sensor", id: `${id}_reporting`, name: `${config.label} reporting`, fields: {
      device_class: "problem",
      state_topic: heatingReportingTopic(config),
      payload_on: "ON",
      payload_off: "OFF"
    }}),
    // What the receiver's own app shows: read-only, no controls.
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_mode`, name: "Mode", fields: {
      device_class: "enum",
      options: ["auto", "heat", "off"],
      state_topic: heatingModeTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "binary_sensor", id: `${id}_boost`, name: "Boost", fields: {
      state_topic: heatingBoostTopic(config),
      payload_on: "ON",
      payload_off: "OFF"
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_boost_minutes_left`, name: "Boost minutes left", fields: {
      device_class: "duration",
      unit_of_measurement: "min",
      state_topic: heatingBoostMinutesTopic(config)
    }}),
    // What overrides the schedule now, one state for every client, with its target and end.
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_override`, name: "Override", fields: {
      device_class: "enum",
      options: config.name === "heating" ? ["schedule", "manual", "hold", "boost", "off", "unknown"] : ["schedule", "manual", "boost", "off", "unknown"],
      state_topic: overrideTopic(config),
      json_attributes_topic: overrideAttributesTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_override_ends`, name: "Override ends", fields: {
      device_class: "timestamp",
      state_topic: overrideEndsTopic(config)
    }}),
    // The channel's last request and what became of it, for a frontend to
    // wait on its own answer: the outcome, with the rest as attributes.
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_last_request`, name: "Last request", fields: {
      device_class: "enum",
      options: ["requested", "sending", "retry", "confirmed", "failed", "refused", "superseded"],
      icon: "mdi:message-reply-text",
      state_topic: lastRequestTopic(config),
      value_template: "{% if value_json is defined and value_json.outcome is defined %}{{ value_json.outcome }}{% else %}None{% endif %}",
      json_attributes_topic: lastRequestTopic(config),
      json_attributes_template: "{% if value_json is defined and value_json.outcome is defined %}{{ value_json | tojson }}{% else %}{}{% endif %}"
    }}),
    // Its 7-day schedule, read-only: the state is when it was read, the week
    // its attributes, both from the one retained JSON (None: not read yet).
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_schedule`, name: "Schedule", fields: {
      device_class: "timestamp",
      icon: "mdi:calendar-clock",
      state_topic: scheduleTopic(config),
      value_template: "{% if value_json is defined and value_json.readAt is defined %}{{ value_json.readAt }}{% else %}None{% endif %}",
      json_attributes_topic: scheduleTopic(config),
      json_attributes_template: "{% if value_json is defined and value_json.days is defined %}{{ {'source': value_json.source, 'days': value_json.days} | tojson }}{% else %}{}{% endif %}"
    }}),
    // Whether the channel calls for heat now: the receiver's running.
    discoveryEntry(config, device, availability, {component: "binary_sensor", id: `${id}_calling`, name: "Calling for heat", fields: {
      device_class: "heat",
      state_topic: callingTopic(config),
      payload_on: "ON",
      payload_off: "OFF"
    }}),
    // The room temperature the heating node goes by (roomTemperatureShown).
    ...(config.name === "heating" ? [discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_room_temperature`, name: "Room temperature", fields: {
      device_class: "temperature",
      state_class: "measurement",
      unit_of_measurement: "°C",
      suggested_display_precision: 1,
      state_topic: roomTemperatureTopic(config)
    }})] : []),
    ...(config.cylinder ? [discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_cylinder_temperature`, name: "Cylinder temperature", fields: {
      device_class: "temperature",
      state_class: "measurement",
      unit_of_measurement: "°C",
      state_topic: cylinderTemperatureTopic(config)
    }}),
    // When it estimates the cylinder will be ready, and whether it is: None
    // while Ready at is empty or nothing can be said.
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_ready_at`, name: "Hot water ready at", fields: {
      device_class: "timestamp",
      state_topic: readyAtTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "binary_sensor", id: `${id}_ready`, name: "Hot water ready", fields: {
      state_topic: readyTopic(config),
      payload_on: "ON",
      payload_off: "OFF"
    }})] : []),
    // How long and how often it ran: blank until known.
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_on_today`, name: `${config.label} on today`, fields: {
      device_class: "duration", unit_of_measurement: "min", state_topic: onTodayTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_on_7_days`, name: `${config.label} on 7 days`, fields: {
      device_class: "duration", unit_of_measurement: "h", state_topic: onSevenDaysTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_cycles_today`, name: `${config.label} cycles today`, fields: {
      state_class: "measurement", state_topic: cyclesTodayTopic(config)
    }}),
    // Whether the room temperature is frozen: blank while off or unknown.
    ...(config.frozen ? [discoveryEntry(config, device, availability, {component: "binary_sensor", id: `${id}_room_temperature_frozen`, name: "Room temperature frozen", fields: {
      device_class: "problem", state_topic: temperatureFrozenTopic(config), payload_on: "ON", payload_off: "OFF"
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_room_temperature_changed`, name: "Room temperature last changed", fields: {
      device_class: "timestamp", state_topic: roomTemperatureChangedTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_warm_up_rate`, name: "Heating warm-up rate", fields: {
      unit_of_measurement: "°C/h", state_class: "measurement", state_topic: warmupRateTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_next_schedule_change`, name: "Next schedule change", fields: {
      device_class: "timestamp", state_topic: nextScheduleChangeTopic(config)
    }})] : []),
    // The cylinder's hygiene heat, cool-down and today's range (hot water).
    ...(config.cylinder ? [discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_last_hygiene_heat`, name: "Last hygiene heat", fields: {
      device_class: "timestamp", state_topic: lastHygieneTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_hours_since_hygiene_heat`, name: "Hours since hygiene heat", fields: {
      device_class: "duration", unit_of_measurement: "h", state_topic: hoursSinceHygieneTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_cool_down_rate`, name: "Cylinder cool-down rate", fields: {
      unit_of_measurement: "°C/h", state_class: "measurement", state_topic: cooldownRateTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_cylinder_min_today`, name: "Cylinder min today", fields: {
      device_class: "temperature", unit_of_measurement: "°C", state_topic: cylinderMinTopic(config)
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_cylinder_max_today`, name: "Cylinder max today", fields: {
      device_class: "temperature", unit_of_measurement: "°C", state_topic: cylinderMaxTopic(config)
    }})] : []),
    // Its policies: what each says, always announced; "off" while its settings are empty.
    ...(config.cylinder ? [discoveryEntry(config, device, availability, {component: "binary_sensor", id: `${id}_hygiene_due`, name: "Hygiene due", fields: {
      state_topic: hygieneDueTopic(config),
      payload_on: "ON",
      payload_off: "OFF"
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_hygiene_policy`, name: "Hygiene policy", fields: {
      icon: "mdi:water-thermometer",
      state_topic: hygienePolicyTopic(config)
    }})] : []),
    ...(config.frozen ? [discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_frost_protection`, name: "Frost protection", fields: {
      icon: "mdi:snowflake-thermometer",
      state_topic: frostProtectionTopic(config)
    }})] : []),
    // Its controls: requests to the receiver, through the zigbee2mqtt heating node.
    ...controlEntries(config, device, availability, heatingModeTopic(config))
  ];
}

export function heatingStateOutputs(config: HeatingPublishingConfig, report: ShownReport): RetainedText[] {
  if (!publishesState(config)) return [];
  return [
    // Before the first report: "None", the one payload Home Assistant's MQTT
    // sensor takes as unknown; anything else not a date makes it log a warning.
    retainedText(heatingLastReportedTopic(config), report.lastReportedAt ?? "None"),
    // Unknown before the first report: "None", not a healthy OFF.
    retainedText(heatingReportingTopic(config), report.problem === true ? "ON" : report.problem === false ? "OFF" : "None"),
    // "None" for what it hasn't said: Home Assistant's unknown, for sensors and binary sensors alike.
    ...modeOutputs(config, report.reading, overrideOf(config, report)),
    ...overrideOutputs(config, overrideOf(config, report)),
    // Unknown (None) while the receiver hasn't said, or its reporting is a problem, as Override is.
    // The last request, whoever made it, or a refused control: None before any.
    retainedText(lastRequestTopic(config), ((last) => last ? JSON.stringify(lastRequestJson(last)) : "None")(lastRequest(report.command ?? null, report.refused ?? null))),
    // The week as JSON, {source, days, readAt}; None until it's been read.
    retainedText(scheduleTopic(config), report.week ? JSON.stringify({source: report.week.source, days: report.week.days, readAt: report.week.readAt}) : "None"),
    retainedText(callingTopic(config), report.problem !== false || typeof report.reading?.running !== "boolean" ? "None" : report.reading.running ? "ON" : "OFF"),
    ...(config.name === "heating" ? [retainedText(roomTemperatureTopic(config), shownNumber(roomTemperatureShown(report)))] : []),
    // The Target control: the target now, by mode (lib/heating-target.ts);
    // only a value the control could set, so never a receiver's 1 °C off.
    ...(config.name === "heating" ? [retainedText(targetStateTopic(config), halfDegrees(report.target.setpointC) ? String(report.target.setpointC) : "None")] : []),
    ...(config.cylinder ? [retainedText(cylinderTemperatureTopic(config), cylinderFields(report).cylinderTemperatureC === null ? "None" : String(report.cylinder!.temperatureC)),
      retainedText(readyAtTopic(config), report.readiness?.state === "heating" ? report.readiness.readyAt : "None"),
      retainedText(readyTopic(config), readyShown(report.readiness))] : []),
    ...figureOutputs(config, report),
    ...policyOutputs(config, report)
  ];
}

// What each policy says: its state, and (hygiene) whether it's due; off while its settings are empty.
function policyOutputs(config: HeatingPublishingConfig, report: ShownReport): RetainedText[] {
  const hygiene = report.hygienePolicy?.shown;
  const due = hygiene?.due;
  return [
    ...(config.cylinder ? [retainedText(hygieneDueTopic(config), due === true ? "ON" : due === false ? "OFF" : "None"),
      retainedText(hygienePolicyTopic(config), hygiene?.state ?? "off")] : []),
    ...(config.frozen ? [retainedText(frostProtectionTopic(config), report.frostPolicy?.shown.state ?? "off")] : [])
  ];
}

const shownNumber = (value: number | null) => value === null ? "None" : String(value);

function figureOutputs(config: HeatingPublishingConfig, report: ShownReport): RetainedText[] {
  return [
    retainedText(onTodayTopic(config), shownNumber(report.figures.onTodayMin)),
    retainedText(onSevenDaysTopic(config), shownNumber(report.figures.onSevenDaysH)),
    retainedText(cyclesTodayTopic(config), shownNumber(report.figures.cyclesToday)),
    ...(config.frozen ? [
      retainedText(temperatureFrozenTopic(config), report.temperatureFrozen === true ? "ON" : report.temperatureFrozen === false ? "OFF" : "None"),
      retainedText(roomTemperatureChangedTopic(config), report.temperatureWatch?.changedAt ?? "None"),
      retainedText(warmupRateTopic(config), shownNumber(report.rates.warmupCPerH)),
      retainedText(nextScheduleChangeTopic(config), report.rates.scheduled?.nextChangeAt ?? "None")
    ] : []),
    ...(config.cylinder ? [
      retainedText(lastHygieneTopic(config), report.hygieneLastAt ?? "None"),
      retainedText(hoursSinceHygieneTopic(config), shownNumber(report.rates.hygieneHours)),
      retainedText(cooldownRateTopic(config), shownNumber(report.rates.cooldownCPerH)),
      retainedText(cylinderMinTopic(config), shownNumber(report.rates.cylinderToday?.minC ?? null)),
      retainedText(cylinderMaxTopic(config), shownNumber(report.rates.cylinderToday?.maxC ?? null))
    ] : [])
  ];
}

// The room temperature the heating node goes by, to one decimal: the
// independent room sensor's while it gives a current reading, else the
// receiver's own while its reporting is no problem; null otherwise.
export function roomTemperatureShown(report: ShownReport): number | null {
  const receiverC = report.reading?.temperatureC;
  const value = report.rates.roomTemperatureC ?? (report.problem === false && typeof receiverC === "number" && Number.isFinite(receiverC) ? receiverC : null);
  return value === null ? null : Math.round(value * 10) / 10;
}

// The override now, from the target (lib/heating-target.ts overrideNow).
export function overrideOf(config: HeatingPublishingConfig, report: ShownReport): OverrideNow {
  return overrideNow(report.target, report.problem, config.name === "heating" ? "heat" : "water", report.reading, report.scheduleSteps);
}

// Boost is on only for a real boost: a hold the node asked for, which the
// receiver carries out as a boost, isn't one. Unknown while the override is.
function modeOutputs(config: HeatingPublishingConfig, reading: Record<string, unknown> | null, override: OverrideNow): RetainedText[] {
  const mode = reading?.displayMode;
  const minutes = reading?.boostMinutesLeft;
  const boost = override.state === "unknown" ? null : override.state === "boost";
  return [
    retainedText(heatingModeTopic(config), mode === "auto" || mode === "heat" || mode === "off" ? mode : "None"),
    retainedText(heatingBoostTopic(config), boost === true ? "ON" : boost === false ? "OFF" : "None"),
    retainedText(heatingBoostMinutesTopic(config), boost === true && typeof minutes === "number" ? String(minutes) : "None")
  ];
}

// Override, with now, then and next as its attributes, each {kind, target_c,
// off, from, until} or null; and Override ends: a hold or boost's end (None
// when unknown, or nothing is timed).
function overrideOutputs(config: HeatingPublishingConfig, override: OverrideNow): RetainedText[] {
  const attributes = (step: OverrideStep | null) => step && {kind: step.kind, target_c: step.targetC, off: step.off, from: step.from, until: step.until};
  const timed = override.state === "hold" || override.state === "boost";
  return [
    retainedText(overrideTopic(config), override.state),
    retainedText(overrideAttributesTopic(config), JSON.stringify({now: attributes(override.now), then: attributes(override.then), next: attributes(override.next)})),
    retainedText(overrideEndsTopic(config), (timed ? override.now?.until : null) ?? "None")
  ];
}

// Whether the cylinder is ready: ON at or above Ready at, OFF below it, and
// None (unknown) without a current reading to say.
function readyShown(readiness: ReadyEstimate | null): string {
  if (!readiness) return "None";
  if (readiness.state === "ready") return "ON";
  if (readiness.state === "heating") return "OFF";
  return readiness.reason === "no-reading" || readiness.reason === "stale" ? "None" : "OFF";
}

// Whether what Home Assistant shows changed between two reports.
export function heatingShownChanged(before: ShownReport, after: ShownReport): boolean {
  if (before.lastReportedAt !== after.lastReportedAt || before.problem !== after.problem) return true;
  if (cylinderFields(before).cylinderTemperatureC !== cylinderFields(after).cylinderTemperatureC) return true;
  if ((before.readiness?.readyAt ?? null) !== (after.readiness?.readyAt ?? null) || readyShown(before.readiness) !== readyShown(after.readiness)) return true;
  if (before.temperatureFrozen !== after.temperatureFrozen || (before.temperatureWatch?.changedAt ?? null) !== (after.temperatureWatch?.changedAt ?? null)) return true;
  if (before.figures.onTodayMin !== after.figures.onTodayMin || before.figures.onSevenDaysH !== after.figures.onSevenDaysH ||
    before.figures.cyclesToday !== after.figures.cyclesToday) return true;
  if (JSON.stringify([before.rates, before.hygieneLastAt ?? null]) !== JSON.stringify([after.rates, after.hygieneLastAt ?? null])) return true;
  if (JSON.stringify([before.hygienePolicy?.shown ?? null, before.frostPolicy?.shown ?? null]) !==
    JSON.stringify([after.hygienePolicy?.shown ?? null, after.frostPolicy?.shown ?? null])) return true;
  if (JSON.stringify(before.target) !== JSON.stringify(after.target)) return true;
  if (JSON.stringify([before.command ?? null, before.refused ?? null]) !== JSON.stringify([after.command ?? null, after.refused ?? null])) return true;
  if (JSON.stringify([before.week ?? null, before.scheduleSteps]) !== JSON.stringify([after.week ?? null, after.scheduleSteps])) return true;
  // Calling for heat and the receiver's room temperature too.
  return [...MODE_FIELDS, "setpointC", "running", "temperatureC"].some((field) => (before.reading?.[field] ?? null) !== (after.reading?.[field] ?? null));
}

const heating = publishingNode<ShownReport, HeatingPublishingConfig>({
  entries: heatingDiscovery,
  availabilityTopic: heatingAvailabilityTopic,
  stateTopics: (config) => [heatingLastReportedTopic(config), heatingReportingTopic(config), heatingModeTopic(config), heatingBoostTopic(config),
    heatingBoostMinutesTopic(config), overrideTopic(config), overrideAttributesTopic(config), overrideEndsTopic(config), callingTopic(config), lastRequestTopic(config), scheduleTopic(config),
    ...(config.name === "heating" ? [roomTemperatureTopic(config)] : []), ...(config.name === "heating" ? [targetStateTopic(config)] : []), ...(config.cylinder ? [cylinderTemperatureTopic(config), readyAtTopic(config), readyTopic(config)] : []),
    onTodayTopic(config), onSevenDaysTopic(config), cyclesTodayTopic(config),
    ...(config.frozen ? [temperatureFrozenTopic(config), roomTemperatureChangedTopic(config), warmupRateTopic(config), nextScheduleChangeTopic(config)] : []),
    ...(config.cylinder ? [lastHygieneTopic(config), hoursSinceHygieneTopic(config), cooldownRateTopic(config), cylinderMinTopic(config), cylinderMaxTopic(config),
      hygieneDueTopic(config), hygienePolicyTopic(config)] : []),
    ...(config.frozen ? [frostProtectionTopic(config)] : [])],
  stateOutputs: heatingStateOutputs
});

export const heatingStartingOutputs = heating.starting;
export const heatingStoppingOutputs = heating.stopping;
export const heatingRetainedTopics = heating.retainedTopics;

// The figures a receiver reading updates, kept with the report: on-time and
// cycles from its running, and (watchRoom, the heating node) whether its
// room temperature still moves. capMs: the node's Stale after.
export function figuresFromReading(report: ChannelReport, input: HeatingInput, capMs: number, watchRoom: boolean): ChannelReport {
  const at = typeof input.observedAt === "string" ? Date.parse(input.observedAt) : NaN;
  if (!Number.isFinite(at)) return report;
  let runtime = restoreRuntime(report.runtime);
  const next: ChannelReport = {...report};
  const running = typeof report.reading?.running === "boolean" ? report.reading.running : null;
  if (input.kind === "availability") {
    // Offline: unknown from here, and a run or span being measured ends. Online alone says nothing of running.
    if (input.online !== true) {
      runtime = runtimeUnknown(runtime, at, capMs);
      if (report.warmup) next.warmup = endLearning(restoreLearning(report.warmup), WARMUP_RULES);
      if (report.warmupRoom) next.warmupRoom = endLearning(restoreLearning(report.warmupRoom), WARMUP_RULES);
      if (report.cooling) next.cooling = endCooling(restoreCooling(report.cooling));
    }
  } else if (running !== null) {
    runtime = observeRunning(runtime, running, at, capMs);
    // The hot water running: the cylinder isn't cooling.
    if (running && report.cooling) next.cooling = endCooling(restoreCooling(report.cooling));
    // The heating stopped: the room sensor's warm-up run ends, learned from if it can be.
    if (!running && report.warmupRoom) next.warmupRoom = endLearning(restoreLearning(report.warmupRoom), WARMUP_RULES);
  }
  next.runtime = runtime;
  if (watchRoom && input.kind !== "availability") {
    // The room's warm-up, from its temperature while the heating runs.
    const temperatureC = typeof input.temperatureC === "number" ? input.temperatureC : report.reading?.temperatureC;
    const heardAt = typeof input.lastSeenAt === "string" && Number.isFinite(Date.parse(input.lastSeenAt)) ? input.lastSeenAt : input.observedAt as string;
    if (typeof temperatureC === "number" && Number.isFinite(temperatureC)) {
      next.warmup = learnFromReading(restoreLearning(report.warmup), temperatureC, heardAt, running, WARMUP_RULES);
    }
  }
  if (watchRoom && input.kind === "observed" && typeof input.temperatureC === "number" && Number.isFinite(input.temperatureC)) {
    const heardAt = typeof input.lastSeenAt === "string" && Number.isFinite(Date.parse(input.lastSeenAt)) ? input.lastSeenAt : input.observedAt as string;
    next.temperatureWatch = watchTemperature(restoreTemperatureWatch(report.temperatureWatch), input.temperatureC, heardAt);
  }
  return next;
}

// The cylinder figures a probe reading updates (the hot water node): its
// cool-down while the hot water is off, its last hygiene heat (hygieneC:
// Hygiene at, null when off), and today's range. A probe that can't be
// read ends a cool-down span.
export function cylinderFiguresFromReading(report: ChannelReport, input: Exclude<CylinderInput, {kind: "refused"}>, at: string, hygieneC: number | null): ChannelReport {
  const cooling = restoreCooling(report.cooling);
  if (input.kind !== "value") return input.available ? report : {...report, cooling: endCooling(cooling)};
  const running = typeof report.reading?.running === "boolean" ? report.reading.running : null;
  return {
    ...report,
    cooling: learnCooling(cooling, input.temperatureC, at, running),
    hygieneLastAt: hygieneFromReading(report.hygieneLastAt ?? null, input.temperatureC, at, hygieneC),
    cylinderDay: observeCylinderDay(restoreCylinderDay(report.cylinderDay), input.temperatureC, Date.parse(at))
  };
}

// A schedule reading's values: numbers and an ISO time, or null.
function restoreScheduled(value: unknown): ScheduleNow {
  const fields = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const number = (field: unknown) => typeof field === "number" && Number.isFinite(field) ? field : null;
  const flag = (field: unknown) => typeof field === "boolean" ? field : null;
  return {
    currentSetpointC: number(fields.currentSetpointC),
    nextSetpointC: number(fields.nextSetpointC),
    currentOff: flag(fields.currentOff),
    nextOff: flag(fields.nextOff),
    nextChangeAt: typeof fields.nextChangeAt === "string" && Number.isFinite(Date.parse(fields.nextChangeAt)) ? fields.nextChangeAt : null
  };
}

// An independent room temperature reading taken (the heating node): kept,
// unless older than the one kept; its warm-up learned while the heating
// runs; and the heat channel's reading to pass on, the receiver's fields as
// it last said them, with the room's.
export function transitionRoomReading(saved: Partial<ChannelReport> | undefined, input: Extract<RoomInput, {kind: "value" | "availability"}>, now: string,
  channel: HeatingChannel, fields: readonly string[]) {
  const report = restoreReport(saved);
  const taken = takeRoom(report.room ?? null, input, now);
  const traces: TraceEntry[] = [];
  if (!taken.taken) {
    traces.push({event: "room-temperature", outcome: "ignored", reason: "out-of-order", details: {observedAt: input.observedAt}});
    return {report, out: null, traces};
  }
  report.room = taken.room;
  const running = typeof report.reading?.running === "boolean" ? report.reading.running : null;
  const learning = restoreLearning(report.warmupRoom);
  report.warmupRoom = input.kind === "value"
    ? learnFromReading(learning, input.temperatureC, report.room!.observedAt, running, WARMUP_RULES)
    : input.available ? learning : endLearning(learning, WARMUP_RULES);
  const reading = Object.fromEntries(fields.map((field) => [field, report.reading?.[field] ?? null]));
  traces.push({event: "room-temperature", outcome: input.kind === "value" ? "observed" : input.available ? "available" : "unavailable", reason: null,
    details: input.kind === "value" ? {temperatureC: input.temperatureC} : {}});
  return {report, out: {kind: "observed", channel, ...reading, ...roomFields(report), observedAt: report.room!.observedAt} as Record<string, unknown>, traces};
}

// What a heating reading carries of the independent room temperature:
// its value while it can be read, when, and whether it can; null before any.
export function roomFields(report: ChannelReport) {
  const room = report.room ?? null;
  return {
    roomTemperatureC: room?.available ? room.temperatureC : null,
    roomObservedAt: room?.observedAt ?? null,
    roomAvailable: room ? room.available : null
  };
}
