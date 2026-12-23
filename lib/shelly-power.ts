"use strict";

// A Shelly Gen2+ switch channel with power metering as a power reading:
// its "apower" becomes msg.power, which the display controller (as its
// projector's reading) and a scene (its "end below" trigger) take, as from a
// zigbee2mqtt power node. No broker connection here: device messages arrive
// from the node's broker subscription.
//
// From Shelly's Gen2 API documentation (Switch, Mqtt and Notifications;
// see also shelly-gen2.ts):
// - "status_update" on <prefix>/command/switch:<id> makes the device publish
//   the switch's full status on <prefix>/status/switch:<id>;
// - a metering switch's status has "apower", the active power in watts
//   (only where the device meters);
// - changes arrive as NotifyStatus frames on <prefix>/events/rpc; the
//   documentation doesn't say a change of power alone sends one, so a
//   reading is asked for whenever one is needed, and on each connect.

import type {TraceEntry} from "./bounded-trace";
import {isObject, type MqttPublication} from "./mqtt-message";
import type {PowerMeterReading} from "./power-reading";
import {readShellyMessage, shellyTopics} from "./shelly-gen2";

export interface ShellyPowerConfig {
  // The device's MQTT topic prefix: its device ID unless one is set on it.
  topicPrefix: string;
  // The switch channel on the device: 0, or 1 on the second channel.
  channel: number;
}

export interface ShellyPowerState {
  // The watts last passed on, so only a change is sent again.
  watts: number | null;
  online: boolean | null;
  // The switch's last full status, with each change laid over it.
  status: Record<string, unknown> | null;
}

export interface ShellyPowerMessage {
  topic?: unknown;
  payload?: unknown;
  retain?: unknown;
  power?: unknown;
}

export function normaliseShellyPowerConfig(config: {topicPrefix?: unknown; channel?: unknown}): ShellyPowerConfig {
  // The user's own device's: no default.
  const topicPrefix = String(config.topicPrefix ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!topicPrefix) throw new Error("the device's MQTT topic prefix is required");
  if (/[+#]/.test(topicPrefix)) throw new Error("the topic prefix can't contain + or #");
  const channel = config.channel === undefined || config.channel === null || config.channel === "" ? 0 : Number(config.channel);
  if (!Number.isInteger(channel) || channel < 0) throw new Error("the channel must be 0 or more");
  return {topicPrefix, channel};
}

export function shellyPowerTopics(config: ShellyPowerConfig) {
  return shellyTopics(config.topicPrefix, `switch:${config.channel}`);
}

export function transitionShellyPower(
  saved: Partial<ShellyPowerState> | undefined,
  msg: ShellyPowerMessage,
  config: ShellyPowerConfig,
  now: Date
) {
  const state: ShellyPowerState = {
    watts: typeof saved?.watts === "number" ? saved.watts : null,
    online: typeof saved?.online === "boolean" ? saved.online : null,
    status: isObject(saved?.status) ? saved.status : null
  };
  const topics = shellyPowerTopics(config);
  const publications: MqttPublication[] = [];
  const readings: Array<{power: PowerMeterReading}> = [];
  const traces: TraceEntry[] = [];
  const trace = (event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) => {
    traces.push({event, outcome, reason, details});
  };

  if (isObject(msg.power)) {
    if (msg.power.kind === "read") {
      publications.push({topic: topics.command, payload: "status_update"});
      trace("read", "sent");
    } else {
      trace("message", "ignored", "not-a-read-request", {kind: String(msg.power.kind)});
    }
    return {state, publications, readings, traces};
  }
  const message = readShellyMessage(msg, topics, state.status);
  if (message.kind === "online") {
    state.online = message.online;
    trace("availability", message.online ? "online" : "offline");
  } else if (message.kind === "status" || message.kind === "change") {
    state.status = message.status;
    state.online = true;
    const watts = message.status.apower;
    if (msg.retain === true) {
      // An old status, kept by the broker: never passed on; the read on
      // connect brings a fresh one.
      trace("power", "ignored", "retained", {value: watts ?? null});
    } else if (message.kind === "change" && !Object.hasOwn(message.change, "apower")) {
      // Another key changed: not a new reading.
    } else if (typeof watts !== "number" || !Number.isFinite(watts) || watts < 0) {
      // A channel that doesn't meter has no apower.
      trace("power", "ignored", watts === undefined ? "not-metered" : "not-watts", {value: watts ?? null});
    } else if (message.kind === "status" || watts !== state.watts) {
      // A full status (the answer to a read) is always a reading, even
      // unchanged: whoever asked is waiting for one. A change only when the
      // power changed.
      state.watts = watts;
      readings.push({power: {kind: "observed", watts, observedAt: now.toISOString()}});
      trace("power", message.kind === "status" ? "read" : "changed", null, {watts});
    }
  } else {
    trace("message", "ignored", "other-topic", {topic: typeof msg.topic === "string" ? msg.topic : null});
  }
  return {state, publications, readings, traces};
}
