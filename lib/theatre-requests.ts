"use strict";

// The theatre contract's own decisions, apart from MQTT and Home Assistant
// (theatre-state-contract.ts publishes them), as the room's decisions are
// apart from room-publishing.ts: which activity request to pass on, under
// which generation, and what the activity controller's snapshots mean for
// the request in hand and the operational SLO.

import type {TheatreTarget} from "./theatre-profiles";
import type {TheatreMetrics, TheatreSnapshot} from "./theatre-state";
import {evaluateTheatreSlo, type TheatreSloAssessment, type TheatreSloConfig, type TheatreSloState} from "./theatre-slo";
import {REQUEST_ID} from "./topic-names";

export interface ContractRequest {
  requestId: string;
  generation: number;
  activity: string;
  requestedAt: string;
}

export interface TheatreRequestState {
  // The latest generation the activity controller published: older
  // snapshots are stale.
  generation: number;
  // The latest generation proposed for a request. The controller owns
  // generations: a repeat takes none, so a proposal isn't one it published.
  proposed: number;
  // A request passed on with its state published ahead of the controller,
  // until the controller answers it or publishes its generation: meanwhile a
  // snapshot from before the proposal is stale.
  awaiting: string | null;
  lastRequest: ContractRequest | null;
  slo: TheatreSloState;
}

// The activity controller's published state, as the contract reads it: the
// same snapshot, but with targets, failure, degraded entries and metrics
// taken as they arrive rather than in the controller's exact shapes.
export type TheatreStateSnapshot =
  Omit<TheatreSnapshot, "availability" | "targets" | "failure" | "degraded" | "metrics" | "recovered" | "activities"> & {
    availability: string;
    // Absent: not recovered.
    recovered?: boolean;
    // Absent: not known (a snapshot a flow built).
    activities?: Record<string, unknown>;
    targets: Partial<Record<TheatreTarget, Record<string, unknown> | null>>;
    failure: Record<string, unknown> | null;
    degraded: Array<Record<string, unknown>>;
    metrics?: TheatreMetrics;
  };

export function createTheatreRequestState(saved: Partial<TheatreRequestState> = {}): TheatreRequestState {
  const lastRequest = saved.lastRequest && typeof saved.lastRequest === "object"
    ? {...saved.lastRequest}
    : null;
  const generation = Number.isInteger(saved.generation) && (saved.generation ?? -1) >= 0
    ? saved.generation!
    : 0;
  return {
    generation,
    proposed: Number.isInteger(saved.proposed) && saved.proposed! >= generation ? saved.proposed! : generation,
    awaiting: typeof saved.awaiting === "string" ? saved.awaiting : null,
    lastRequest,
    slo: {
      samples: Array.isArray(saved.slo?.samples) ? saved.slo.samples.map((sample) => ({...sample})) : []
    }
  };
}

// An activity request: a new one is proposed the next generation; the same
// request again is passed on as it was. repeat: it asks for the activity
// last asked for, which the controller answers without sending anything
// again. One with a requestId it can't take is rejected, with why (a code
// and words); one without a valid requestId is an error.
export function takeTheatreRequest(
  state: TheatreRequestState,
  request: {requestId?: unknown; activity?: unknown; requestedAt?: unknown},
  activities: string[],
  now: Date
): "accepted" | "repeat" | "duplicate" | {rejected: string; words: string} {
  const requestId = String(request.requestId || "");
  const activity = String(request.activity || "");
  if (!REQUEST_ID.test(requestId)) throw new Error("requestId is invalid");
  if (!activities.includes(activity)) return {rejected: "unknown-activity", words: `${JSON.stringify(activity)} isn't one of its activities`};
  const requestedAt = request.requestedAt === undefined ? now.toISOString() : String(request.requestedAt);
  if (!Number.isFinite(Date.parse(requestedAt))) return {rejected: "invalid-requested-at", words: "its requestedAt must be an ISO timestamp"};
  if (state.lastRequest?.requestId === requestId) {
    if (state.lastRequest.activity !== activity) return {rejected: "request-conflict", words: "its requestId was used for another activity"};
    return "duplicate";
  }
  const repeat = state.lastRequest?.activity === activity;
  state.proposed = Math.max(state.proposed, state.generation) + 1;
  state.lastRequest = {requestId, generation: state.proposed, activity, requestedAt};
  if (!repeat) state.awaiting = requestId;
  return repeat ? "repeat" : "accepted";
}

// The controller has answered a request: one awaited is awaited no more.
export function takeTheatreAnswer(state: TheatreRequestState, requestId: string): void {
  if (state.awaiting === requestId) state.awaiting = null;
}

// The activity controller's snapshot, checked for the fields the contract
// relies on.
export function asTheatreSnapshot(value: unknown): TheatreStateSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("theatre state must be an object");
  }
  const event = value as Partial<TheatreStateSnapshot>;
  if (event.kind !== "state") throw new Error("theatre state kind must be state");
  if (!Number.isInteger(event.generation) || (event.generation ?? -1) < 0) {
    throw new Error("theatre state generation must be a non-negative integer");
  }
  if (typeof event.currentActivity !== "string" || typeof event.phase !== "string" ||
    typeof event.availability !== "string") {
    throw new Error("theatre state must define currentActivity, phase and availability");
  }
  if (!event.targets || typeof event.targets !== "object" || Array.isArray(event.targets)) {
    throw new Error("theatre state targets must be an object");
  }
  return event as TheatreStateSnapshot;
}

// A snapshot older than the request in hand is stale; a current one
// becomes the request in hand and a sample for the SLO, whose assessment
// it returns.
export function takeTheatreSnapshot(
  state: TheatreRequestState,
  event: TheatreStateSnapshot,
  sloConfig: TheatreSloConfig,
  now: Date
): TheatreSloAssessment | null {
  if (event.generation < state.generation || (state.awaiting !== null && event.generation < state.proposed)) return null;
  state.generation = event.generation;
  if (event.generation >= state.proposed) state.awaiting = null;
  if (event.requestId && event.desiredActivity) {
    state.lastRequest = {
      requestId: event.requestId,
      generation: event.generation,
      activity: event.desiredActivity,
      requestedAt: event.requestedAt || event.transitionStartedAt || now.toISOString()
    };
  }
  const slo = evaluateTheatreSlo(state.slo, event, sloConfig, now);
  state.slo = slo.state;
  return slo.assessment;
}
