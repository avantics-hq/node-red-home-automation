"use strict";

// The circadian lighting policy: how lights should look now, sent to rooms
// as a style. It owns the levels over the day, sleep mode and whether
// circadian lighting is on; the times it follows are its own or a house
// schedule's. A room keeps the latest style and uses it for lights it
// controls (room-controller.ts); a style is never a request to change a
// light.

import {refusal, type TraceEntry} from "./bounded-trace";
import type {CircadianLighting} from "./circadian";
import {requestAnswer, type RequestAnswer} from "./request-core";
import {REQUEST_ID} from "./topic-names";
import {requestedSchedule, type DaySchedule} from "./circadian-schedule";
import {NOT_TRUE_OR_FALSE, describeValue, enableValue} from "./enable-input";
import type {LightStyle} from "./light-styling";
import {keptOverride} from "./settings";

// A style is stale after this many restyle intervals, so a policy that
// stopped (deleted, disabled, crashed) stops affecting lights soon after.
export const STYLE_LIFETIME_INTERVALS = 3;

export interface CircadianConfig {
  // The curve on the configured times; the policy moves it onto the times in
  // use.
  lighting: CircadianLighting;
  // The configured wake and bed times, or the house's when it follows one.
  schedule: DaySchedule;
  // "house": the times are the house schedule's, not set here.
  timesFrom: "own" | "house";
  initialSleep: boolean;
  // The transition a room uses when it restyles a light that is on.
  transitionSeconds: number;
  // How often the policy sends its style.
  intervalSeconds: number;
}

export interface CircadianState {
  enabled: boolean;
  sleeping: boolean;
  // The times in use, and the configured times they were based on: a time
  // set at runtime lasts until the setting changes.
  schedule: DaySchedule;
  scheduleSetting: DaySchedule;
  // Whether those times were a house's: a policy that stops following a
  // house goes back to its own times, not the house's last ones.
  followsHouse?: boolean;
}

export interface CircadianEvent {
  kind?: string;
  enabled?: unknown;
  wakeTime?: unknown;
  bedTime?: unknown;
  // Optional, on circadian, sleep and schedule: the request is answered
  // (done, or rejected with why). Without one it isn't.
  requestId?: unknown;
}

// What a room is sent: how lights should look. With circadian lighting off,
// its daytime look (its Daytime brightness and colour temperature), so a
// light on in the room's control settles at daytime, and one switched on
// later gets it, rather than staying at the last circadian level. A light a
// person set, or another owner holds, and an on/off-only light are never
// styled (the room's own rules). takeBack is set only as circadian is switched on: the
// room then takes back the lights a person set (the one time a style changes
// who controls a light).
export interface StyleMessage {
  kind: "style";
  source: string;
  values: LightStyle;
  transitionSeconds: number;
  until: string;
  takeBack?: true;
}

export function createCircadianState(config: CircadianConfig, saved: Partial<CircadianState> = {}): CircadianState {
  const kept = (key: keyof DaySchedule) => keptOverride(saved.schedule?.[key], saved.scheduleSetting?.[key], config.schedule[key]);
  return {
    enabled: saved.enabled !== false,
    sleeping: saved.sleeping === undefined ? config.initialSleep : saved.sleeping === true,
    // Following a house, its times are the house's last ones (the node passes
    // each change on as a "schedule" event), or the house's as it started.
    schedule: config.timesFrom === "house"
      ? {...(saved.followsHouse === true && saved.schedule ? saved.schedule : config.schedule)}
      : saved.followsHouse === true ? {...config.schedule} : {wakeTime: kept("wakeTime"), bedTime: kept("bedTime")},
    scheduleSetting: {...config.schedule},
    followsHouse: config.timesFrom === "house"
  };
}

// The style for this moment, as a room is sent it.
export function styleMessage(config: CircadianConfig, state: CircadianState, now: Date, takeBack = false): StyleMessage {
  return {
    kind: "style",
    source: "circadian",
    values: state.enabled ? config.lighting.withSchedule(state.schedule).styleAt(now, state.sleeping) : config.lighting.daytime(),
    transitionSeconds: config.transitionSeconds,
    until: new Date(now.getTime() + STYLE_LIFETIME_INTERVALS * config.intervalSeconds * 1000).toISOString(),
    ...(takeBack ? {takeBack: true as const} : {})
  };
}

