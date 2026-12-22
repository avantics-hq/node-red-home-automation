"use strict";

// The heating and hot water nodes' Home Assistant controls: a Mode select,
// a Setpoint number (heating), Boost buttons and End boost. Home Assistant
// is the panel: a control's set topic reaches the node, which turns it into
// a request (lib/z2m-heating-requests.ts) on its second output, for the
// zigbee2mqtt heating node that commands the receiver and confirms it. The
// result comes back with the receiver's readings and is shown.

import type {TraceEntry} from "./bounded-trace";
import {discoveryEntry, type PublishingDevice, type RetainedText} from "./publishing-node";
import {homeTopic} from "./topic-names";
import type {HeatingChannel} from "./z2m-heating";
import type {HeatingAsk, HeatingResult} from "./z2m-heating-requests";
import {describeRequest} from "./z2m-heating-requests";

// The Boost buttons, in minutes.
export const BOOST_BUTTONS = [30, 60] as const;
const END_BOOST_PRESS = "PRESS";

interface ControlsConfig {
  topicRoot: string;
  area: string;
  name: "heating" | "hot-water";
}

const topic = (config: ControlsConfig, path: string) => homeTopic(config, config.name, path);
export const modeSetTopic = (config: ControlsConfig) => topic(config, "mode/set");
export const setpointSetTopic = (config: ControlsConfig) => topic(config, "setpoint/set");
export const setpointStateTopic = (config: ControlsConfig) => topic(config, "setpoint/state");
export const boostSetTopic = (config: ControlsConfig) => topic(config, "boost/set");
export const endBoostSetTopic = (config: ControlsConfig) => topic(config, "end-boost/set");

// The set topics: a setpoint on the heating only (hot water is on or off).
export function controlSetTopics(config: ControlsConfig): string[] {
  return [modeSetTopic(config), ...(config.name === "heating" ? [setpointSetTopic(config)] : []), boostSetTopic(config), endBoostSetTopic(config)];
}

// Always announced with the node's other entities.
export function controlEntries(config: Parameters<typeof discoveryEntry>[0] & ControlsConfig, device: PublishingDevice, availability: string,
  modeStateTopic: string): RetainedText[] {
  const id = config.name.replace("-", "_");
  return [
    discoveryEntry(config, device, availability, {component: "select", id: `${id}_mode_control`, name: "Mode", fields: {
      icon: "mdi:thermostat",
      options: ["auto", "heat", "off"],
      state_topic: modeStateTopic,
      command_topic: modeSetTopic(config)
    }}),
    ...(config.name === "heating" ? [discoveryEntry(config, device, availability, {component: "number", id: `${id}_setpoint`, name: "Setpoint", fields: {
      device_class: "temperature",
      unit_of_measurement: "°C",
      min: 5,
      max: 32,
      step: 0.5,
      mode: "box",
      state_topic: setpointStateTopic(config),
      command_topic: setpointSetTopic(config)
    }})] : []),
    ...BOOST_BUTTONS.map((minutes) => discoveryEntry(config, device, availability, {component: "button", id: `${id}_boost_${minutes}`, name: `Boost ${minutes} min`, fields: {
      icon: "mdi:fire",
      command_topic: boostSetTopic(config),
      payload_press: String(minutes)
    }})),
    discoveryEntry(config, device, availability, {component: "button", id: `${id}_end_boost`, name: "End boost", fields: {
      icon: "mdi:fire-off",
      command_topic: endBoostSetTopic(config),
      payload_press: END_BOOST_PRESS
    }})
  ];
}

// The last request the node knows of, from its controls or anyone's, and
// what became of it: what its status shows. generation: the last it gave
// a request of its own, so its next is newer.
export interface CommandRecord {
  id: string | null;
  request: string;
  outcome: HeatingResult["outcome"] | "requested";
  reason: string | null;
  at: string;
  generation: number;
}

export function restoreCommand(saved: unknown): CommandRecord | null {
  const value = saved && typeof saved === "object" ? saved as Partial<CommandRecord> : null;
  return value && typeof value.request === "string" && typeof value.outcome === "string" && typeof value.at === "string" && typeof value.generation === "number"
    ? {id: typeof value.id === "string" ? value.id : null, request: value.request, outcome: value.outcome, reason: typeof value.reason === "string" ? value.reason : null,
      at: value.at, generation: value.generation}
    : null;
}

// A control's set message as a request, or why it can't be one.
export function controlAsk(config: ControlsConfig, setTopic: string, payload: unknown): {ask: HeatingAsk} | {refused: string} | null {
  const text = typeof payload === "string" ? payload.trim() : typeof payload === "number" ? String(payload) : "";
  if (setTopic === modeSetTopic(config)) {
    return text === "auto" || text === "heat" || text === "off" ? {ask: {mode: text}} : {refused: `a mode is auto, heat or off, not ${JSON.stringify(text)}`};
  }
  if (config.name === "heating" && setTopic === setpointSetTopic(config)) {
    const value = Number(text);
    return text !== "" && Number.isFinite(value) ? {ask: {setpointC: value}} : {refused: `a setpoint is a number of °C, not ${JSON.stringify(text)}`};
  }
  if (setTopic === boostSetTopic(config)) {
    const minutes = Number(text);
    return text !== "" && Number.isInteger(minutes) ? {ask: {boost: {minutes}}} : {refused: `a boost is a whole number of minutes, not ${JSON.stringify(text)}`};
  }
  if (setTopic === endBoostSetTopic(config)) return {ask: {endBoost: true}};
  return null;
}

// A request of the node's own: a generation newer than any it gave
// before, and than any before a restart that lost its context (the time).
export function ownRequest(channel: HeatingChannel, nodeId: string, ask: HeatingAsk, last: CommandRecord | null, nowMs: number, at: string) {
  const generation = Math.max((last?.generation ?? 0) + 1, nowMs);
  const id = `${nodeId}-${generation}`;
  const request = {kind: "request", channel, id, generation, ...ask};
  const command: CommandRecord = {id, request: describeRequest(ask), outcome: "requested", reason: null, at, generation};
  const traces: TraceEntry[] = [{event: "control", outcome: "requested", reason: null, details: {request: command.request, id}}];
  return {request, command, traces};
}

// A result from the zigbee2mqtt heating node, for this channel: kept to show.
export function commandFromResult(result: HeatingResult, last: CommandRecord | null): CommandRecord {
  return {id: result.id, request: result.request, outcome: result.outcome, reason: result.reason, at: result.observedAt, generation: last?.generation ?? 0};
}

// What the status says of it: "boost 30 min: confirmed".
export function commandStatus(command: CommandRecord | null): string {
  if (!command) return "";
  const said = command.outcome === "requested" ? "requested" : command.outcome === "sent" ? "sending" : command.outcome === "retry" ? "sending again"
    : command.outcome === "failed" || command.outcome === "refused" ? `${command.outcome}${command.reason ? ` (${command.reason})` : ""}` : command.outcome;
  return `${command.request}: ${said}`;
}
