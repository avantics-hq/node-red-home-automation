"use strict";

// The heating and hot water nodes' Home Assistant controls: a Mode select,
// a Setpoint number (heating), Boost buttons and End boost. Home Assistant
// is the panel: a control's set topic reaches the node, which turns it into
// a request (lib/z2m-heating-requests.ts) on its second output, for the
// zigbee2mqtt heating node that commands the receiver and confirms it. The
// result comes back with the receiver's readings and is shown.

import type {TraceEntry} from "./bounded-trace";
import {discoveryEntity} from "./ha-discovery";
import {discoveryEntry, type PublishingDevice, type RetainedText} from "./publishing-node";
import {homeTopic} from "./topic-names";
import {describeRequest, halfDegrees, type HeatingAsk, type HeatingChannel, type HeatingOrigin, type HeatingResult} from "./heating-requests";

// The hot water's Boost buttons, in minutes: one, 60, the shortest hot water
// boost a receiver of the kind it's used with takes (its device node refuses
// shorter). The heating has none: a button sends a fixed payload, and a
// heating boost needs its temperature too.
export const BOOST_BUTTONS = [60] as const;
// The Boost buttons announced before, cleared as the node starts: the
// heating's 30 and 60, and the hot water's 30.
const REMOVED_BOOST_BUTTONS = {heating: [30, 60], "hot-water": [30]} as const;
// The longest boost: a receiver boosts no longer.
export const BOOST_MAX_MINUTES = 360;
const END_BOOST_PRESS = "PRESS";

interface ControlsConfig {
  topicRoot: string;
  area: string;
  name: "heating" | "hot-water";
}

const topic = (config: ControlsConfig, path: string) => homeTopic(config, config.name, path);
export const modeSetTopic = (config: ControlsConfig) => topic(config, "mode/set");
export const targetSetTopic = (config: ControlsConfig) => topic(config, "target/set");
export const targetStateTopic = (config: ControlsConfig) => topic(config, "target/state");
export const boostSetTopic = (config: ControlsConfig) => topic(config, "boost/set");
export const endBoostSetTopic = (config: ControlsConfig) => topic(config, "end-boost/set");

// The set topics: a setpoint on the heating only (hot water is on or off).
export function controlSetTopics(config: ControlsConfig): string[] {
  return [modeSetTopic(config), ...(config.name === "heating" ? [targetSetTopic(config)] : []), boostSetTopic(config), endBoostSetTopic(config)];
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
    ...(config.name === "heating" ? [discoveryEntry(config, device, availability, {component: "number", id: `${id}_target`, name: "Target", fields: {
      device_class: "temperature",
      unit_of_measurement: "°C",
      min: 5,
      max: 32,
      step: 0.5,
      mode: "box",
      state_topic: targetStateTopic(config),
      command_topic: targetSetTopic(config)
    }})] : []),
    ...(config.name === "heating" ? [] : BOOST_BUTTONS).map((minutes) => discoveryEntry(config, device, availability, {component: "button", id: `${id}_boost_${minutes}`, name: `Boost ${minutes} min`, fields: {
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

// The Boost buttons it no longer announces: cleared as it starts, whatever
// it recorded publishing (a store may have been lost).
export function removedControlTopics(config: Parameters<typeof discoveryEntry>[0] & ControlsConfig): string[] {
  const id = config.name.replace("-", "_");
  return REMOVED_BOOST_BUTTONS[config.name].map((minutes) => discoveryEntity(config, "button", `${id}_boost_${minutes}`).topic);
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
// heatC: what Heat heats to (lib/heating-target.ts heatTo); a heating
// Boost says its own temperature and minutes, as JSON; the Target control is a change of target ({target}), which the
// node turns into a request by mode. Hot water has no target (its
// receiver's is fixed).
export function controlAsk(config: ControlsConfig, setTopic: string, payload: unknown, heatC: number | null = null):
  {ask: HeatingAsk} | {target: number} | {refused: string} | null {
  const text = typeof payload === "string" ? payload.trim() : typeof payload === "number" ? String(payload) : "";
  const heating = config.name === "heating" && heatC !== null;
  if (setTopic === modeSetTopic(config)) {
    if (text === "heat" && heating) return {ask: {mode: "heat", setpointC: heatC!}};
    return text === "auto" || text === "heat" || text === "off" ? {ask: {mode: text}} : {refused: `a mode is auto, heat or off, not ${JSON.stringify(text)}`};
  }
  if (config.name === "heating" && setTopic === targetSetTopic(config)) {
    const value = Number(text);
    return text !== "" && halfDegrees(value) ? {target: value} : {refused: `a target is 5 to 32 °C in half degrees, not ${JSON.stringify(text)}`};
  }
  if (setTopic === boostSetTopic(config)) {
    if (config.name === "heating") return heatingBoost(payload);
    const minutes = Number(text);
    if (text === "" || !Number.isInteger(minutes)) return {refused: `a boost is a whole number of minutes, not ${JSON.stringify(text)}`};
    return {ask: {boost: {minutes}}};
  }
  if (setTopic === endBoostSetTopic(config)) return {ask: {endBoost: true}};
  return null;
}

// A heating boost: {"minutes": 1 to 360, "setpointC": a target in half
// degrees}, both needed. Never a bare number: what it would heat to isn't said.
const HEATING_BOOST = `a heating boost is JSON {"minutes": 1 to ${BOOST_MAX_MINUTES}, "setpointC": 5 to 32 °C in half degrees}`;
function heatingBoost(payload: unknown): {ask: HeatingAsk} | {refused: string} {
  let value: unknown = payload;
  if (typeof payload === "string") {
    try {
      value = JSON.parse(payload);
    } catch {
      value = payload;
    }
  }
  const said = typeof payload === "string" ? payload.trim() : JSON.stringify(payload) ?? String(payload);
  if (!value || typeof value !== "object" || Array.isArray(value)) return {refused: `${HEATING_BOOST}, not ${JSON.stringify(said)}`};
  const {minutes, setpointC} = value as {minutes?: unknown; setpointC?: unknown};
  const missing = [minutes === undefined ? "minutes" : "", setpointC === undefined ? "setpointC" : ""].filter(Boolean);
  if (missing.length) return {refused: `${HEATING_BOOST}: ${missing.join(" and ")} missing`};
  if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > BOOST_MAX_MINUTES) {
    return {refused: `${HEATING_BOOST}: minutes ${JSON.stringify(minutes)} isn't one`};
  }
  if (typeof setpointC !== "number" || !halfDegrees(setpointC)) return {refused: `${HEATING_BOOST}: setpointC ${JSON.stringify(setpointC)} isn't one`};
  return {ask: {boost: {minutes, setpointC}}};
}

// A request of the node's own: a generation newer than any it gave
// before, and than any before a restart that lost its context (the time).
// origin and reason: who asked, and why (a control, or a policy with its reason).
export function ownRequest(channel: HeatingChannel, nodeId: string, ask: HeatingAsk, last: CommandRecord | null, nowMs: number, at: string,
  origin: HeatingOrigin = "control", reason: string | null = null) {
  const generation = Math.max((last?.generation ?? 0) + 1, nowMs);
  const id = `${nodeId}-${generation}`;
  const request = {kind: "request", channel, id, generation, origin, ...(reason ? {reason} : {}), ...ask};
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
