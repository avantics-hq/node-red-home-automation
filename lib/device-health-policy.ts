"use strict";

// Judges devices' health readings (msg.health, from the zigbee2mqtt network
// health node) and raises and clears alerts (msg.alert) for what's wrong: a
// device offline, a battery low.
//
// - Offline is Zigbee2MQTT's own judgement, after its timeout (by default 10
//   minutes for mains devices and 25 hours for battery ones): raised as it
//   says so, cleared as it says online. A device that keeps dropping out is
//   raised and cleared each time; holding those back is the alert hub's.
// - A battery is low below 15%, or when the device says battery_low, and
//   clears at 20% or more (or battery_low false), so a percentage that wobbles
//   around 15 doesn't raise it again and again. A battery not reported since
//   a restart (Zigbee2MQTT doesn't retain it) keeps its alert.
// - What's already wrong when it first hears of a device is raised once, each
//   on its own. What it has raised is kept in its context, so a restart (with
//   a context store) doesn't raise it again.
// - An alert is keyed on the device's IEEE address (zigbee:<ieee>/offline),
//   so a rename in Zigbee2MQTT only changes its title.
// - At a restart (a deploy) what it has raised is judged again against its
//   current settings: a device it no longer watches (excluded, say) clears
//   what it raised for it. A device offline long enough sends no further
//   health reading, so without this an exclusion would never clear a stale
//   alert.

import {alertText, cleared, raised, severitySetting, type Alert, type AlertSeverity, type AlertSubject} from "./alert";
import type {TraceEntry} from "./bounded-trace";

export const BATTERY_LOW_BELOW = 15;
export const BATTERY_CLEAR_AT = 20;

export interface DeviceHealthConfig {
  area: string;
  // Which devices it judges: all of them, only the listed ones, or all but them.
  filter: "all" | "include" | "exclude";
  // Friendly names or IEEE addresses; * matches any run of characters.
  devices: string[];
  severity: AlertSeverity;
}

interface Raised {
  title: string;
  message: string;
  since: string;
  // Who raised it, so a restart can judge it again against the settings.
  // Entries raised before these were kept have neither, and are parsed from
  // the id and title instead.
  name?: string;
  ieee?: string;
}

export interface DeviceHealthState {
  // The alerts it has raised and not cleared, by id.
  raised: Record<string, Raised>;
}

export function normaliseDeviceHealthConfig(raw: {area?: unknown; filter?: unknown; devices?: unknown; severity?: unknown}): DeviceHealthConfig {
  const filter = raw.filter === undefined || raw.filter === "" ? "all" : raw.filter;
  if (filter !== "all" && filter !== "include" && filter !== "exclude") throw new Error("Devices must be all, include or exclude");
  const devices = String(raw.devices ?? "").split(/[\n,]/).map((name) => name.trim()).filter(Boolean);
  if (filter !== "all" && !devices.length) throw new Error(`list the devices to ${filter}: friendly names or IEEE addresses, one per line`);
  const severity = severitySetting(raw.severity, "warning");
  return {area: typeof raw.area === "string" ? raw.area.trim() : "", filter, devices, severity};
}

