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
import {convertUnit, parseReading} from "./readings";
import {homeTopic} from "./topic-names";
import type {HeatingChannel} from "./z2m-heating";

// The hold, boost and displayed mode both nodes pass on (lib/z2m-heating.ts
// displayedMode), and what their status says of them: "(auto)", the
// displayed mode, or the receiver's own when that's unknown, then a boost
// with its minutes: "(heat) · boost 30m".
export const MODE_FIELDS = ["hold", "holdDurationMin", "displayMode", "boost", "boostMinutesLeft"] as const;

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
    // compat: saved-state
    // Saved before 7.7, without available: it was a value, so available.
    cylinder: cylinder && (typeof cylinder.temperatureC === "number" || cylinder.temperatureC === null) && typeof cylinder.observedAt === "string"
      ? {temperatureC: cylinder.temperatureC, observedAt: cylinder.observedAt, available: cylinder.available !== false} : null
  };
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
export type ShownReport = ChannelReport & {problem: boolean | null};

export function shownReport(report: ChannelReport, nowMs: number, staleMs: number): ShownReport {
  return {...report, problem: reportingProblem(report, nowMs, staleMs)};
}

// One msg.heating from the device node, for this channel: the report
// updated, and what to pass on (null: nothing).
export function transitionChannelReport(saved: Partial<ChannelReport> | undefined, input: HeatingInput, channel: HeatingChannel, fields: readonly string[]) {
  const report = restoreReport(saved);
  const traces: TraceEntry[] = [];
  const kind = input.kind;
  if (kind !== "observed" && kind !== "reported" && kind !== "availability") {
    throw new Error("msg.heating must be a zigbee2mqtt heating node's reading: observed, reported or availability");
  }
  if (input.channel !== channel) {
    // The other channel's: wired to the wrong output.
    return {report, out: null, wrongChannel: typeof input.channel === "string" ? input.channel : null, traces: [{event: "reading", outcome: "ignored", reason: "other-channel", details: {channel: input.channel}}]};
  }
  const observedAt = typeof input.observedAt === "string" ? input.observedAt : null;
  let out: Record<string, unknown> | null = null;
  if (kind === "availability") {
    report.online = input.online === true;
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
  // A Cylinder temperature sensor too (the hot water node).
  cylinder?: boolean;
}

const topic = (config: HeatingPublishingConfig, path: string) => homeTopic(config, config.name, path);
export const heatingLastReportedTopic = (config: HeatingPublishingConfig) => topic(config, "last-reported/state");
export const heatingModeTopic = (config: HeatingPublishingConfig) => topic(config, "mode/state");
export const heatingBoostTopic = (config: HeatingPublishingConfig) => topic(config, "boost/state");
export const heatingBoostMinutesTopic = (config: HeatingPublishingConfig) => topic(config, "boost-minutes-left/state");
export const cylinderTemperatureTopic = (config: HeatingPublishingConfig) => topic(config, "cylinder-temperature/state");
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
    ...(config.cylinder ? [discoveryEntry(config, device, availability, {component: "sensor", id: `${id}_cylinder_temperature`, name: "Cylinder temperature", fields: {
      device_class: "temperature",
      state_class: "measurement",
      unit_of_measurement: "°C",
      state_topic: cylinderTemperatureTopic(config)
    }})] : [])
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
    ...modeOutputs(config, report.reading),
    ...(config.cylinder ? [retainedText(cylinderTemperatureTopic(config), cylinderFields(report).cylinderTemperatureC === null ? "None" : String(report.cylinder!.temperatureC))] : [])
  ];
}

function modeOutputs(config: HeatingPublishingConfig, reading: Record<string, unknown> | null): RetainedText[] {
  const mode = reading?.displayMode;
  const boost = reading?.boost;
  const minutes = reading?.boostMinutesLeft;
  return [
    retainedText(heatingModeTopic(config), mode === "auto" || mode === "heat" || mode === "off" ? mode : "None"),
    retainedText(heatingBoostTopic(config), boost === true ? "ON" : boost === false ? "OFF" : "None"),
    retainedText(heatingBoostMinutesTopic(config), typeof minutes === "number" ? String(minutes) : "None")
  ];
}

// Whether what Home Assistant shows changed between two reports.
export function heatingShownChanged(before: ShownReport, after: ShownReport): boolean {
  if (before.lastReportedAt !== after.lastReportedAt || before.problem !== after.problem) return true;
  if (cylinderFields(before).cylinderTemperatureC !== cylinderFields(after).cylinderTemperatureC) return true;
  return MODE_FIELDS.some((field) => (before.reading?.[field] ?? null) !== (after.reading?.[field] ?? null));
}

const heating = publishingNode<ShownReport, HeatingPublishingConfig>({
  entries: heatingDiscovery,
  availabilityTopic: heatingAvailabilityTopic,
  stateTopics: (config) => [heatingLastReportedTopic(config), heatingReportingTopic(config), heatingModeTopic(config), heatingBoostTopic(config),
    heatingBoostMinutesTopic(config), ...(config.cylinder ? [cylinderTemperatureTopic(config)] : [])],
  stateOutputs: heatingStateOutputs
});

export const heatingStartingOutputs = heating.starting;
export const heatingStoppingOutputs = heating.stopping;
export const heatingRetainedTopics = heating.retainedTopics;
