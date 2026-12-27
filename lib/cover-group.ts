"use strict";

// Several covers moved as one, such as the left and right of a curtain. A
// group sends each member the same request, under its own request ID, and
// reads back each member's target state. It is ready only when every member
// confirms; once every member has settled with any not ready, it reports
// which did what, rather than claiming the whole move.
//
// A request with the caller's ID is also answered in the shared shape
// (msg.answer): accepted as it goes out, then done when every member is
// done, superseded when a newer request to the group replaced it, else
// failed (partial or none-confirmed), with each member's outcome traced.

import type {TargetStatus} from "./target-state";
import {targetStateEvent, type TargetStateEvent} from "./target-state";
import {requestAnswer, type AnswerOutcome, type RequestAnswer} from "./request-core";
import {jsonSetting} from "./settings";
import {REQUEST_ID} from "./topic-names";

const MEMBER = /^[a-z][a-z0-9_-]*$/;

export function coverGroupMembers(value: unknown): string[] {
  const members = jsonSetting(value, "members", []);
  if (!Array.isArray(members) || members.length < 2) throw new Error("members must be a JSON array of at least two names");
  if (!members.every((name) => typeof name === "string" && MEMBER.test(name))) throw new Error("members must be lowercase identifiers");
  if (new Set(members).size !== members.length) throw new Error("members must be unique");
  return members as string[];
}

// What a member reported: settled once ready, failed, unavailable or held by
// a person.
type MemberOutcome = TargetStatus | "manual_override";

export const DEFAULT_GROUP_DEADLINE_SECONDS = 120;

export interface CoverGroupState {
  request: {
    // The caller's ID, or the group's own (group-<ms>-<generation>).
    requestId: string;
    generation: number;
    payload: unknown;
    // Whether the caller gave its ID, so the request is answered; and its
    // final answer once given.
    answered?: boolean;
    answer?: {outcome: AnswerOutcome; reason: string | null} | null;
    // When members that haven't answered count as not answering (epoch ms).
    deadlineAt: number;
    // Whether the group has given its final answer.
    settled: boolean;
    members: Record<string, {requestId: string; outcome: MemberOutcome; reason: string | null}>;
  } | null;
  generation: number;
}

export type CoverGroupEvent =
  // requestId: the caller's, already checked (coverGroupRequestId).
  | {kind: "request"; payload: unknown; requestId?: string; stopIfMoving?: boolean; respectManual?: boolean; source?: string}
  | {kind: "member"; requestId: string; status: string; classification?: string; reason?: string | null}
  | {kind: "tick"};

export interface CoverGroupCommand {
  topic: string;
  payload: unknown;
  // The member's own ID for this request, which the cover node answers with.
  coverRequestId: string;
  stopIfMoving?: boolean;
  respectManual?: boolean;
  source?: string;
}

const SETTLED: Record<string, true> = {ready: true, failed: true, unavailable: true, manual_override: true};

// The caller's ID, when it is one and leaves room for each member's own
// (<id>:<member>), else null.
export function coverGroupRequestId(value: unknown, members: string[]): string | null {
  return typeof value === "string" && members.every((member) => REQUEST_ID.test(`${value}:${member}`)) ? value : null;
}

