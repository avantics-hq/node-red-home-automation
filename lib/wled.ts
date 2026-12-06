"use strict";

// compat: backlighting-device-messages
// A WLED light strip as a light on the light contract, for its Target: a
// command's ON or OFF becomes WLED's, and what WLED publishes becomes the
// light's readings, for any light consumer (the backlighting controller
// driving a light, a room). Its own backlighting device contract
// (msg.backlightingCommand in, msg.backlighting out) was removed in 7.0.
// No broker connection here: device messages arrive from the node's broker
// subscription, and publications leave for the broker.
//
// From WLED's documentation (interfaces, MQTT):
// - it subscribes to its device topic, taking "ON", "OFF", "T" (toggle) or
//   a brightness 0-255;
// - on every light change it publishes the brightness, 0-255, on
//   <device>/g (and the colour on /c and the XML API response on /v);
// - it says nothing of who made a change.
// Not in its documentation, but seen on the firmware we tested:
// <device>/status carries "online" or "offline", and the broker holds a
// retained "online"; each change publishes /g, /c, /v and /status online,
// none retained; and nothing reads its state on demand over MQTT ({"v":true},
// or an /api call that changes nothing, publishes nothing). So online starts
// unknown, only an explicit offline refuses a command, and after a restart
// there is no reading until it next changes, unless a Host is set: then an
// observe with no report yet reads WLED's own local JSON API instead (its
// documentation, JSON API: GET /json/state answers its state, with "on" and
// the brightness "bri", 0-255).
//
// With an On preset, turning on applies that WLED preset (its colours and
// effect, such as a Christmas tree's or a TV backlight's): WLED's JSON API
// over MQTT, {"on": true, "ps": <id>} on <device>/api (its documentation,
// MQTT and JSON API: "ps" applies the preset with that id).

import type {TraceEntry} from "./bounded-trace";
import {isObject, type MqttPublication} from "./mqtt-message";
import {codedError, host, responseJson} from "./transports/http-json";
import type {LightReading} from "./light-contract";

export interface WledConfig {
  // WLED's device topic, as set in its Sync settings (WLED's own default is
  // wled/<MAC address>).
  deviceTopic: string;
  // WLED's address on the network, to read its state over HTTP when it has
  // reported nothing over MQTT; null: never read.
  host: string | null;
  // The light contract's id for it, required since 7.0: it takes msg.light
  // for that target and says what it shows as msg.light readings.
  target: string;
  // The WLED preset applied as it turns on, 1-250; null: just on.
  onPreset: number | null;
}

export type WledPower = "on" | "off";

export interface WledState {
  // The power WLED last reported, and when that report arrived.
  power: WledPower | null;
  observedAt: string | null;
  // From <device>/status: null until it reports.
  online: boolean | null;
  // The light contract's last command: its power and id, for showsLast.
  lightOn?: boolean | null;
  lightId?: string | null;
  // The preset its last on command applied, for its status.
  lightPreset?: number | null;
}

export interface WledMessage {
  topic?: unknown;
  payload?: unknown;
  // The removed backlighting device contract: refused (the node says so).
  backlightingCommand?: unknown;
  // The node's HTTP read of WLED's state, which it asked for.
  wledState?: {on?: unknown; bri?: unknown};
  // The light contract (light-contract.ts), for its target.
  light?: {kind?: unknown; target?: unknown; state?: unknown; id?: unknown};
}

// compat: backlighting-device-messages
// A backlighting command, the device contract removed in 7.0: refused.
export const BACKLIGHTING_COMMAND_REMOVED = "backlighting-command-removed";

// WLED numbers its presets 1-250.
export const WLED_PRESETS = {min: 1, max: 250};

