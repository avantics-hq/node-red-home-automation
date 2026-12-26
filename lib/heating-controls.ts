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
import {ASK_KINDS, askKind, describeRequest, halfDegrees, type AskKind, type HeatingAsk, type HeatingChannel, type HeatingOrigin, type HeatingResult} from "./heating-requests";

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
  // Who asked (a control, a policy, the node, a flow), and the caller's own
  // id for it (a JSON control's requestId), to find its answer by.
  origin?: HeatingOrigin | null;
  requestId?: string | null;
  // What kind of ask it was (lib/heating-requests.ts askKind); null when not
  // known: a refused control, or a record saved without it.
  ask?: AskKind | null;
}

export function restoreCommand(saved: unknown): CommandRecord | null {
  const value = saved && typeof saved === "object" ? saved as Partial<CommandRecord> : null;
  return value && typeof value.request === "string" && typeof value.outcome === "string" && typeof value.at === "string" && typeof value.generation === "number"
    ? {id: typeof value.id === "string" ? value.id : null, request: value.request, outcome: value.outcome, reason: typeof value.reason === "string" ? value.reason : null,
      at: value.at, generation: value.generation, origin: typeof value.origin === "string" ? value.origin : null,
      requestId: typeof value.requestId === "string" ? value.requestId : null,
      ask: (ASK_KINDS as readonly unknown[]).includes(value.ask) ? value.ask! : null}
    : null;
}

// A control refused before it became a request (its payload not one, or
// the channel off): what was sent, and why. Kept beside the last request
// rather than in its place, so a policy's request in hand is never lost to
// it; the newer of the two is the last request published.
export function refusedControl(config: ControlsConfig, setTopic: string, payload: unknown, reason: string, requestId: string | null, at: string): CommandRecord {
  const control = setTopic.split("/").at(-2) ?? setTopic;
  const said = typeof payload === "string" ? payload.trim() : JSON.stringify(payload) ?? String(payload);
  return {id: null, request: `${control} ${said}`, outcome: "refused", reason, at, generation: 0, origin: "control", requestId};
}

// The last request, whoever made it: the newer of the last request and a
// refused control (a refusal wins a tie: it came after).
export function lastRequest(command: CommandRecord | null, refused: CommandRecord | null): CommandRecord | null {
  if (!refused) return command;
  if (!command) return refused;
  return Date.parse(refused.at) >= Date.parse(command.at) ? refused : command;
}

// As published, for a frontend to wait on its own answer: requested,
// sending, retry, confirmed, failed, refused (or superseded by a newer one).
export function lastRequestJson(record: CommandRecord): Record<string, unknown> {
  return {id: record.id, requestId: record.requestId ?? null, request: record.request, origin: record.origin ?? null,
    outcome: record.outcome === "sent" ? "sending" : record.outcome, reason: record.reason, at: record.at};
}

// Whether a Boost carrying requestId is the boost already in hand: the same
// request arriving again (MQTT delivers at least once, a card retries), not a
// new boost from now. In hand: the channel's last request carried the same
// requestId, was a boost (its ask), and is pending (requested, sent or sent
// again) or running (confirmed, and the channel still boosts). A requestId
// names one request: the first stands, whatever minutes a repeat says. One
// that failed, was superseded or has ended is in hand no more, and so is a
// record with no ask: a repeat of it boosts again.
export function boostInHand(requestId: string | null, last: CommandRecord | null, boosting: boolean): boolean {
  if (requestId === null || !last || last.requestId !== requestId || last.ask !== "boost") return false;
  return last.outcome === "requested" || last.outcome === "sent" || last.outcome === "retry" || (last.outcome === "confirmed" && boosting);
}

// A caller's requestId: a string of at most 64 characters, or none.
export const REQUEST_ID_MAX = 64;
function requestIdOf(value: unknown): {requestId: string | null} | {refused: string} {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as {requestId?: unknown}).requestId : undefined;
  if (raw === undefined || raw === null) return {requestId: null};
  if (typeof raw !== "string" || raw.length < 1 || raw.length > REQUEST_ID_MAX) return {refused: `a requestId is a string of 1 to ${REQUEST_ID_MAX} characters`};
  return {requestId: raw};
}

// A control's set message as a request, or why it can't be one.
// heatC: what Heat heats to (lib/heating-target.ts heatTo); a heating
// Boost says its own temperature and minutes, as JSON; the Target control is a change of target ({target}), which the
// node turns into a request by mode. Hot water has no target (its
// receiver's is fixed).
export function controlAsk(config: ControlsConfig, setTopic: string, payload: unknown, heatC: number | null = null):
  {ask: HeatingAsk; requestId?: string | null} | {target: number; requestId?: string | null} | {refused: string; requestId?: string | null} | null {
  const heating = config.name === "heating" && heatC !== null;
  if (setTopic === modeSetTopic(config)) {
    const given = controlPayload(payload, "mode");
    if ("refused" in given) return given;
    const {text, requestId} = given;
    if (text === "heat" && heating) return {ask: {mode: "heat", setpointC: heatC!}, requestId};
    return text === "auto" || text === "heat" || text === "off" ? {ask: {mode: text}, requestId}
      : {refused: `a mode is auto, heat or off, not ${JSON.stringify(text)}`, requestId};
  }
  if (config.name === "heating" && setTopic === targetSetTopic(config)) {
    const given = controlPayload(payload, "target");
    if ("refused" in given) return given;
    const {text, requestId} = given;
    const value = Number(text);
    return text !== "" && halfDegrees(value) ? {target: value, requestId} : {refused: `a target is 5 to 32 °C in half degrees, not ${JSON.stringify(text)}`, requestId};
  }
  if (setTopic === boostSetTopic(config)) {
    if (config.name === "heating") return heatingBoost(payload);
    const given = controlPayload(payload, "minutes");
    if ("refused" in given) return given;
    const {text, requestId} = given;
    const minutes = Number(text);
    if (text === "" || !Number.isInteger(minutes)) return {refused: `a boost is a whole number of minutes, not ${JSON.stringify(text)}`, requestId};
    return {ask: {boost: {minutes}}, requestId};
  }
  if (setTopic === endBoostSetTopic(config)) {
    // Any press ends it, as before; JSON may carry a requestId.
    const given = controlPayload(payload, null);
    return "refused" in given ? given : {ask: {endBoost: true}, requestId: given.requestId};
  }
  return null;
}