export function transitionCoverGroup(
  saved: Partial<CoverGroupState> | undefined,
  event: CoverGroupEvent,
  members: string[],
  now: Date,
  deadlineSeconds = DEFAULT_GROUP_DEADLINE_SECONDS
) {
  const state: CoverGroupState = {
    request: saved?.request ? {...saved.request, settled: saved.request.settled === true, answer: saved.request.answer ?? null, members: {...saved.request.members}} : null,
    generation: Number.isInteger(saved?.generation) ? saved!.generation! : 0
  };
  const commands: CoverGroupCommand[] = [];
  const traces: Array<{event: string; outcome: string; reason: string | null; details: Record<string, unknown>}> = [];
  let changed = false;
  const events: Array<{theatre: TargetStateEvent<"cover", Record<string, unknown>>}> = [];
  // Its answers to the caller, sent after its events, as a cover sends its own.
  const answers: Array<{theatre: {kind: "answer"; target: "cover"}; answer: RequestAnswer}> = [];

  function answerCaller(requestId: string, outcome: AnswerOutcome, reason: string | null, generation: number) {
    answers.push({theatre: {kind: "answer", target: "cover"}, answer: requestAnswer(requestId, outcome, reason, generation, now.toISOString())});
  }

  // The group's answer for its open request, from what its members did.
  function answer(supersededBy: string | null = null) {
    const request = state.request!;
    const outcomes = Object.values(request.members);
    const allReady = outcomes.every(({outcome}) => outcome === "ready");
    const allSettled = outcomes.every(({outcome}) => SETTLED[outcome]);
    const confirmed = Object.entries(request.members).filter(([, member]) => member.outcome === "ready").map(([name]) => name);
    const status: TargetStatus = supersededBy ? "failed" : allReady ? "ready" : allSettled ? "failed" : "transitioning";
    if (status !== "transitioning") request.settled = true;
    const reason = supersededBy ? "superseded" : confirmed.length ? "partial" : "none-confirmed";
    events.push({theatre: targetStateEvent({
      target: "cover" as const,
      requestId: request.requestId,
      generation: request.generation,
      status,
      observedAt: now.toISOString(),
      details: {
        request: request.payload,
        members: Object.fromEntries(Object.entries(request.members).map(([name, member]) => [name, {status: member.outcome, reason: member.reason}])),
        confirmed,
        ...(supersededBy ? {supersededBy} : {})
      },
      failure: status === "failed" ? {reason, confirmed} : null
    })});
    // The caller's final answer, once.
    if (request.answered && !request.answer && status !== "transitioning") {
      const final = supersededBy ? {outcome: "superseded" as const, reason: null} : allReady ? {outcome: "done" as const, reason: null} : {outcome: "failed" as const, reason};
      request.answer = final;
      answerCaller(request.requestId, final.outcome, final.reason, request.generation);
      traces.push({event: "answer", outcome: final.outcome, reason: final.reason, details: {requestId: request.requestId,
        members: Object.fromEntries(Object.entries(request.members).map(([name, member]) => [name, {outcome: member.outcome, reason: member.reason}]))}});
    }
  }

  // Members still silent at the deadline are not answering: the group
  // settles with what it has.
  if (state.request && !state.request.settled && now.getTime() >= state.request.deadlineAt) {
    for (const [name, member] of Object.entries(state.request.members)) {
      if (!SETTLED[member.outcome]) {
        state.request.members[name] = {...member, outcome: "failed", reason: "no-answer"};
        traces.push({event: "member", outcome: "failed", reason: "no-answer", details: {member: name}});
      }
    }
    changed = true;
  }

  if (event.kind === "tick") {
    // Only the deadline, above.
  } else if (event.kind === "request" && event.requestId !== undefined && state.request?.requestId === event.requestId) {
    // The request in hand, sent again under its ID: its answer so far, said
    // again, and nothing sent.
    const request = state.request;
    if (changed) answer();
    const said = request.answer ?? {outcome: "accepted" as const, reason: null};
    if (request.answered) answerCaller(request.requestId, said.outcome, said.reason, request.generation);
    traces.push({event: "request", outcome: "duplicate", reason: null, details: {requestId: request.requestId}});
    changed = false;
  } else if (event.kind === "request") {
    const requestId = event.requestId ?? `group-${now.getTime()}-${state.generation + 1}`;
    if (state.request && !state.request.settled && !changed) {
      // The open request gets its final answer before the new one goes out.
      answer(requestId);
      traces.push({event: "request", outcome: "superseded", reason: null, details: {requestId: state.request.requestId}});
    } else if (changed && state.request) {
      answer();
      changed = false;
    }
    state.generation += 1;
    state.request = {requestId, generation: state.generation, payload: event.payload, deadlineAt: now.getTime() + deadlineSeconds * 1000, settled: false,
      answered: event.requestId !== undefined, answer: null, members: {}};
    for (const member of members) {
      const memberRequestId = `${requestId}:${member}`;
      state.request.members[member] = {requestId: memberRequestId, outcome: "transitioning", reason: null};
      commands.push({
        topic: member,
        payload: event.payload,
        coverRequestId: memberRequestId,
        ...(event.stopIfMoving === true ? {stopIfMoving: true} : {}),
        ...(event.respectManual === true ? {respectManual: true} : {}),
        ...(typeof event.source === "string" && event.source ? {source: event.source} : {})
      });
    }
    changed = true;
    if (event.requestId !== undefined) answerCaller(requestId, "accepted", null, state.generation);
    traces.push({event: "request", outcome: "sent", reason: null, details: {requestId, members}});
  } else {
    const entry = state.request && Object.entries(state.request.members).find(([, member]) => member.requestId === event.requestId);
    if (!entry) {
      traces.push({event: "member", outcome: "ignored", reason: "other-request", details: {requestId: event.requestId}});
    } else {
      const [name, member] = entry;
      const outcome: MemberOutcome = event.classification === "manual_override" ? "manual_override" : event.status as TargetStatus;
      if (member.outcome !== outcome) {
        state.request!.members[name] = {...member, outcome, reason: event.reason ?? null};
        changed = true;
        traces.push({event: "member", outcome, reason: event.reason ?? null, details: {member: name}});
      }
    }
  }

  if (state.request && changed) answer();
  const counts = state.request ? Object.values(state.request.members) : [];
  const ready = counts.filter(({outcome}) => outcome === "ready").length;
  return {
    state,
    commands,
    events,
    answers,
    traces,
    status: {text: state.request ? `${ready}/${counts.length} confirmed` : "idle", ready, total: counts.length}
  };
}
