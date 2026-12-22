"use strict";

// A Shelly Gen1 device's temperature add-on probe (a DS18B20 on the add-on),
// read over MQTT as the readings contract's temperature (lib/readings.ts),
// observedAt being when it arrived (a Gen1 reading carries no time of its
// own). Read-only: it never publishes.
//
// From Shelly's Gen1 MQTT documentation, with the device's MQTT id as <id>:
// - shellies/<id>/ext_temperature/<n>: probe n's temperature in °C, as text,
//   every update period; ext_temperature_f/<n> is the same in °F (not read);
// - shellies/<id>/ext_temperatures: every probe as JSON,
//   {"<n>": {"hwID": "<the probe's ROM code>", "tC": <°C>}}, so a probe can be
//   followed by its hardware ID wherever it's plugged in;
// - shellies/<id>/online: "true" or "false", retained (its last will).
// Its relay and input topics are never subscribed to.

import type {TraceEntry} from "./bounded-trace";
import {UNITS, convertUnit, readingAvailability, scalarReading, type ReadingAvailability, type ScalarReading} from "./readings";

export interface ShellyGen1TemperatureConfig {
  deviceId: string;
  // A probe by its index on the add-on (0 to 4), or by its hardware ID.
  probe: {index: number} | {hwId: string};
  // What it sends its readings in. It always reads the probe's °C (the one
  // value both ext_temperature and ext_temperatures give) and converts.
  unit: "celsius" | "fahrenheit";
}

export interface ShellyGen1TemperatureState {
  online: boolean | null;
  last: {temperatureC: number; observedAt: string} | null;
  // A reading passed on since this start: until one is, its status waits.
  sentSinceStart: boolean;
}

export type ShellyGen1TemperatureEvent = {kind: "start"} | {kind: "message"; topic?: unknown; payload?: unknown; retain?: unknown};

export interface Refusal {
  reason: "not-a-number" | "probe-not-listed";
  detail: string;
}

const HW_ID = /^[0-9a-f]{16}$/i;

