"use strict";

// Every Zigbee device on a Zigbee2MQTT network, as health readings: whether
// it is online, and its battery. It only listens: it publishes nothing, ever,
// so it never wakes a battery device or touches a plug.
//
// From Zigbee2MQTT's documentation (MQTT topics and messages):
// - <base>/bridge/devices, retained: the devices, each with ieee_address,
//   friendly_name, type ("Coordinator", "Router", "EndDevice"), disabled and
//   power_source ("Battery", "Mains (single phase)", ...). Groups are in
//   bridge/groups, not here.
// - <base>/<friendly_name>/availability, retained, only with its availability
//   feature on: {"state": "online" | "offline"}, or plain online or offline
//   from older versions. It marks a device offline after its own timeout:
//   by default 10 minutes for mains devices and 25 hours for battery ones.
// - <base>/<friendly_name>: the device's state, with battery (a percentage)
//   or only battery_low (true or false) on battery devices. Not retained by
//   default, so after a restart the battery is unknown until it reports.
// Friendly names can contain "/" and can be renamed: a device is keyed on its
// IEEE address, and its name is only shown.

import type {TraceEntry} from "./bounded-trace";

export interface NetworkHealthConfig {
  baseTopic: string;
}

export interface DeviceHealth {
  ieee: string;
  name: string;
  batteryPowered: boolean;
  // null: not reported since the inventory listed it.
  online: boolean | null;
  battery: number | null;
  batteryLow: boolean | null;
}

export interface NetworkHealthState {
  // By IEEE address; null until bridge/devices arrives.
  devices: Record<string, DeviceHealth> | null;
}

// A neutral reading, msg.health: a device's health, or a device gone from the
// network (removed or disabled in Zigbee2MQTT).
export type HealthReading =
  | {kind: "device"; id: string; ieee: string; name: string; batteryPowered: boolean; online: boolean | null;
    battery: number | null; batteryLow: boolean | null; observedAt: string}
  | {kind: "removed"; id: string; ieee: string; name: string; observedAt: string};

