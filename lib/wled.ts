"use strict";

// A WLED light strip as the backlighting controller's device: the
// controller's set_power becomes WLED's ON or OFF, and what WLED publishes
// becomes the controller's readings. No broker connection here: device
// messages arrive from the node's broker subscription (or an MQTT in node),
// and publications leave for the broker (or an MQTT out node).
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
  // The light contract's id for it (6.8): with one, it also takes msg.light
  // for that target and says what it shows as msg.light readings, so any
  // light consumer (the backlighting controller driving a light) can use it.
  target: string | null;
}

export type WledPower = "on" | "off";

export interface WledState {
  // The power WLED last reported, and when that report arrived.
  power: WledPower | null;
  observedAt: string | null;
  // From <device>/status: null until it reports.
  online: boolean | null;
  // The generation of the backlighting controller's command in hand, which
  // its readings answer.
  generation: number | null;
  // The light contract's last command: its power and id, for showsLast.
  lightOn?: boolean | null;
  lightId?: string | null;
}

export interface WledMessage {
  topic?: unknown;
  payload?: unknown;
  backlightingCommand?: {operation?: unknown; generation?: unknown; power?: unknown};
  // The node's HTTP read of WLED's state, which it asked for.
  wledState?: {on?: unknown; bri?: unknown};
  // The light contract (light-contract.ts), for its target.
  light?: {kind?: unknown; target?: unknown; state?: unknown; id?: unknown};
}

// For the backlighting controller, as msg.backlighting.
export type WledReading =
  | {kind: "observed"; generation: number; power: WledPower; observedAt: string}
  | {kind: "command_result"; generation: number; ok: boolean; reason?: string};

export function normaliseWledConfig(config: {deviceTopic?: unknown; host?: unknown; target?: unknown}): WledConfig {
  const deviceTopic = String(config.deviceTopic ?? "").trim().replace(/^\/+|\/+$/g, "");
  // The user's own device's: no default.
  if (!deviceTopic) throw new Error("WLED's device topic is required");
  if (/[+#]/.test(deviceTopic)) throw new Error("the device topic can't contain + or #");
  const address = String(config.host ?? "").trim();
  const target = String(config.target ?? "").trim();
  return {deviceTopic, host: address ? host(address, "WLED's host") : null, target: target || null};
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
  return {device, brightness: `${device}/g`, status: `${device}/status`};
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
    generation: Number.isInteger(saved?.generation) ? saved!.generation! : null,
    lightOn: typeof saved?.lightOn === "boolean" ? saved.lightOn : null,
    lightId: typeof saved?.lightId === "string" ? saved.lightId : null
  };
  const topics = wledTopics(config);
  const publications: MqttPublication[] = [];
  const readings: Array<{backlighting: WledReading}> = [];
  // The light contract's readings, with a Target.
  const lights: LightReading[] = [];
  const traces: TraceEntry[] = [];
  // Whether the node should read WLED's state over HTTP now.
  let read = false;
  const trace = (event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) => {
    traces.push({event, outcome, reason, details});
  };
  // What it knows, as a reading for the command in hand, and with a Target
  // as the light contract's reading.
  const reading = () => {
    if (state.power === null) return;
    if (state.generation !== null) {
      readings.push({backlighting: {kind: "observed", generation: state.generation, power: state.power, observedAt: now.toISOString()}});
    }
    if (config.target) {
      const on = state.power === "on";
      const showsLast = state.lightOn === on;
      lights.push({kind: "observed", target: config.target, on, fields: [], showsLast, observedAt: now.toISOString(),
        ...(showsLast && state.lightId ? {id: state.lightId} : {})});
    }
  };

  const command = msg.backlightingCommand;
  const light = isObject(msg.light) ? msg.light : null;
  if (light && (light.kind === "command" || light.kind === "observe")) {
    if (!config.target || light.target !== config.target) {
      // Another light's, or no Target: not this node's.
      trace("light", "ignored", config.target ? "other-target" : "no-target", {target: typeof light.target === "string" ? light.target : null});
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
        publications.push({topic: topics.device, payload: on ? "ON" : "OFF"});
        lights.push({kind: "command_result", target: config.target, id, ok: true});
        trace("light", "sent", null, {id, power: on ? "on" : "off"});
      }
    }
  } else if (isObject(command)) {
    const operation = String(command.operation);
    const generation = Number(command.generation);
    if (!Number.isInteger(generation) || generation < 0) throw new Error("a backlighting command needs its generation");
    state.generation = generation;
    if (operation === "set_power") {
      if (command.power !== "on" && command.power !== "off") throw new Error("set_power needs power on or off");
      if (state.online === false) {
        // It would be lost: WLED isn't connected to the broker.
        readings.push({backlighting: {kind: "command_result", generation, ok: false, reason: "unavailable"}});
        trace("command", "refused", "offline", {power: command.power});
      } else {
        publications.push({topic: topics.device, payload: command.power === "on" ? "ON" : "OFF"});
        readings.push({backlighting: {kind: "command_result", generation, ok: true}});
        trace("command", "sent", null, {power: command.power});
      }
    } else if (operation === "observe") {
      // WLED publishes every change while it is connected, so the last
      // report is what it shows now; with none since the node started, or
      // with WLED offline, there is nothing to say yet.
      if (state.online !== false && state.power !== null) {
        reading();
        trace("command", "observed", null, {power: state.power});
      } else if (state.online !== false && config.host) {
        // Nothing reported since the node started: read it over HTTP, and
        // answer from that.
        read = true;
        trace("command", "reading", "no-report");
      } else {
        trace("command", "unanswered", state.online === false ? "offline" : "no-report");
      }
    } else {
      trace("command", "ignored", "unknown-operation", {operation});
    }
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
    if (config.target) lights.push({kind: "availability", target: config.target, online: state.online});
    trace("availability", status);
  } else {
    trace("message", "ignored", "other-topic", {topic: typeof msg.topic === "string" ? msg.topic : null});
  }
  return {state, publications, readings, lights, traces, read};
}
