"use strict";

// One place for every alert (msg.alert, from any policy or flow): it decides
// when to tell someone, and keeps the list of what's active.
//
// - Deduplicated by id: a raise while active only updates its words.
// - A flap hold: a clear isn't told until it has stayed cleared for the hold
//   (10 minutes by default); a raise within it carries on as before, silently.
// - Repeats per severity, capped (urgent hourly, 3 times; warning daily,
//   twice; info never), until acknowledged. Acknowledging stops the repeats;
//   the alert stays active until it clears.
// - Quiet hours, from the house schedule's bed time to its wake time, in local
//   wall-clock time: warnings and info wait, urgent goes through. At wake, one
//   summary of what's still active, with a count of what was raised and
//   cleared overnight (those are dropped, not told).
// - A start (a deploy or restart, its state from its context) tells nothing:
//   its list goes out again, and repeats due while it was down wait a full
//   interval from now. Except alerts held for a wake that passed while it was
//   down: their summary goes out then, so none is lost.

import type {TraceEntry} from "./bounded-trace";

export type Severity = "info" | "warning" | "urgent";
export const SEVERITIES: readonly Severity[] = ["info", "warning", "urgent"];

export interface RepeatRule {
  // Minutes between repeats; 0: never.
  everyMinutes: number;
  // At most this many repeats after the first notification.
  times: number;
}

export interface AlertHubConfig {
  flapMinutes: number;
  repeat: Record<Severity, RepeatRule>;
}

// The house schedule's times, HH:MM, or null: no quiet hours.
export interface QuietHours {
  bedTime: string;
  wakeTime: string;
}

export interface ActiveAlert {
  id: string;
  severity: Severity;
  title: string;
  message: string;
  area: string | null;
  since: string;
  source: string | null;
  acknowledged: boolean;
  // When it was last told (ms), and how many repeats so far; null: not told
  // yet (held for the morning).
  toldAt: number | null;
  repeats: number;
}

export interface HubState {
  active: Record<string, ActiveAlert>;
  // Cleared, within the flap hold: id -> when, and the alert as it was.
  clearing: Record<string, {at: number; alert: ActiveAlert}>;
  // Raised and cleared during quiet hours without being told.
  overnight: number;
  // Whether it was quiet hours at the last event.
  quiet: boolean;
  // The last notification, for Home Assistant's Last alert.
  last: {text: string; id: string | null; severity: Severity; reason: Notification["reason"]; at: string} | null;
}

export interface Notification {
  kind: "notify";
  reason: "raised" | "repeat" | "cleared" | "summary";
  id: string | null;
  severity: Severity;
  title: string;
  message: string;
  area: string | null;
  since: string | null;
  // For a summary: what's active.
  alerts?: Array<{id: string; severity: Severity; title: string}>;
}

export type HubEvent =
  | {kind: "alert"; alert: {kind?: unknown; id?: unknown; all?: unknown; severity?: unknown; title?: unknown; message?: unknown; area?: unknown; since?: unknown; source?: unknown}}
  | {kind: "tick"}
  | {kind: "start"};

export const DEFAULT_REPEAT: Record<Severity, RepeatRule> = {
  urgent: {everyMinutes: 60, times: 3},
  warning: {everyMinutes: 24 * 60, times: 2},
  info: {everyMinutes: 0, times: 0}
};

function count(value: unknown, fallback: number, label: string, max: number): number {
  const text = String(value ?? "").trim();
  if (text === "") return fallback;
  const number = Number(text);
  if (!Number.isInteger(number) || number < 0 || number > max) throw new Error(`${label} must be a whole number, 0 to ${max}`);
  return number;
}

export function normaliseAlertHubConfig(raw: Record<string, unknown>): AlertHubConfig {
  const repeat = {} as Record<Severity, RepeatRule>;
  for (const severity of SEVERITIES) {
    repeat[severity] = {
      everyMinutes: count(raw[`${severity}EveryMinutes`], DEFAULT_REPEAT[severity].everyMinutes, `${severity} repeat minutes`, 7 * 24 * 60),
      times: count(raw[`${severity}Repeats`], DEFAULT_REPEAT[severity].times, `${severity} repeats`, 100)
    };
  }
  return {flapMinutes: count(raw.flapMinutes, 10, "the flap hold", 24 * 60), repeat};
}

