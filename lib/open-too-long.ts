"use strict";

// Something that shouldn't stay open, as an alert (msg.alert): a fridge door,
// a garage door, a window at bedtime. One node per contact.
//
// - Open for its minutes: raised. Closed: cleared.
// - With "at bedtime", an open contact from its check before bedtime (15
//   minutes by default) to the house schedule's wake time (local time) raises
//   at once: early enough for the alert hub to tell it before its quiet hours
//   begin at bed time, when it would hold it until morning.
// - An unavailable contact isn't open: it raises nothing, and its clock stops;
//   an alert already raised stays until the contact reads closed.
// - Its id comes from the node (open-too-long:<node id>), so renaming the
//   node or its contact keeps it; its title is the node's name.
// - Its state (when it opened, whether it raised) is kept in its context, so
//   a restart neither forgets an open door nor raises it again.

import type {TraceEntry} from "./bounded-trace";
import {isQuiet, type QuietHours} from "./alert-hub";
import type {ContactReading} from "./contact";
import type {Alert, AlertSeverity} from "./device-health-policy";

export interface OpenTooLongConfig {
  id: string;
  name: string;
  area: string;
  minutes: number;
  severity: AlertSeverity;
  atBedtime: boolean;
  // Minutes before bed time it checks.
  beforeBedtime: number;
}

export interface OpenTooLongState {
  // When it last read open (ms), or null while closed or unavailable.
  openSince: number | null;
  contact: ContactReading | null;
  raised: {since: string; title: string} | null;
}

export type OpenTooLongEvent = {kind: "contact"; state: ContactReading} | {kind: "tick"};

export function normaliseOpenTooLongConfig(raw: {name?: unknown; area?: unknown; minutes?: unknown; severity?: unknown; atBedtime?: unknown; beforeBedtime?: unknown},
  nodeId: string): OpenTooLongConfig {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) throw new Error("give it a Name, such as Fridge door: it titles its alert");
  const text = String(raw.minutes ?? "").trim();
  const minutes = text === "" ? 10 : Number(text);
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 7 * 24 * 60) throw new Error("Minutes open must be more than 0, up to a week");
  const severity = raw.severity === undefined || raw.severity === "" ? "warning" : raw.severity;
  if (severity !== "info" && severity !== "warning" && severity !== "urgent") throw new Error("Severity must be info, warning or urgent");
  const before = String(raw.beforeBedtime ?? "").trim();
  const beforeBedtime = before === "" ? 15 : Number(before);
  if (!Number.isInteger(beforeBedtime) || beforeBedtime < 0 || beforeBedtime > 720) throw new Error("Check before bedtime must be whole minutes, 0 to 720");
  return {id: `open-too-long:${nodeId}`, name, area: typeof raw.area === "string" ? raw.area.trim() : "", minutes, severity,
    atBedtime: raw.atBedtime === true || raw.atBedtime === "true", beforeBedtime};
}

// Bed to wake, from its check before bed time.
function checkHours(hours: QuietHours | null, before: number): QuietHours | null {
  const match = hours ? /^(\d\d):(\d\d)$/.exec(hours.bedTime) : null;
  if (!hours || !match) return hours;
  const minutes = (Number(match[1]) * 60 + Number(match[2]) - before + 1440) % 1440;
  return {bedTime: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`, wakeTime: hours.wakeTime};
}

export function transitionOpenTooLong(saved: Partial<OpenTooLongState> | undefined, event: OpenTooLongEvent, config: OpenTooLongConfig, hours: QuietHours | null, now: Date) {
  const state: OpenTooLongState = {
    openSince: typeof saved?.openSince === "number" ? saved.openSince : null,
    contact: saved?.contact === "open" || saved?.contact === "closed" || saved?.contact === "unavailable" ? saved.contact : null,
    raised: saved?.raised && typeof saved.raised.since === "string" ? {...saved.raised} : null
  };
  const at = now.getTime();
  const alerts: Alert[] = [];
  const traces: TraceEntry[] = [];
  const trace = (kind: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event: kind, outcome, reason, details});
  const area = config.area || null;
  const title = `${config.name} open`;

  if (event.kind === "contact") {
    if (event.state === "open") {
      // Its clock runs from the first open reading.
      if (state.openSince === null) state.openSince = at;
    } else {
      state.openSince = null;
    }
    state.contact = event.state;
    trace("contact", event.state);
    if (event.state === "closed" && state.raised) {
      alerts.push({kind: "cleared", id: config.id, severity: config.severity, title: state.raised.title, message: `${config.name} is closed`,
        area, since: state.raised.since, source: "open-too-long"});
      state.raised = null;
      trace("alert", "cleared", null, {id: config.id});
    }
  }

  if (state.openSince !== null && !state.raised) {
    const minutesOpen = (at - state.openSince) / 60_000;
    const bedtime = config.atBedtime && isQuiet(checkHours(hours, config.beforeBedtime), now);
    if (minutesOpen >= config.minutes || bedtime) {
      const message = minutesOpen >= config.minutes
        ? `${config.name} has been open for ${Math.round(minutesOpen)} minute${Math.round(minutesOpen) === 1 ? "" : "s"}`
        : `${config.name} is open at bedtime`;
      state.raised = {since: now.toISOString(), title};
      alerts.push({kind: "raised", id: config.id, severity: config.severity, title, message, area, since: state.raised.since, source: "open-too-long"});
      trace("alert", "raised", minutesOpen >= config.minutes ? "minutes" : "bedtime", {id: config.id});
    }
  }
  return {state, alerts, traces};
}

// Its status: what it reads, and whether it has raised.
export function openTooLongStatus(state: OpenTooLongState, config: OpenTooLongConfig, now: Date): {fill: "green" | "yellow" | "grey"; text: string} {
  if (state.raised) return {fill: "yellow", text: `open: alert raised`};
  if (state.contact === null) return {fill: "grey", text: "waiting for the contact"};
  if (state.contact === "unavailable") return {fill: "grey", text: "contact unavailable"};
  if (state.openSince === null) return {fill: "green", text: "closed"};
  const left = Math.max(0, Math.ceil(config.minutes - (now.getTime() - state.openSince) / 60_000));
  return {fill: "green", text: `open · alert in ${left} min`};
}
