"use strict";

import {commandResult, judgeReading, readingFreshness, requestArrival, resetRequest, sendOperation, tickRequest, type RequestOutcome} from "./request-core";
import {isProbe, targetObservation, type TargetObservationOutput} from "./target-observation";
import {ADOPTED_MISMATCH, adoptableRefresh, isAdopted, readsOnly, savedAdoptedGeneration, adoptionReason, carryOn, answersRequest, savedCarried, type Carried} from "./adopted-request";
import type {TraceEntry} from "./bounded-trace";
import {numberSetting} from "./settings";

import {boundObservedAt, isOutOfOrder, parseObservedAt} from "./observation-time";
import {asTargetStatus, targetStateEvent, type TargetStateEvent} from "./target-state";

export type BacklightingPower = "on" | "off";

const POWERS: Record<BacklightingPower, true> = {on: true, off: true};

export interface BacklightingConfig {
  pollMs: number;
  confirmationTimeoutMs: number;
  maxAttempts: number;
}

export interface BacklightingDesired {
  requestId: string;
  generation: number;
  power: BacklightingPower;
  requestedAt: string;
}

export interface BacklightingObservation {
  power: BacklightingPower;
  observedAt: string;
}

export type BacklightingOperation = "set_power" | "observe";

export interface BacklightingPending {
  operation: BacklightingOperation;
  attempt: number;
  deadlineAt: number;
  nextAt: number;
}

export interface BacklightingFailure {
  operation: "set_power" | "observe";
  reason: string;
  occurredAt: string;
}

export interface BacklightingState {
  desired: BacklightingDesired | null;
  generation: number;
  phase: string;
  observed: BacklightingObservation | null;
  pending: BacklightingPending | null;
  failure: BacklightingFailure | null;
  blockedGeneration: number | null;
  classification: "manual_override" | null;
  lastAttempt: number;
  // The generation adopted from a refresh (see adopted-request.ts).
  adoptedGeneration: number | null;
  // The generation a request carried on from (see carryOn).
  carried?: Carried | null;
  // Reading the backlight for the theatre's recovery probe, with no request
  // of its own (see target-observation.ts).
  probing?: boolean;
}

export type BacklightingEvent =
  | {
    kind: "intent";
    requestId: string;
    generation: number;
    power: BacklightingPower;
    requestedAt?: string;
  }
  | {
    kind: "observed";
    generation: number;
    power: BacklightingPower;
    observedAt: string;
  }
  | {kind: "command_result"; generation: number; ok: boolean; reason?: string}
  | {kind: "tick"; generation: number}
  | {kind: "startup"}
  // From the theatre activity controller, with the activity's wanted values.
  | {kind: "refresh"; requestId?: string | null; generation?: number; power?: string};

export interface BacklightingMessage {
  backlighting?: BacklightingEvent;
}

export interface BacklightingCommand {
  operation: "set_power" | "observe";
  // Null, with generation 0 and no power, for the recovery probe's observe.
  requestId: string | null;
  generation: number;
  power: BacklightingPower | null;
  attempt: number;
}

export interface BacklightingOutputEvent {
  theatre: TargetStateEvent<"backlighting", {
    power: BacklightingPower;
    observedPower: BacklightingPower | null;
    recovery: Record<string, unknown>;
    metrics: {attempts: number; retries: number; fallbackUsed: boolean};
  }, BacklightingFailure>;
}

export function normaliseBacklightingConfig(config: Partial<BacklightingConfig> = {}): BacklightingConfig {
  return {
    pollMs: Math.max(250, numberSetting(config.pollMs, "poll interval", 2000)),
    confirmationTimeoutMs: Math.max(1000, numberSetting(config.confirmationTimeoutMs, "confirmation timeout", 15000)),
    maxAttempts: Math.max(1, Math.floor(numberSetting(config.maxAttempts, "max attempts", 2)))
  };
}

