"use strict";

// What the heating and hot water nodes share, and only that: following one
// channel of a zigbee2mqtt heating node's readings (msg.heating), when it
// last reported and whether it's reporting, and those two as Home
// Assistant entities. Each node keeps its own fields and status.
//
// Reporting is a problem while the receiver is offline. A threshold for "it
// stopped reporting" (no report for longer than normal) plugs in at
// reportingProblem, once normal reporting has been measured.

import type {TraceEntry} from "./bounded-trace";
import {
  discoveryEntry,
  publishesState,
  publishingNode,
  retainedText,
  type OptInPublishingConfig,
  type RetainedText
} from "./publishing-node";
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
}

export interface HeatingInput {
  kind?: unknown;
  channel?: unknown;
  online?: unknown;
  observedAt?: unknown;
  [field: string]: unknown;
}

// Whether reporting is a problem now: the receiver offline. The stale
// threshold, when there is one, goes here.
export function reportingProblem(report: ChannelReport): boolean {
  return report.online === false;
}

// One msg.heating from the device node, for this channel: the report
// updated, and what to pass on (null: nothing).
export function transitionChannelReport(saved: Partial<ChannelReport> | undefined, input: HeatingInput, channel: HeatingChannel, fields: readonly string[]) {
  const report: ChannelReport = {
    reading: saved?.reading && typeof saved.reading === "object" ? {...saved.reading} : null,
    online: typeof saved?.online === "boolean" ? saved.online : null,
    lastReportedAt: typeof saved?.lastReportedAt === "string" ? saved.lastReportedAt : null
  };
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
    // A report, changed or not: it's reporting, so online.
    report.online = true;
    report.lastReportedAt = observedAt ?? report.lastReportedAt;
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
}

const topic = (config: HeatingPublishingConfig, path: string) => homeTopic(config, config.name, path);
export const heatingLastReportedTopic = (config: HeatingPublishingConfig) => topic(config, "last-reported/state");
export const heatingModeTopic = (config: HeatingPublishingConfig) => topic(config, "mode/state");
export const heatingBoostTopic = (config: HeatingPublishingConfig) => topic(config, "boost/state");
export const heatingBoostMinutesTopic = (config: HeatingPublishingConfig) => topic(config, "boost-minutes-left/state");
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
    }})
  ];
}

export function heatingStateOutputs(config: HeatingPublishingConfig, report: ChannelReport): RetainedText[] {
  if (!publishesState(config)) return [];
  return [
    // Before the first report: "None", the one payload Home Assistant's MQTT
    // sensor takes as unknown; anything else not a date makes it log a warning.
    retainedText(heatingLastReportedTopic(config), report.lastReportedAt ?? "None"),
    retainedText(heatingReportingTopic(config), reportingProblem(report) ? "ON" : "OFF"),
    // "None" for what it hasn't said: Home Assistant's unknown, for sensors and binary sensors alike.
    ...modeOutputs(config, report.reading)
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
export function heatingShownChanged(before: ChannelReport, after: ChannelReport): boolean {
  if (before.lastReportedAt !== after.lastReportedAt || reportingProblem(before) !== reportingProblem(after)) return true;
  return MODE_FIELDS.some((field) => (before.reading?.[field] ?? null) !== (after.reading?.[field] ?? null));
}

const heating = publishingNode<ChannelReport, HeatingPublishingConfig>({
  entries: heatingDiscovery,
  availabilityTopic: heatingAvailabilityTopic,
  stateTopics: (config) => [heatingLastReportedTopic(config), heatingReportingTopic(config), heatingModeTopic(config), heatingBoostTopic(config),
    heatingBoostMinutesTopic(config)],
  stateOutputs: heatingStateOutputs
});

export const heatingStartingOutputs = heating.starting;
export const heatingStoppingOutputs = heating.stopping;
export const heatingRetainedTopics = heating.retainedTopics;
