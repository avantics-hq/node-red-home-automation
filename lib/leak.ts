"use strict";

// A leak sensor as an urgent alert (msg.alert): raised the moment it reads
// wet, and latched. Water left behind matters even after the sensor dries,
// so the alert stays until the sensor reads dry AND a person clears it.
// Acknowledging it at the alert hub only stops its repeats.
//
// - Its reading: msg.payload "wet", "dry" or "unavailable", or true (wet)
//   and false (dry); a zigbee2mqtt sensor's output 3 sends these.
// - Unavailable raises nothing and clears nothing.
// - A clear while it still reads wet (or hasn't read dry since) is refused,
//   and said.
// - Its state is kept in its context, so a restart keeps the alert latched.

import {refusal, type TraceEntry} from "./bounded-trace";
import {cleared, raised, severitySetting, type Alert, type AlertSeverity, type AlertSubject} from "./alert";

// A leak sensor's reading, from any sensor's device node.
export type LeakReading = "wet" | "dry" | "unavailable";

export interface LeakConfig {
  id: string;
  name: string;
  area: string;
  severity: AlertSeverity;
}

export interface LeakState {
  reading: LeakReading | null;
  raised: {since: string} | null;
}

export type LeakEvent = {kind: "reading"; reading: LeakReading} | {kind: "clear"};

export function leakReading(payload: unknown): LeakReading | null {
  if (payload === true) return "wet";
  if (payload === false) return "dry";
  const text = typeof payload === "string" ? payload.trim().toLowerCase() : "";
  return text === "wet" || text === "dry" || text === "unavailable" ? text : null;
}

export function normaliseLeakConfig(raw: {name?: unknown; area?: unknown; severity?: unknown}, nodeId: string): LeakConfig {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) throw new Error("give it a Name, such as Under the sink: it titles its alert");
  const severity = severitySetting(raw.severity, "urgent");
  return {id: `leak:${nodeId}`, name, area: typeof raw.area === "string" ? raw.area.trim() : "", severity};
}

export function transitionLeak(saved: Partial<LeakState> | undefined, event: LeakEvent, config: LeakConfig, now: Date) {
  const state: LeakState = {
    reading: saved?.reading === "wet" || saved?.reading === "dry" || saved?.reading === "unavailable" ? saved.reading : null,
    raised: saved?.raised && typeof saved.raised.since === "string" ? {...saved.raised} : null
  };
  const alerts: Alert[] = [];
  const traces: TraceEntry[] = [];
  const trace = (kind: string, outcome: string, reason: string | null = null) => traces.push({event: kind, outcome, reason, details: {}});
  const area = config.area || null;
  const title = `${config.name} leak`;
  const subject: AlertSubject = {id: config.id, severity: config.severity, title, area, source: "leak"};

  if (event.kind === "reading") {
    state.reading = event.reading;
    trace("reading", event.reading);
    if (event.reading === "wet" && !state.raised) {
      state.raised = {since: now.toISOString()};
      alerts.push(raised(subject, `Water detected: ${config.name} is wet`, state.raised.since));
      trace("alert", "raised");
    }
  } else if (!state.raised) {
    trace("clear", "ignored", "not-raised");
  } else if (state.reading !== "dry") {
    // Refused, and said (runReducer shows it).
    const why = state.reading === "wet" ? "still wet" : "not read dry yet";
    traces.push(refusal("clear", "clear-refused", {
      warning: `${config.name}: the leak alert can't be cleared while the sensor is ${why}; clear it once it reads dry`,
      note: `clear refused: ${why}`
    }, {why}));
  } else {
    alerts.push(cleared(subject, `${config.name}: dry, and cleared`, state.raised.since));
    state.raised = null;
    trace("alert", "cleared");
  }
  return {state, alerts, traces};
}

export function leakStatus(state: LeakState): {fill: "red" | "green" | "grey" | "yellow"; text: string} {
  if (state.raised && state.reading === "wet") return {fill: "red", text: "WET: alert raised"};
  if (state.raised) return {fill: "yellow", text: state.reading === "dry" ? "dry: clear the alert when it's dealt with" : `alert raised · ${state.reading ?? "not read"}`};
  if (state.reading === null) return {fill: "grey", text: "waiting for the sensor"};
  if (state.reading === "unavailable") return {fill: "grey", text: "sensor unavailable"};
  return {fill: "green", text: state.reading};
}