const clockMinutes = (text: string) => {
  const match = /^(\d\d):(\d\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// Whether a local time is within bed to wake (across midnight when bed is later).
export function isQuiet(hours: QuietHours | null, now: Date): boolean {
  if (!hours) return false;
  const bed = clockMinutes(hours.bedTime);
  const wake = clockMinutes(hours.wakeTime);
  if (bed === null || wake === null || bed === wake) return false;
  const minute = now.getHours() * 60 + now.getMinutes();
  return bed > wake ? minute >= bed || minute < wake : minute >= bed && minute < wake;
}

const severityOf = (value: unknown): Severity => (SEVERITIES as readonly unknown[]).includes(value) ? value as Severity : "warning";
const plain = (value: unknown, fallback: string) => typeof value === "string" && value.trim() ? value.trim().slice(0, 250) : fallback;

export function emptyHubState(): HubState {
  return {active: {}, clearing: {}, overnight: 0, quiet: false, last: null};
}

function restore(saved: Partial<HubState> | undefined): HubState {
  const state = emptyHubState();
  if (saved && typeof saved === "object") {
    if (saved.active && typeof saved.active === "object") state.active = structuredClone(saved.active);
    if (saved.clearing && typeof saved.clearing === "object") state.clearing = structuredClone(saved.clearing);
    if (typeof saved.overnight === "number") state.overnight = saved.overnight;
    if (typeof saved.quiet === "boolean") state.quiet = saved.quiet;
    if (saved.last && typeof saved.last === "object") state.last = {...saved.last};
  }
  return state;
}

export function transitionAlertHub(saved: Partial<HubState> | undefined, event: HubEvent, config: AlertHubConfig, hours: QuietHours | null, now: Date) {
  const state = restore(saved);
  const at = now.getTime();
  const quiet = isQuiet(hours, now);
  const notifications: Notification[] = [];
  // Ids acknowledged that aren't active, for the node to say so.
  const unknown: string[] = [];
  const traces: TraceEntry[] = [];
  const trace = (kind: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event: kind, outcome, reason, details});
  // Whether the active list changed, so it goes out again.
  let changed = false;
  const told = (alert: ActiveAlert) => quiet ? alert.severity === "urgent" : true;
  const notify = (reason: Notification["reason"], alert: ActiveAlert, message = alert.message) => {
    notifications.push({kind: "notify", reason, id: alert.id, severity: alert.severity, title: alert.title, message, area: alert.area, since: alert.since});
  };

  // One summary of what's active, and what was raised and cleared overnight;
  // it tells each of them, so repeats count from now.
  function summarise() {
    const active = Object.values(state.active);
    if (active.length || state.overnight) {
      const lines = active.map((alert) => `${alert.title}${alert.acknowledged ? " (acknowledged)" : ""}`);
      if (state.overnight) lines.push(`overnight: ${state.overnight} raised and cleared`);
      const worst = active.some((alert) => alert.severity === "urgent") ? "urgent" : active.some((alert) => alert.severity === "warning") ? "warning" : "info";
      notifications.push({kind: "notify", reason: "summary", id: null, severity: worst, area: null, since: null,
        title: `${active.length} alert${active.length === 1 ? "" : "s"} active`, message: lines.join("; "),
        alerts: active.map(({id, severity, title}) => ({id, severity, title}))});
      for (const alert of active) alert.toldAt = at;
      trace("summary", "told", null, {active: active.length, overnight: state.overnight});
    }
    state.overnight = 0;
  }

  // The last notification, for Home Assistant's Last alert.
  function remember(): boolean {
    const latest = notifications.at(-1);
    if (!latest) return false;
    state.last = {text: notificationText(latest), id: latest.id, severity: latest.severity, reason: latest.reason, at: now.toISOString()};
    return true;
  }

  if (event.kind === "start") {
    // Nothing told: the list again, and what was due waits a full interval.
    for (const alert of Object.values(state.active)) if (alert.toldAt !== null) alert.toldAt = at;
    // Except alerts held for a wake that passed while it was down: the
    // summary it missed.
    if (!quiet && Object.values(state.active).some((alert) => alert.toldAt === null)) summarise();
    state.quiet = quiet;
    trace("start", "announced", null, {active: Object.keys(state.active).length});
    remember();
    return {state, notifications, changed: true, unknown, traces};
  }

  if (event.kind === "alert") {
    const input = event.alert;
    const kind = input.kind;
    if (kind === "acknowledge") {
      const ids = input.all === true ? Object.keys(state.active) : typeof input.id === "string" ? [input.id] : [];
      if (!ids.length && input.all !== true) throw new Error("an acknowledge needs an id, or all: true");
      for (const id of ids) {
        const alert = state.active[id];
        if (!alert) {
          // Not active (a typo, or a stale id): said, never dropped silently.
          unknown.push(id);
          trace("alert", "ignored", "acknowledge-not-active", {id});
        } else if (!alert.acknowledged) {
          alert.acknowledged = true;
          changed = true;
          trace("alert", "acknowledged", null, {id});
        }
      }
    } else if (kind === "raised" || kind === "cleared") {
      if (typeof input.id !== "string" || !input.id.trim()) throw new Error("msg.alert needs an id");
      const id = input.id.trim();
      if (kind === "raised") {
        const before = state.active[id] ?? state.clearing[id]?.alert;
        const flapped = !state.active[id] && Boolean(state.clearing[id]);
        delete state.clearing[id];
        const alert: ActiveAlert = {
          id,
          severity: severityOf(input.severity),
          title: plain(input.title, id),
          message: plain(input.message, plain(input.title, id)),
          area: typeof input.area === "string" && input.area ? input.area : null,
          since: before?.since ?? (typeof input.since === "string" ? input.since : now.toISOString()),
          source: typeof input.source === "string" ? input.source : null,
          acknowledged: before?.acknowledged ?? false,
          toldAt: before?.toldAt ?? null,
          repeats: before?.repeats ?? 0
        };
        state.active[id] = alert;
        changed = true;
        if (before) {
          // Active, or back within the flap hold: carries on, untold.
          trace("alert", flapped ? "flap-held" : "updated", null, {id});
        } else if (told(alert)) {
          alert.toldAt = at;
          notify("raised", alert);
          trace("alert", "raised", null, {id});
        } else {
          trace("alert", "held", "quiet-hours", {id});
        }
      } else {
        const alert = state.active[id];
        if (alert) {
          delete state.active[id];
          changed = true;
          if (alert.toldAt === null) {
            // Never told (held for the morning): dropped, and counted.
            state.overnight += 1;
            trace("alert", "dropped", "raised-and-cleared-overnight", {id});
          } else {
            state.clearing[id] = {at, alert};
            trace("alert", "clearing", null, {id});
          }
        } else {
          trace("alert", "ignored", "not-active", {id});
        }
      }
    } else {
      throw new Error(`msg.alert's kind must be raised, cleared or acknowledge, not ${JSON.stringify(kind)}`);
    }
  }

  // Every event, ticks above all: the flap hold, repeats, and the morning.
  const flapMs = config.flapMinutes * 60_000;
  for (const [id, {at: clearedAt, alert}] of Object.entries(state.clearing)) {
    if (at - clearedAt < flapMs) continue;
    delete state.clearing[id];
    // Told when it was raised: its clear is told too, outside quiet hours
    // (or for urgent); in them, it isn't active, so the summary leaves it out.
    if (told(alert)) notify("cleared", alert, `${alert.title}: cleared`);
    trace("alert", "cleared", null, {id});
  }
  // Wake, or held alerts outside quiet hours (it was down at wake, or the
  // clock jumped): the summary.
  if (!quiet && (state.quiet || Object.values(state.active).some((alert) => alert.toldAt === null))) summarise();
  for (const alert of Object.values(state.active)) {
    const rule = config.repeat[alert.severity];
    if (alert.acknowledged || alert.toldAt === null || rule.everyMinutes === 0 || alert.repeats >= rule.times) continue;
    if (at - alert.toldAt < rule.everyMinutes * 60_000 || !told(alert)) continue;
    alert.toldAt = at;
    alert.repeats += 1;
    notify("repeat", alert);
    trace("alert", "repeated", null, {id: alert.id, repeats: alert.repeats});
  }
  state.quiet = quiet;
  if (remember()) changed = true;
  return {state, notifications, changed, unknown, traces};
}

// A notification's text, for any notifier.
export function notificationText(notification: Notification): string {
  if (notification.reason === "summary") return `${notification.title}: ${notification.message}`;
  if (notification.reason === "cleared") return notification.message;
  return `${notification.title}: ${notification.message}`;
}

// The active list, oldest first, for its second output.
export function activeList(state: HubState) {
  return Object.values(state.active)
    .sort((a, b) => a.since.localeCompare(b.since))
    .map(({id, severity, title, message, area, since, acknowledged}) => ({id, severity, title, message, area, since, acknowledged}));
}