// A control's payload, for every control but the heating's boost (its own
// JSON): plain, as before (text, or a number), or a JSON object with the
// control's field (field null: none needed) and an optional requestId. JSON
// that doesn't parse is taken as plain text, and refused as any value the
// control doesn't take.
function controlPayload(payload: unknown, field: string | null): {text: string; requestId: string | null} | {refused: string; requestId: string | null} {
  let value: unknown = payload;
  if (typeof payload === "string" && payload.trim().startsWith("{")) {
    try {
      value = JSON.parse(payload);
    } catch {
      value = payload;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {text: typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "", requestId: null};
  }
  const id = requestIdOf(value);
  if ("refused" in id) return {refused: id.refused, requestId: null};
  if (field === null) return {text: "", requestId: id.requestId};
  const given = (value as Record<string, unknown>)[field];
  if (given === undefined) return {refused: `as JSON, this control needs ${JSON.stringify(field)}`, requestId: id.requestId};
  return {text: typeof given === "string" ? given.trim() : typeof given === "number" ? String(given) : JSON.stringify(given), requestId: id.requestId};
}

// A heating boost: {"minutes": 1 to 360, "setpointC": a target in half
// degrees}, both needed. Never a bare number: what it would heat to isn't said.
const HEATING_BOOST = `a heating boost is JSON {"minutes": 1 to ${BOOST_MAX_MINUTES}, "setpointC": 5 to 32 °C in half degrees}`;
function heatingBoost(payload: unknown): {ask: HeatingAsk; requestId: string | null} | {refused: string; requestId: string | null} {
  let value: unknown = payload;
  if (typeof payload === "string") {
    try {
      value = JSON.parse(payload);
    } catch {
      value = payload;
    }
  }
  const said = typeof payload === "string" ? payload.trim() : JSON.stringify(payload) ?? String(payload);
  if (!value || typeof value !== "object" || Array.isArray(value)) return {refused: `${HEATING_BOOST}, not ${JSON.stringify(said)}`, requestId: null};
  // The caller's own id, optional, echoed on the last request.
  const id = requestIdOf(value);
  if ("refused" in id) return {refused: id.refused, requestId: null};
  const {requestId} = id;
  const {minutes, setpointC} = value as {minutes?: unknown; setpointC?: unknown};
  const missing = [minutes === undefined ? "minutes" : "", setpointC === undefined ? "setpointC" : ""].filter(Boolean);
  if (missing.length) return {refused: `${HEATING_BOOST}: ${missing.join(" and ")} missing`, requestId};
  if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > BOOST_MAX_MINUTES) {
    return {refused: `${HEATING_BOOST}: minutes ${JSON.stringify(minutes)} isn't one`, requestId};
  }
  if (typeof setpointC !== "number" || !halfDegrees(setpointC)) return {refused: `${HEATING_BOOST}: setpointC ${JSON.stringify(setpointC)} isn't one`, requestId};
  return {ask: {boost: {minutes, setpointC}}, requestId};
}

// A request of the node's own: a generation newer than any it gave
// before, and than any before a restart that lost its context (the time).
// origin and reason: who asked, and why (a control, or a policy with its reason).
export function ownRequest(channel: HeatingChannel, nodeId: string, ask: HeatingAsk, last: CommandRecord | null, nowMs: number, at: string,
  origin: HeatingOrigin = "control", reason: string | null = null, requestId: string | null = null) {
  const generation = Math.max((last?.generation ?? 0) + 1, nowMs);
  const id = `${nodeId}-${generation}`;
  const request = {kind: "request", channel, id, generation, origin, ...(reason ? {reason} : {}), ...ask};
  const command: CommandRecord = {id, request: describeRequest(ask), outcome: "requested", reason: null, at, generation, origin, requestId, ask: askKind(ask)};
  const traces: TraceEntry[] = [{event: "control", outcome: "requested", reason: null, details: {request: command.request, id}}];
  return {request, command, traces};
}

// A result from the zigbee2mqtt heating node, for this channel: kept to show.
export function commandFromResult(result: HeatingResult, last: CommandRecord | null): CommandRecord {
  return {id: result.id, request: result.request, outcome: result.outcome, reason: result.reason, at: result.observedAt, generation: last?.generation ?? 0,
    origin: result.origin ?? null, requestId: last && last.id === result.id ? last.requestId ?? null : null,
    ask: result.ask ?? (last && last.id === result.id ? last.ask ?? null : null)};
}

// What the status says of it: "boost 30 min: confirmed".
export function commandStatus(command: CommandRecord | null): string {
  if (!command) return "";
  const said = command.outcome === "requested" ? "requested" : command.outcome === "sent" ? "sending" : command.outcome === "retry" ? "sending again"
    : command.outcome === "failed" || command.outcome === "refused" ? `${command.outcome}${command.reason ? ` (${command.reason})` : ""}` : command.outcome;
  return `${command.request}: ${said}`;
}