function matches(pattern: string, value: string): boolean {
  const expression = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${expression}$`, "i").test(value);
}

export function judged(config: DeviceHealthConfig, name: string, ieee: string): boolean {
  if (config.filter === "all") return true;
  const listed = config.devices.some((pattern) => matches(pattern, name) || matches(pattern, ieee));
  return config.filter === "include" ? listed : !listed;
}


export interface HealthInput {
  kind?: unknown;
  id?: unknown;
  ieee?: unknown;
  name?: unknown;
  batteryPowered?: unknown;
  online?: unknown;
  battery?: unknown;
  batteryLow?: unknown;
}

export function transitionDeviceHealth(saved: Partial<DeviceHealthState> | undefined, health: HealthInput, config: DeviceHealthConfig, now: Date) {
  const state: DeviceHealthState = {raised: saved?.raised && typeof saved.raised === "object" ? {...saved.raised} : {}};
  const alerts: Alert[] = [];
  const traces: TraceEntry[] = [];
  const trace = (event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event, outcome, reason, details});
  if ((health.kind !== "device" && health.kind !== "removed") || typeof health.id !== "string" || typeof health.name !== "string") {
    throw new Error("msg.health must be a device's health, as the zigbee2mqtt network health node sends it");
  }
  const id = health.id;
  const name = health.name;
  const ieee = typeof health.ieee === "string" ? health.ieee : "";
  const area = config.area || null;
  const subject = (alertId: string, title: string): AlertSubject => ({id: alertId, severity: config.severity, title, area, source: "device-health"});
  const raise = (alertId: string, title: string, message: string) => {
    const before = state.raised[alertId];
    const since = before?.since ?? now.toISOString();
    const body = alertText(message);
    // Already raised: nothing new, however the battery drifts. Under a new
    // name (a rename), raised again with the same id: an update.
    if (before && before.title === title) return;
    state.raised[alertId] = {title, message: body, since, name, ieee};
    alerts.push(raised(subject(alertId, title), body, since));
    trace("alert", before ? "updated" : "raised", null, {id: alertId});
  };
  const clear = (alertId: string, why: string) => {
    const before = state.raised[alertId];
    if (!before) return;
    delete state.raised[alertId];
    alerts.push(cleared(subject(alertId, before.title), why, before.since));
    trace("alert", "cleared", null, {id: alertId});
  };
  const offlineId = `${id}/offline`;
  const batteryId = `${id}/battery`;

  if (health.kind === "removed") {
    clear(offlineId, `${name} was removed from Zigbee2MQTT`);
    clear(batteryId, `${name} was removed from Zigbee2MQTT`);
    return {state, alerts, traces};
  }
  if (!judged(config, name, ieee)) {
    // Not one it judges (now): what it raised for it is cleared.
    clear(offlineId, `${name} is no longer watched`);
    clear(batteryId, `${name} is no longer watched`);
    trace("health", "ignored", "filtered", {id});
    return {state, alerts, traces};
  }
  if (health.online === false) {
    raise(offlineId, `${name} offline`, health.batteryPowered === true
      ? `${name} is offline: Zigbee2MQTT hasn't heard from it within its timeout, by default 25 hours for a battery device.`
      : `${name} is offline: Zigbee2MQTT hasn't heard from it within its timeout, by default 10 minutes for a mains device.`);
  } else if (health.online === true) {
    clear(offlineId, `${name} is back online`);
  }
  const battery = typeof health.battery === "number" && Number.isFinite(health.battery) ? health.battery : null;
  const batteryLow = typeof health.batteryLow === "boolean" ? health.batteryLow : null;
  if ((battery !== null && battery < BATTERY_LOW_BELOW) || batteryLow === true) {
    raise(batteryId, `${name} battery low`, battery !== null
      ? `${name}'s battery is at ${Math.round(battery)}%: replace it soon.`
      : `${name} reports a low battery: replace it soon.`);
  } else if ((battery !== null && battery >= BATTERY_CLEAR_AT) || (battery === null && batteryLow === false)) {
    clear(batteryId, battery !== null ? `${name}'s battery is at ${Math.round(battery)}%` : `${name}'s battery is no longer low`);
  }
  return {state, alerts, traces};
}

// Judges what it has raised again against its settings, once at a restart (a
// deploy): a device it no longer watches clears what was raised for it. A
// device offline long enough sends no health reading to do this itself, so
// without it an exclusion would leave a stale alert raised forever. An entry
// whose device cannot be made out (no IEEE to judge by) is left alone.
export function reconcileDeviceHealth(saved: Partial<DeviceHealthState> | undefined, config: DeviceHealthConfig) {
  const state: DeviceHealthState = {raised: saved?.raised && typeof saved.raised === "object" ? {...saved.raised} : {}};
  const alerts: Alert[] = [];
  const traces: TraceEntry[] = [];
  const trace = (event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event, outcome, reason, details});
  for (const [alertId, entry] of Object.entries(state.raised)) {
    const ieee = entry.ieee ?? (alertId.startsWith("zigbee:") ? alertId.slice("zigbee:".length).split("/")[0] : undefined);
    if (ieee === undefined || ieee === "") continue;
    const name = entry.name ?? titleName(entry.title);
    if (judged(config, name, ieee)) continue;
    delete state.raised[alertId];
    alerts.push(cleared({id: alertId, severity: config.severity, title: entry.title, area: config.area || null, source: "device-health"},
      `${name} is no longer watched`, entry.since));
    trace("alert", "cleared", null, {id: alertId});
  }
  return {state, alerts, traces};
}

// The device's name from an alert's title ("<name> offline", "<name> battery
// low"), for entries raised before name and ieee were kept.
function titleName(title: string): string {
  return title.endsWith(" offline") ? title.slice(0, -" offline".length)
    : title.endsWith(" battery low") ? title.slice(0, -" battery low".length)
    : title;
}

// Its status: what's active.
export function deviceHealthSummary(state: DeviceHealthState): {fill: "green" | "yellow"; text: string} {
  const ids = Object.keys(state.raised);
  if (!ids.length) return {fill: "green", text: "no alerts"};
  const offline = ids.filter((id) => id.endsWith("/offline")).length;
  const battery = ids.length - offline;
  return {fill: "yellow", text: [offline ? `${offline} offline` : "", battery ? `${battery} battery low` : ""].filter(Boolean).join(" · ")};
}