export function normaliseWledConfig(config: {deviceTopic?: unknown; host?: unknown; target?: unknown; onPreset?: unknown}): WledConfig {
  const deviceTopic = String(config.deviceTopic ?? "").trim().replace(/^\/+|\/+$/g, "");
  // The user's own device's: no default.
  if (!deviceTopic) throw new Error("WLED's device topic is required");
  if (/[+#]/.test(deviceTopic)) throw new Error("the device topic can't contain + or #");
  const address = String(config.host ?? "").trim();
  const target = String(config.target ?? "").trim();
  if (!target) {
    throw new Error("its Target is required since 7.0: give the light's id, as the backlighting controller (Drives a light) " +
      "or a room names it; the backlighting device messages without one were removed");
  }
  const presetText = String(config.onPreset ?? "").trim();
  const onPreset = presetText === "" ? null : Number(presetText);
  if (onPreset !== null && !(Number.isInteger(onPreset) && onPreset >= WLED_PRESETS.min && onPreset <= WLED_PRESETS.max)) {
    throw new Error(`the On preset must be a WLED preset id, ${WLED_PRESETS.min} to ${WLED_PRESETS.max}, or empty`);
  }
  return {deviceTopic, host: address ? host(address, "WLED's host") : null, target, onPreset};
}

// WLED's state from its local JSON API: on, and the brightness 0-255.
export async function readWledState(address: string, fetch: typeof globalThis.fetch, timeoutMs = 5000) {
  const response = await fetch(`http://${address}/json/state`, {signal: AbortSignal.timeout(timeoutMs)});
  const body = await responseJson<{on?: unknown; bri?: unknown}>(response);
  if (typeof body.on !== "boolean" || typeof body.bri !== "number") throw codedError("WLED's state has no on or bri", "invalid_state");
  return {on: body.on, bri: body.bri};
}

export function wledTopics(config: WledConfig) {
  const device = config.deviceTopic;
  return {device, brightness: `${device}/g`, status: `${device}/status`, api: `${device}/api`};
}

function text(payload: unknown): string {
  if (Buffer.isBuffer(payload)) return payload.toString("utf8").trim();
  return String(payload ?? "").trim();
}

export function transitionWled(
  saved: Partial<WledState> | undefined,
  msg: WledMessage,
  config: WledConfig,
  now: Date
) {
  const state: WledState = {
    power: saved?.power === "on" || saved?.power === "off" ? saved.power : null,
    observedAt: typeof saved?.observedAt === "string" ? saved.observedAt : null,
    online: typeof saved?.online === "boolean" ? saved.online : null,
    lightOn: typeof saved?.lightOn === "boolean" ? saved.lightOn : null,
    lightId: typeof saved?.lightId === "string" ? saved.lightId : null,
    lightPreset: typeof saved?.lightPreset === "number" ? saved.lightPreset : null
  };
  const topics = wledTopics(config);
  const publications: MqttPublication[] = [];
  // The light contract's readings.
  const lights: LightReading[] = [];
  const traces: TraceEntry[] = [];
  // Whether the node should read WLED's state over HTTP now.
  let read = false;
  const trace = (event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) => {
    traces.push({event, outcome, reason, details});
  };
  // What it knows, as the light contract's reading.
  const reading = () => {
    if (state.power === null) return;
    const on = state.power === "on";
    const showsLast = state.lightOn === on;
    lights.push({kind: "observed", target: config.target, on, fields: [], showsLast, observedAt: now.toISOString(),
      ...(showsLast && state.lightId ? {id: state.lightId} : {})});
  };

  const light = isObject(msg.light) ? msg.light : null;
  if (light && (light.kind === "command" || light.kind === "observe")) {
    if (light.target !== config.target) {
      // Another light's: not this node's.
      trace("light", "ignored", "other-target", {target: typeof light.target === "string" ? light.target : null});
    } else if (light.kind === "observe") {
      if (state.online !== false && state.power !== null) {
        reading();
        trace("light", "observed", null, {power: state.power});
      } else if (state.online !== false && config.host) {
        read = true;
        trace("light", "reading", "no-report");
      } else {
        trace("light", "unanswered", state.online === false ? "offline" : "no-report");
      }
    } else {
      const id = String(light.id ?? "");
      const on = String(light.state).toUpperCase() === "ON";
      if (String(light.state).toUpperCase() !== "ON" && String(light.state).toUpperCase() !== "OFF") throw new Error("a light command for WLED needs state ON or OFF");
      if (state.online === false) {
        lights.push({kind: "command_result", target: config.target, id, ok: false, reason: "unavailable"});
        trace("light", "refused", "offline", {id});
      } else {
        state.lightOn = on;
        state.lightId = id;
        // On, with its preset where it has one; off is just off.
        const preset = on ? config.onPreset : null;
        state.lightPreset = preset;
        publications.push(preset === null
          ? {topic: topics.device, payload: on ? "ON" : "OFF"}
          : {topic: topics.api, payload: JSON.stringify({on: true, ps: preset})});
        lights.push({kind: "command_result", target: config.target, id, ok: true});
        trace("light", "sent", null, {id, power: on ? "on" : "off", ...(preset === null ? {} : {preset})});
      }
    }
  } else if (msg.backlightingCommand !== undefined) {
    trace("command", "ignored", BACKLIGHTING_COMMAND_REMOVED);
  } else if (isObject(msg.wledState)) {
    const {on, bri} = msg.wledState;
    if (typeof on !== "boolean" || typeof bri !== "number") throw new Error("WLED's state needs on and bri");
    if (state.power !== null) {
      // A report came over MQTT meanwhile: it is newer.
      trace("http", "ignored", "reported-meanwhile");
    } else {
      // Off is off, or brightness 0, as its reports show.
      state.power = on && bri > 0 ? "on" : "off";
      state.observedAt = now.toISOString();
      reading();
      trace("http", "read", null, {on, bri, power: state.power});
    }
  } else if (msg.topic === topics.brightness) {
    const brightness = Number(text(msg.payload));
    if (!Number.isFinite(brightness) || brightness < 0) throw new Error(`${topics.brightness} must carry a brightness 0-255`);
    // Off is brightness 0.
    state.power = brightness > 0 ? "on" : "off";
    state.observedAt = now.toISOString();
    state.online = true;
    reading();
    trace("report", "read", null, {brightness, power: state.power});
  } else if (msg.topic === topics.status) {
    const status = text(msg.payload).toLowerCase();
    if (status !== "online" && status !== "offline") throw new Error(`${topics.status} must be online or offline`);
    state.online = status === "online";
    lights.push({kind: "availability", target: config.target, online: state.online});
    trace("availability", status);
  } else {
    trace("message", "ignored", "other-topic", {topic: typeof msg.topic === "string" ? msg.topic : null});
  }
  return {state, publications, lights, traces, read};
}