export function normaliseNetworkHealthConfig(config: {baseTopic?: unknown}): NetworkHealthConfig {
  const baseTopic = String(config.baseTopic ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!baseTopic) throw new Error("its base topic is required (Zigbee2MQTT's is zigbee2mqtt unless changed)");
  if (/[+#]/.test(baseTopic)) throw new Error("the base topic can't contain + or #");
  return {baseTopic};
}

export const healthId = (ieee: string) => `zigbee:${ieee}`;

export function networkHealthTopics(config: NetworkHealthConfig) {
  return {
    devices: `${config.baseTopic}/bridge/devices`,
    availability: (name: string) => `${config.baseTopic}/${name}/availability`,
    state: (name: string) => `${config.baseTopic}/${name}`
  };
}

function text(payload: unknown): string {
  if (Buffer.isBuffer(payload)) return payload.toString("utf8").trim();
  return typeof payload === "string" ? payload.trim() : JSON.stringify(payload ?? "");
}

function json(payload: unknown): unknown {
  if (payload !== null && typeof payload === "object" && !Buffer.isBuffer(payload)) return payload;
  try {
    return JSON.parse(text(payload));
  } catch {
    return undefined;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

export function transitionNetworkHealth(saved: Partial<NetworkHealthState> | undefined, msg: {topic?: unknown; payload?: unknown}, config: NetworkHealthConfig, now: Date) {
  const devices: Record<string, DeviceHealth> | null = isObject(saved?.devices) ? structuredClone(saved.devices) as Record<string, DeviceHealth> : null;
  const state: NetworkHealthState = {devices};
  const topics = networkHealthTopics(config);
  const readings: HealthReading[] = [];
  // Every device topic of the current inventory, for the node to subscribe
  // to those it hasn't yet (after a restart, all of them).
  const subscribe: string[] = [];
  const traces: TraceEntry[] = [];
  const trace = (event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event, outcome, reason, details});
  const observedAt = now.toISOString();
  const reading = (device: DeviceHealth) => readings.push({kind: "device", id: healthId(device.ieee), ...device, observedAt});
  const topic = typeof msg.topic === "string" ? msg.topic : "";

  if (topic === topics.devices) {
    const list = json(msg.payload);
    if (!Array.isArray(list)) throw new Error(`${topics.devices} must carry Zigbee2MQTT's list of devices`);
    const next: Record<string, DeviceHealth> = {};
    let skipped = 0;
    for (const entry of list) {
      if (!isObject(entry) || typeof entry.ieee_address !== "string" || typeof entry.friendly_name !== "string") continue;
      // The coordinator is the network itself; a disabled device is one the
      // user set aside.
      if (entry.type === "Coordinator" || entry.disabled === true) {
        skipped += 1;
        continue;
      }
      const ieee = entry.ieee_address;
      const name = entry.friendly_name;
      const batteryPowered = entry.power_source === "Battery";
      const before = state.devices?.[ieee];
      const device: DeviceHealth = before
        ? {...before, name, batteryPowered}
        : {ieee, name, batteryPowered, online: null, battery: null, batteryLow: null};
      next[ieee] = device;
      subscribe.push(topics.availability(name));
      if (batteryPowered) subscribe.push(topics.state(name));
      if (before && (before.name !== name || before.batteryPowered !== batteryPowered)) reading(device);
    }
    for (const [ieee, before] of Object.entries(state.devices ?? {})) {
      if (!next[ieee]) readings.push({kind: "removed", id: healthId(ieee), ieee, name: before.name, observedAt});
    }
    state.devices = next;
    trace("devices", "read", null, {devices: Object.keys(next).length, skipped});
    return {state, readings, subscribe, traces};
  }

  // A device's topic, from the current inventory: a renamed device's old
  // topics name no device now.
  const byTopic = (match: (device: DeviceHealth) => boolean) => Object.values(state.devices ?? {}).find(match);
  const available = byTopic((device) => topics.availability(device.name) === topic);
  const reporting = available ? undefined : byTopic((device) => device.batteryPowered && topics.state(device.name) === topic);
  if (available) {
    const body = json(msg.payload);
    const value = (isObject(body) ? String(body.state ?? "") : text(msg.payload)).toLowerCase();
    if (value !== "online" && value !== "offline") throw new Error(`${topic} must be online or offline`);
    const online = value === "online";
    if (available.online !== online) {
      available.online = online;
      reading(available);
    }
    trace("availability", value, null, {ieee: available.ieee});
  } else if (reporting) {
    const body = json(msg.payload);
    if (!isObject(body)) throw new Error(`${topic} must carry the device's state as JSON`);
    // A percentage where it has one; battery_low where that's all it has.
    // A voltage alone isn't used.
    const battery = typeof body.battery === "number" && Number.isFinite(body.battery) ? Math.max(0, Math.min(100, body.battery)) : reporting.battery;
    const batteryLow = typeof body.battery_low === "boolean" ? body.battery_low : reporting.batteryLow;
    if (battery !== reporting.battery || batteryLow !== reporting.batteryLow) {
      reporting.battery = battery;
      reporting.batteryLow = batteryLow;
      reading(reporting);
    }
    trace("state", "read", null, {ieee: reporting.ieee, battery, batteryLow});
  } else {
    trace("message", "ignored", "not-a-device", {topic: topic || null});
  }
  return {state, readings, subscribe, traces};
}

// Low, for its status only: alerting is a policy's, with its own threshold.
export const LOW_BATTERY_PCT = 15;

// Its status: how many devices, and how many offline or low.
export function networkHealthSummary(state: NetworkHealthState): {fill: "grey" | "green" | "yellow" | "red"; text: string} {
  if (state.devices === null) return {fill: "grey", text: "waiting for bridge/devices"};
  const devices = Object.values(state.devices);
  const offline = devices.filter((device) => device.online === false).length;
  const low = devices.filter((device) => device.batteryLow === true || (device.battery !== null && device.battery < LOW_BATTERY_PCT)).length;
  const unknown = devices.filter((device) => device.online === null).length;
  const parts = [`${devices.length} device${devices.length === 1 ? "" : "s"}`];
  if (offline) parts.push(`${offline} offline`);
  if (low) parts.push(`${low} battery low`);
  // Without Zigbee2MQTT's availability feature, nothing ever says online.
  if (devices.length && unknown === devices.length) parts.push("no availability: is Zigbee2MQTT's availability on?");
  else if (unknown) parts.push(`${unknown} not reported`);
  return {fill: offline ? "red" : low ? "yellow" : unknown === devices.length && devices.length ? "grey" : "green", text: parts.join(" · ")};
}