function initialState(saved: Partial<BacklightingState> = {}): BacklightingState {
  return {
    desired: saved.desired && typeof saved.desired === "object" ? {...saved.desired} : null,
    generation: Number.isInteger(saved.generation) && (saved.generation ?? -1) >= 0 ? saved.generation! : 0,
    phase: typeof saved.phase === "string" ? saved.phase : "idle",
    observed: saved.observed && typeof saved.observed === "object" ? {...saved.observed} : null,
    pending: saved.pending && typeof saved.pending === "object" ? {...saved.pending} : null,
    failure: saved.failure && typeof saved.failure === "object" ? {...saved.failure} : null,
    blockedGeneration: Number.isInteger(saved.blockedGeneration) ? saved.blockedGeneration! : null,
    classification: saved.classification === "manual_override" ? "manual_override" : null,
    lastAttempt: Number.isInteger(saved.lastAttempt) && (saved.lastAttempt ?? -1) >= 0
      ? saved.lastAttempt!
      : 0,
    adoptedGeneration: savedAdoptedGeneration(saved),
    carried: savedCarried(saved),
    probing: saved.probing === true
  };
}

function commandFor(
  state: BacklightingState,
  operation: "set_power" | "observe",
  attempt: number
): BacklightingCommand {
  if (!state.desired) throw new Error("backlighting command requires desired state");
  return {
    operation,
    requestId: state.desired.requestId,
    generation: state.generation,
    power: state.desired.power,
    attempt
  };
}

function statusFor(state: BacklightingState) {
  return {
    phase: state.phase,
    text: `${state.desired?.power || "none"}: ${state.phase}`
  };
}