// One event: "circadian" or "sleep" with enabled true or false, "schedule"
// with new times, or "tick" (the interval, the flows starting, or a startup
// message) to send the style as it stands. Returns the style to send, if
// any, and whether the published state changed.
export function transitionCircadian(
  saved: Partial<CircadianState> | undefined,
  event: CircadianEvent,
  config: CircadianConfig,
  nowValue: Date | string | number = new Date()
) {
  const now = nowValue instanceof Date ? nowValue : new Date(nowValue);
  const state = createCircadianState(config, saved);
  const traces: TraceEntry[] = [];
  let style: StyleMessage | null = null;
  let stateChanged = false;
  let answer: RequestAnswer | null = null;

  function trace(name: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) {
    traces.push({event: name, outcome, reason, details});
  }

  // A request with an ID is answered: done once the state is taken (it has no
  // generation, and nothing to wait for), else rejected with why.
  const requested = event.kind === "circadian" || event.kind === "sleep" || event.kind === "schedule";
  const requestId = requested && event.requestId !== undefined ? event.requestId : undefined;
  const answered = (outcome: "done" | "rejected", reason: string | null) => {
    if (typeof requestId === "string") answer = requestAnswer(requestId, outcome, reason, null, now.toISOString());
  };

  if (requestId !== undefined && (typeof requestId !== "string" || !REQUEST_ID.test(requestId))) {
    // A request it can't name, so it can't answer it: not acted on, and said.
    const shown = typeof requestId === "string" ? requestId.slice(0, 64) : describeValue(requestId);
    traces.push(refusal(String(event.kind), "invalid-request-id", {
      warning: `${event.kind}'s requestId ${JSON.stringify(shown)} isn't one: a letter or digit, then up to 127 letters, digits, ".", "_", ":" or "-"; not acted on`,
      note: "request ID not valid"}, {requestId: shown}));
    if (typeof requestId === "string" && requestId) answer = requestAnswer(requestId, "rejected", "invalid-request-id", null, now.toISOString());
  } else if ((event.kind === "circadian" || event.kind === "sleep") && enableValue(event.enabled) === null) {
    // Refused, never read as off: the node warns.
    trace(event.kind, "ignored", NOT_TRUE_OR_FALSE, {source: event.kind, payload: describeValue(event.enabled)});
    answered("rejected", NOT_TRUE_OR_FALSE);
  } else if (event.kind === "circadian") {
    const enabled = event.enabled === true;
    const changed = enabled !== state.enabled;
    if (changed) {
      state.enabled = enabled;
      stateChanged = true;
    }
    trace("circadian", changed ? "changed" : "unchanged", null, {enabled});
    // Switched on, even when it already was (as 5.x did: a flow may send it to
    // bring lights back into step), it takes back what a person set.
    // Switched off, rooms stop styling.
    if (enabled) style = styleMessage(config, state, now, true);
    else if (changed) style = styleMessage(config, state, now);
    answered("done", null);
  } else if (event.kind === "sleep") {
    // Asked again for the sleep it has: done, with nothing sent.
    const sleeping = event.enabled === true;
    if (sleeping !== state.sleeping) {
      state.sleeping = sleeping;
      stateChanged = true;
      trace("sleep", "changed", null, {enabled: sleeping});
      if (state.enabled) style = styleMessage(config, state, now);
    }
    answered("done", null);
  } else if (event.kind === "schedule") {
    const next = requestedSchedule(state.schedule, event);
    if (!next) {
      trace("schedule", "ignored", "invalid-times", {wakeTime: event.wakeTime, bedTime: event.bedTime});
      answered("rejected", "invalid-times");
    } else {
      if (next.wakeTime !== state.schedule.wakeTime || next.bedTime !== state.schedule.bedTime) {
        state.schedule = next;
        stateChanged = true;
        trace("schedule", "changed", null, {...next});
        if (state.enabled) style = styleMessage(config, state, now);
      }
      answered("done", null);
    }
  } else if (event.kind === "tick") {
    // While off, a tick says so again, so a room that missed the change or
    // restarted without its saved style stops styling too.
    style = styleMessage(config, state, now);
  } else if (event.kind !== "ignored") {
    // "ignored": a set topic's message already traced as such.
    trace("input", "ignored", "unknown-kind", {kind: event.kind ?? null});
  }

  return {
    state,
    style,
    stateChanged,
    answer,
    traces,
    status: {enabled: state.enabled, sleeping: state.sleeping, values: state.enabled ? styleMessage(config, state, now).values : null}
  };
}
