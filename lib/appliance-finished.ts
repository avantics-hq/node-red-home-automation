"use strict";

// An appliance's run, from its power meter (msg.power, from a zigbee2mqtt
// or shelly power node), as an alert when it has finished: "Dishwasher
// finished". One node per appliance.
//
// - A run starts when the power stays at or above its start watts for its
//   start minutes (a kettle-length blip on the same socket isn't a run).
// - It has finished when the power stays below its idle watts for its idle
//   minutes: a dip mid-cycle (a dishwasher drying, a washer soaking) shorter
//   than that is part of the run.
// - Finished raises an info alert; it clears when acknowledged, after its
//   clear time, or as the next run starts.
// - Power nodes send only a change, so time is judged on its own ticks from
//   the last reading. Its state is kept in its context across a restart.

import type {TraceEntry} from "./bounded-trace";
import type {Alert, AlertSeverity} from "./device-health-policy";

export interface ApplianceConfig {
  id: string;
  name: string;
  area: string;
  startWatts: number;
  startMinutes: number;
  idleWatts: number;
  idleMinutes: number;
  // Minutes until a finished alert clears by itself; 0: only by acknowledging or the next run.
  clearAfterMinutes: number;
  severity: AlertSeverity;
}

export type AppliancePhase = "idle" | "starting" | "running" | "finishing";

export interface ApplianceState {
  phase: AppliancePhase;
  // When the current phase began (ms).
  since: number | null;
  watts: number | null;
  // When the current run started (ms), for its message.
  runStarted: number | null;
  raised: {since: string; at: number} | null;
}

export type ApplianceEvent = {kind: "power"; watts: number} | {kind: "tick"} | {kind: "acknowledge"};

function number(value: unknown, fallback: number, label: string, min: number, max: number): number {
  const text = String(value ?? "").trim();
  const result = text === "" ? fallback : Number(text);
  if (!Number.isFinite(result) || result < min || result > max) throw new Error(`${label} must be ${min} to ${max}`);
  return result;
}

export function normaliseApplianceConfig(raw: Record<string, unknown>, nodeId: string): ApplianceConfig {
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) throw new Error("give it a Name, such as Dishwasher: it titles its alert");
  const startWatts = number(raw.startWatts, 10, "Start watts", 0.1, 100_000);
  const idleWatts = number(raw.idleWatts, 5, "Idle watts", 0, 100_000);
  if (idleWatts > startWatts) throw new Error("Idle watts must be at most the Start watts");
  const severity = raw.severity === undefined || raw.severity === "" ? "info" : raw.severity;
  if (severity !== "info" && severity !== "warning" && severity !== "urgent") throw new Error("Severity must be info, warning or urgent");
  return {
    id: `appliance-finished:${nodeId}`,
    name,
    area: typeof raw.area === "string" ? raw.area.trim() : "",
    startWatts,
    startMinutes: number(raw.startMinutes, 2, "Start minutes", 0, 720),
    idleWatts,
    idleMinutes: number(raw.idleMinutes, 5, "Idle minutes", 0, 720),
    clearAfterMinutes: number(raw.clearAfterMinutes, 60, "Clear after", 0, 10_080),
    severity
  };
}

export function transitionAppliance(saved: Partial<ApplianceState> | undefined, event: ApplianceEvent, config: ApplianceConfig, now: Date) {
  const phases: AppliancePhase[] = ["idle", "starting", "running", "finishing"];
  const state: ApplianceState = {
    phase: phases.includes(saved?.phase as AppliancePhase) ? saved!.phase as AppliancePhase : "idle",
    since: typeof saved?.since === "number" ? saved.since : null,
    watts: typeof saved?.watts === "number" ? saved.watts : null,
    runStarted: typeof saved?.runStarted === "number" ? saved.runStarted : null,
    raised: saved?.raised && typeof saved.raised.at === "number" ? {...saved.raised} : null
  };
  const at = now.getTime();
  const alerts: Alert[] = [];
  const traces: TraceEntry[] = [];
  const trace = (kind: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) =>
    traces.push({event: kind, outcome, reason, details});
  const area = config.area || null;
  const title = `${config.name} finished`;
  const enter = (phase: AppliancePhase) => {
    state.phase = phase;
    state.since = at;
    trace("phase", phase, null, {watts: state.watts});
  };
  const clear = (why: string) => {
    if (!state.raised) return;
    alerts.push({kind: "cleared", id: config.id, severity: config.severity, title, message: why, area, since: state.raised.since, source: "appliance-finished"});
    state.raised = null;
    trace("alert", "cleared", why);
  };

  if (event.kind === "power") state.watts = event.watts;
  if (event.kind === "acknowledge") clear(`${config.name}: acknowledged`);

  // Step through the phases while time or the last reading moves it on.
  for (let step = 0; step < 4; step += 1) {
    const watts = state.watts;
    if (watts === null) break;
    const held = (minutes: number) => state.since !== null && at - state.since >= minutes * 60_000;
    const before = state.phase;
    if (state.phase === "idle") {
      if (watts >= config.startWatts) enter("starting");
    } else if (state.phase === "starting") {
      if (watts < config.startWatts) enter("idle");
      else if (held(config.startMinutes)) {
        state.runStarted = state.since;
        enter("running");
        // A new run: the last one's alert is done with.
        clear(`${config.name} started again`);
      }
    } else if (state.phase === "running") {
      if (watts < config.idleWatts) enter("finishing");
    } else if (state.phase === "finishing") {
      if (watts >= config.idleWatts) {
        // A dip mid-cycle: still running.
        state.phase = "running";
        trace("phase", "running", "dip", {watts});
      } else if (held(config.idleMinutes)) {
        const minutes = state.runStarted !== null ? Math.round((state.since! - state.runStarted) / 60_000) : null;
        enter("idle");
        state.raised = {since: now.toISOString(), at};
        alerts.push({kind: "raised", id: config.id, severity: config.severity, title,
          message: minutes !== null ? `${config.name} has finished, after ${minutes} minute${minutes === 1 ? "" : "s"}` : `${config.name} has finished`,
          area, since: state.raised.since, source: "appliance-finished"});
        trace("alert", "raised", null, {minutes});
        state.runStarted = null;
      }
    }
    if (state.phase === before) break;
  }

  if (state.raised && config.clearAfterMinutes > 0 && at - state.raised.at >= config.clearAfterMinutes * 60_000) {
    clear(`${config.name}: cleared after ${config.clearAfterMinutes} minutes`);
  }
  return {state, alerts, traces};
}

export function applianceStatus(state: ApplianceState): {fill: "green" | "yellow" | "grey" | "blue"; text: string} {
  const watts = state.watts === null ? "" : ` · ${state.watts} W`;
  if (state.raised) return {fill: "yellow", text: `finished${watts}`};
  if (state.watts === null) return {fill: "grey", text: "waiting for its power"};
  if (state.phase === "running" || state.phase === "finishing") return {fill: "blue", text: `running${watts}`};
  if (state.phase === "starting") return {fill: "blue", text: `starting${watts}`};
  return {fill: "green", text: `idle${watts}`};
}