export function transitionBacklighting(
  saved: Partial<BacklightingState> | undefined,
  msg: BacklightingMessage,
  suppliedConfig: Partial<BacklightingConfig> = {},
  nowValue: Date | string | number = new Date()
) {
  const config = normaliseBacklightingConfig(suppliedConfig);
  const now = nowValue instanceof Date ? nowValue : new Date(nowValue);
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) throw new Error("now must be a valid date");

  const state = initialState(saved);
  const event = msg?.backlighting;
  const commands: BacklightingCommand[] = [];
  const events: BacklightingOutputEvent[] = [];
  // Its answer to the theatre's recovery probe, for output 2 as the events.
  const observations: TargetObservationOutput[] = [];
  const traces: TraceEntry[] = [];

  if (!event || typeof event.kind !== "string") throw new Error("msg.backlighting.kind is required");

  function trace(name: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) {
    traces.push({event: name, outcome, reason, details});
  }

  function fail(operation: "set_power" | "observe", reason: string) {
    state.pending = null;
    state.phase = "failed";
    state.blockedGeneration = state.generation;
    state.failure = {operation, reason, occurredAt: now.toISOString()};
    trace("backlighting", "failed", reason, {operation, power: state.desired?.power ?? null});
  }

  // The request loop (lib/request-core.ts): sending, reading back, retrying
  // the power change, or failing; this controller keeps its phases and traces.
  const publish = (operation: BacklightingOperation, attempt: number) => { commands.push(commandFor(state, operation, attempt)); };
  const retryable = (operation: BacklightingOperation) => operation === "set_power";

  function sent(operation: BacklightingOperation, attempt: number) {
    state.phase = operation === "set_power" ? "transitioning" : "confirming";
    trace("command", "emitted", null, {operation, power: state.desired?.power, attempt});
  }

  function issue(operation: BacklightingOperation, attempt: number) {
    sendOperation(state, operation, attempt, nowMs, config, publish);
    sent(operation, attempt);
  }

  // A retry or a failure from the loop, as this controller says it.
  function settleOutcome(outcome: RequestOutcome<BacklightingOperation>) {
    if (outcome.kind === "retry") sent(outcome.operation, outcome.attempt);
    else if (outcome.kind === "failed") fail(outcome.operation, outcome.reason);
  }

  function acceptIntent(intent: Extract<BacklightingEvent, {kind: "intent"}>) {
    if (typeof intent.requestId !== "string" || !intent.requestId) {
      throw new Error("backlighting requestId is required");
    }
    if (!Number.isInteger(intent.generation) || intent.generation < 1) {
      throw new Error("backlighting generation must be a positive integer");
    }
    if (!Object.hasOwn(POWERS, intent.power)) throw new Error("unknown backlighting power");
    const requestedAt = intent.requestedAt || now.toISOString();
    if (!Number.isFinite(Date.parse(requestedAt))) throw new Error("backlighting requestedAt must be an ISO timestamp");
    const arrival = intent.generation < state.generation ? "stale"
      : requestArrival(state.desired, intent.generation, intent.requestId, state.desired?.power === intent.power);
    if (arrival === "stale") {
      trace("intent", "ignored", "stale-generation");
      return;
    }
    if (arrival === "duplicate" || arrival === "conflict") {
      trace("intent", arrival === "duplicate" ? "duplicate" : "rejected", arrival === "duplicate" ? null : "generation-conflict");
      return;
    }
    state.desired = {
      requestId: intent.requestId,
      generation: intent.generation,
      power: intent.power,
      requestedAt
    };
    state.generation = intent.generation;
    state.observed = null;
    resetRequest(state);
    state.failure = null;
    state.blockedGeneration = null;
    state.classification = null;
    issue("set_power", 1);
    trace("intent", "accepted", null, {power: intent.power, generation: intent.generation});
  }

  function acceptObservation(observation: Extract<BacklightingEvent, {kind: "observed"}>) {
    if (!state.desired && state.probing) {
      // The probe's answer, whatever generation the transport echoes.
      if (!Object.hasOwn(POWERS, observation.power)) throw new Error("unknown observed backlighting power");
      const parsedAt = parseObservedAt(observation.observedAt);
      if (parsedAt === null || typeof observation.observedAt !== "string") {
        throw new Error("backlighting observedAt must be an ISO timestamp");
      }
      const observedAt = boundObservedAt(observation.observedAt, parsedAt, nowMs).observedAt;
      state.observed = {power: observation.power, observedAt};
      state.probing = false;
      observations.push(targetObservation("backlighting", observedAt, {power: observation.power}));
      trace("probe", "answered", null, {power: observation.power});
      return;
    }
    if (!Number.isInteger(observation.generation) || observation.generation < 1) {
      throw new Error("backlighting observation generation must be a positive integer");
    }
    if (!Object.hasOwn(POWERS, observation.power)) throw new Error("unknown observed backlighting power");
    const parsedAt = parseObservedAt(observation.observedAt);
    if (parsedAt === null || typeof observation.observedAt !== "string") {
      throw new Error("backlighting observedAt must be an ISO timestamp");
    }
    if (!state.desired || !answersRequest(state.carried, state.generation, observation.generation)) {
      trace("observation", "ignored", "stale-generation");
      return;
    }
    const bounded = boundObservedAt(observation.observedAt, parsedAt, nowMs);
    if (bounded.skewed) trace("observation", "adjusted", "clock-skew", {reported: observation.observedAt, usedAt: bounded.observedAt});
    // A reading from before the request (a cached state) can't confirm it.
    if (readingFreshness(bounded.ms, Date.parse(state.desired.requestedAt), null) === "before-request") {
      trace("observation", "ignored", "stale-observation");
      return;
    }
    if (isOutOfOrder(bounded.ms, state.observed?.observedAt, nowMs)) {
      trace("observation", "ignored", "out-of-order");
      return;
    }
    const wasReady = state.phase === "ready" && !state.pending;
    state.observed = {power: observation.power, observedAt: bounded.observedAt};
    // A change seen after ready, or an adopted request the device doesn't
    // match: someone else's, and never corrected.
    const judged = judgeReading(state, observation.power === state.desired.power, wasReady || isAdopted(state), state.classification === "manual_override");
    if (judged === "confirmed") {
      state.failure = null;
      state.blockedGeneration = null;
      state.classification = null;
      state.phase = "ready";
      trace("observation", "ready", null, {power: observation.power});
    } else if (judged === "manual-change") {
      state.classification = "manual_override";
      state.phase = "manual_override";
      trace("observation", "manual_override", wasReady ? null : ADOPTED_MISMATCH, {
        expected: state.desired.power,
        observed: observation.power
      });
    } else if (judged === "still-manual") {
      state.phase = "manual_override";
    } else {
      state.phase = "confirming";
      trace("observation", "accepted", "power-mismatch", {
        expected: state.desired.power,
        observed: observation.power
      });
    }
  }

  // A refresh with the activity's wanted values, reaching a node with
  // nothing desired (it started with nothing saved): adopt them, and observe
  // below as at startup (see adopted-request.ts).
  let answerWithReading = false;
  const adoptable = event.kind === "refresh" ? adoptableRefresh(event, state) : null;
  // The same wanted values as the work in hand: carry on under the new
  // request rather than adopting it read-only (see carryOn).
  const carried = event.kind === "refresh" && carryOn(state, adoptable, event.power === state.desired?.power,
    state.classification === "manual_override" || state.phase === "failed" || state.blockedGeneration === state.desired?.generation);
  if (carried) trace("refresh", "continued", "same-request", {generation: state.generation});
  if (!carried && adoptable && event.kind === "refresh" && typeof event.power === "string" && Object.hasOwn(POWERS, event.power)) {
    const reason = adoptionReason(state.desired);
    // Replacing a request the theatre already counts as ready, it answers
    // from its reading, not with an interim state the theatre would take as
    // drift.
    answerWithReading = reason === "newer-generation";
    // A request it replaces takes its classification and failure with it.
    state.failure = null;
    state.blockedGeneration = null;
    state.classification = null;
    state.lastAttempt = 0;
    state.desired = {...adoptable, power: event.power as BacklightingPower, requestedAt: now.toISOString()};
    state.generation = adoptable.generation;
    state.adoptedGeneration = adoptable.generation;
    trace("refresh", "adopted", reason, {power: event.power, generation: adoptable.generation});
  }

  if (event.kind === "intent") {
    acceptIntent(event);
  } else if (event.kind === "observed") {
    acceptObservation(event);
  } else if (event.kind === "command_result") {
    if (!state.desired || !answersRequest(state.carried, state.generation, event.generation) || !state.pending) {
      trace("command-result", "ignored", "stale-generation");
    } else {
      const outcome = commandResult(state, event.ok === true, typeof event.reason === "string" && event.reason ? event.reason : "command-failed",
        nowMs, config, retryable, publish);
      if (outcome.kind === "confirming") {
        state.phase = "confirming";
        trace("command-result", "accepted");
      } else {
        settleOutcome(outcome);
      }
    }
  } else if (event.kind === "tick") {
    if (!state.desired || event.generation !== state.generation || !state.pending) {
      trace("tick", "ignored", "stale-generation");
    } else {
      const outcome = tickRequest(state, nowMs, config, retryable, publish, (attempt) => publish("observe", attempt));
      if (outcome.kind === "polled") {
        state.phase = "confirming";
        trace("command", "emitted", null, {operation: "observe", power: state.desired.power});
      } else {
        settleOutcome(outcome);
      }
    }
  } else if (!state.desired && isProbe(event)) {
    // The theatre's recovery probe: read the backlight and say what it shows.
    state.probing = true;
    commands.push({operation: "observe", requestId: null, generation: 0, power: null, attempt: 0});
    trace("probe", "observing");
  } else if (event.kind === "refresh" && state.desired && state.phase === "ready" && !state.pending) {
    // A settled, ready target is re-read without leaving ready, as the
    // display, source and receiver are: its target state follows the
    // reading, which classifies as any reading after ready does.
    commands.push(commandFor(state, "observe", 0));
    answerWithReading = true;
    trace("refresh", "observing", "ready", {power: state.desired.power});
  } else if (event.kind === "startup" || event.kind === "refresh") {
    state.observed = null;
    state.pending = null;
    if (state.desired) {
      if (state.classification === "manual_override") {
        commands.push(commandFor(state, "observe", 0));
        state.pending = null;
        state.phase = "manual_override";
      } else {
        issue("observe", 0);
      }
      trace(event.kind, "observing", null, {power: state.desired.power});
    } else {
      trace(event.kind, "idle");
    }
  } else {
    throw new Error("unknown backlighting event kind");
  }

  // An adopted request only reads the device (see adopted-request.ts).
  const held = readsOnly(state, commands, (command) => command.operation === "observe");
  if (held.mismatch) {
    commands.splice(0, commands.length, ...held.commands);
    state.pending = null;
    state.classification = "manual_override";
    state.phase = "manual_override";
    trace("command", "withheld", ADOPTED_MISMATCH);
  }

  if (state.desired && !answerWithReading) {
    const status = state.phase === "manual_override" ? "transitioning" : asTargetStatus(state.phase, "confirming");
    const theatre = targetStateEvent({
      target: "backlighting",
      requestId: state.desired.requestId,
      generation: state.generation,
      status,
      // Ready is only as fresh as the reading it rests on, as the display's
      // is: a repeated intent or other input with nothing new read must not
      // look like a new reading, or it would answer a theatre refresh.
      observedAt: status === "ready" && state.observed ? state.observed.observedAt : now.toISOString(),
      details: {
        power: state.desired.power,
        observedPower: state.observed?.power ?? null,
        recovery: state.observed ? {power: state.observed.power} : {},
        metrics: {
          attempts: state.lastAttempt,
          retries: Math.max(0, state.lastAttempt - 1),
          fallbackUsed: false
        }
      },
      classification: state.classification,
      failure: state.failure
    });
    events.push({theatre});
  }

  return {state, commands, events, observations, traces, status: statusFor(state)};
}