export function normaliseShellyGen1TemperatureConfig(config: {deviceId?: unknown; probe?: unknown; unit?: unknown}): ShellyGen1TemperatureConfig {
  // compat: lasting-defaults
  // A node saved before 7.8 has no unit: celsius, as it sent then.
  const unit = config.unit === undefined || config.unit === null || config.unit === "" ? "celsius" : config.unit;
  if (unit !== "celsius" && unit !== "fahrenheit") throw new Error("the unit is celsius or fahrenheit");
  const deviceId = String(config.deviceId ?? "").trim();
  if (!deviceId) throw new Error("the device's MQTT id is required (its topics are shellies/<id>/...)");
  // A custom id may have several levels (a/b/c, topics shellies/a/b/c/...),
  // but not a wildcard, a space, or an empty level.
  if (/[+#\s]/.test(deviceId) || deviceId.split("/").some((level) => level === "")) {
    throw new Error("the device's MQTT id can't contain +, # or spaces, or an empty level (a leading, trailing or doubled /)");
  }
  const probe = String(config.probe ?? "0").trim();
  if (/^[0-4]$/.test(probe)) return {deviceId, probe: {index: Number(probe)}, unit};
  if (HW_ID.test(probe)) return {deviceId, probe: {hwId: probe.toLowerCase()}, unit};
  throw new Error("the probe is its index on the add-on, 0 to 4, or its 16-character hardware ID");
}

export function shellyGen1TemperatureTopics(config: ShellyGen1TemperatureConfig) {
  const base = `shellies/${config.deviceId}`;
  return {
    base,
    online: `${base}/online`,
    // The one topic its value comes on.
    value: "index" in config.probe ? `${base}/ext_temperature/${config.probe.index}` : `${base}/ext_temperatures`
  };
}

function restore(saved: Partial<ShellyGen1TemperatureState> | undefined): ShellyGen1TemperatureState {
  const last = saved?.last;
  return {
    online: typeof saved?.online === "boolean" ? saved.online : null,
    last: last && typeof last.temperatureC === "number" && typeof last.observedAt === "string" ? {...last} : null,
    sentSinceStart: saved?.sentSinceStart === true
  };
}

const text = (payload: unknown) => typeof payload === "string" ? payload.trim() : payload === undefined || payload === null ? "" : String(payload);

export function transitionShellyGen1Temperature(saved: Partial<ShellyGen1TemperatureState> | undefined, event: ShellyGen1TemperatureEvent,
  config: ShellyGen1TemperatureConfig, now: Date) {
  const state = restore(saved);
  const topics = shellyGen1TemperatureTopics(config);
  const readings: Array<ScalarReading | ReadingAvailability> = [];
  const refusals: Refusal[] = [];
  const traces: TraceEntry[] = [];
  const trace = (name: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event: name, outcome, reason, details});
  const observedAt = now.toISOString();

  if (event.kind === "start") {
    state.sentSinceStart = false;
    trace("start", "reset");
    return {state, readings, refusals, traces};
  }
  const topic = typeof event.topic === "string" ? event.topic : null;
  if (topic === topics.online) {
    const value = text(event.payload);
    if (value !== "true" && value !== "false") {
      refusals.push({reason: "not-a-number", detail: `online: ${JSON.stringify(value)}`});
      trace("online", "refused", "not-true-or-false", {value});
    } else {
      state.online = value === "true";
      readings.push(readingAvailability("temperature", state.online, observedAt));
      trace("online", value);
    }
    return {state, readings, refusals, traces};
  }
  if (topic !== topics.value) {
    trace("message", "ignored", "other-topic", {topic});
    return {state, readings, refusals, traces};
  }
  if (event.retain === true) {
    // From before: not proven current. The next update brings a fresh one.
    trace("reading", "ignored", "retained");
    return {state, readings, refusals, traces};
  }
  let raw: unknown;
  if ("index" in config.probe) {
    raw = text(event.payload);
  } else {
    let probes: unknown;
    try {
      probes = typeof event.payload === "string" ? JSON.parse(event.payload) : event.payload;
    } catch {
      probes = null;
    }
    const hwId = config.probe.hwId;
    const entry = probes && typeof probes === "object"
      ? Object.values(probes as Record<string, unknown>).find((probe) => probe && typeof probe === "object" && String((probe as {hwID?: unknown}).hwID).toLowerCase() === hwId)
      : undefined;
    if (!entry) {
      refusals.push({reason: "probe-not-listed", detail: hwId});
      trace("reading", "refused", "probe-not-listed", {hwId});
      return {state, readings, refusals, traces};
    }
    raw = (entry as {tC?: unknown}).tC;
  }
  const temperatureC = typeof raw === "number" ? raw : typeof raw === "string" && raw !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(temperatureC)) {
    refusals.push({reason: "not-a-number", detail: JSON.stringify(raw)});
    trace("reading", "refused", "not-a-number", {value: raw});
    return {state, readings, refusals, traces};
  }
  // A reading says it can be read.
  state.online = true;
  state.last = {temperatureC, observedAt};
  readings.push(scalarReading("temperature", convertUnit(temperatureC, "celsius", config.unit), observedAt, config.unit));
  state.sentSinceStart = true;
  trace("reading", "observed", null, {temperatureC});
  return {state, readings, refusals, traces};
}

// Its status, in the unit it sends.
export function shellyGen1TemperatureStatus(state: ShellyGen1TemperatureState, clock: (iso: string) => string,
  unit: ShellyGen1TemperatureConfig["unit"] = "celsius"): {fill: "green" | "grey" | "red"; shape: "dot" | "ring"; text: string} {
  const last = state.last ? `${convertUnit(state.last.temperatureC, "celsius", unit)}${UNITS[unit].label} at ${clock(state.last.observedAt)}` : "";
  if (state.online === false) return {fill: "red", shape: "ring", text: last ? `offline · last ${last}` : "offline"};
  if (!state.sentSinceStart || !state.last) return {fill: "grey", shape: "ring", text: "waiting for a reading"};
  return {fill: "green", shape: "dot", text: last};
}
