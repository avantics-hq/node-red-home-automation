"use strict";

// The request loop every owned target runs: send a request, confirm it from
// a fresh reading of the device (never from a cached or older one), poll
// while waiting, retry a bounded number of times, and otherwise fail
// visibly; a newer generation supersedes an older one; a change seen once
// the target is ready is someone else's, reported and never fought.
//
// Pure, and with no device knowledge: a controller keeps the slot in its
// own state (the field names are the ones its saved state already has, so
// a node restarted mid-request carries on), says what its readings mean,
// and passes in how to send an operation. Its own phases, failure record
// and traces stay its own.

// How long it waits, how often it reads back, and how often it tries.
export interface RequestTiming {
  // From sending an operation to giving up on its confirmation.
  confirmationTimeoutMs: number;
  // Between read-backs while confirming.
  pollMs: number;
  // Sends of the changing operation, the first included.
  maxAttempts: number;
}

// The operation in flight: what was sent, which attempt, when it's given
// up on, and when it's next read back.
export interface Pending<Op extends string = string> {
  operation: Op;
  attempt: number;
  deadlineAt: number;
  nextAt: number;
  // Since when fresh readings have satisfied it, while they still do (settledReading).
  satisfiedSince?: number | null;
}

// What a controller keeps of its request loop.
export interface RequestSlot<Op extends string = string> {
  pending: Pending<Op> | null;
  // The highest attempt sent for this request (its metrics).
  lastAttempt: number;
}

// What happened, for the controller to act on: its phase, failure record and traces.
export type RequestOutcome<Op extends string = string> =
  | {kind: "sent"; operation: Op; attempt: number}
  | {kind: "polled"; operation: Op; attempt: number}
  | {kind: "confirming"}
  | {kind: "retry"; operation: Op; attempt: number}
  | {kind: "failed"; operation: Op; reason: string}
  | {kind: "waiting"};

// Sends an operation (publish), and waits for its confirmation.
export function sendOperation<Op extends string>(slot: RequestSlot<Op>, operation: Op, attempt: number, nowMs: number, timing: RequestTiming,
  publish: (operation: Op, attempt: number) => void): RequestOutcome<Op> {
  publish(operation, attempt);
  slot.pending = {operation, attempt, deadlineAt: nowMs + timing.confirmationTimeoutMs, nextAt: nowMs + timing.pollMs};
  slot.lastAttempt = Math.max(slot.lastAttempt, attempt);
  return {kind: "sent", operation, attempt};
}

// Once the deadline passes: sent again (retryable operations, up to
// maxAttempts), else failed.
function overdue<Op extends string>(slot: RequestSlot<Op>, pending: Pending<Op>, nowMs: number, timing: RequestTiming, retryable: (operation: Op) => boolean,
  publish: (operation: Op, attempt: number) => void, reason: string): RequestOutcome<Op> {
  if (retryable(pending.operation) && pending.attempt < timing.maxAttempts) {
    sendOperation(slot, pending.operation, pending.attempt + 1, nowMs, timing, publish);
    return {kind: "retry", operation: pending.operation, attempt: pending.attempt + 1};
  }
  slot.pending = null;
  return {kind: "failed", operation: pending.operation, reason};
}

// Its timer: past the deadline, retry or fail; past the next read-back, read
// back (readBack: how to read the device); else wait.
export function tickRequest<Op extends string>(slot: RequestSlot<Op>, nowMs: number, timing: RequestTiming, retryable: (operation: Op) => boolean,
  publish: (operation: Op, attempt: number) => void, readBack: (attempt: number) => void): RequestOutcome<Op> {
  const pending = slot.pending;
  if (!pending) return {kind: "waiting"};
  if (nowMs >= pending.deadlineAt) return overdue(slot, pending, nowMs, timing, retryable, publish, "confirmation-timeout");
  if (nowMs >= pending.nextAt) {
    readBack(pending.attempt);
    pending.nextAt = nowMs + timing.pollMs;
    return {kind: "polled", operation: pending.operation, attempt: pending.attempt};
  }
  return {kind: "waiting"};
}

// The transport's answer to a send: accepted, so read back now; refused,
// so retry or fail with its reason.
export function commandResult<Op extends string>(slot: RequestSlot<Op>, ok: boolean, reason: string, nowMs: number, timing: RequestTiming,
  retryable: (operation: Op) => boolean, publish: (operation: Op, attempt: number) => void): RequestOutcome<Op> {
  const pending = slot.pending;
  if (!pending) return {kind: "waiting"};
  if (ok) {
    pending.nextAt = nowMs;
    return {kind: "confirming"};
  }
  if (retryable(pending.operation) && pending.attempt < timing.maxAttempts) {
    sendOperation(slot, pending.operation, pending.attempt + 1, nowMs, timing, publish);
    return {kind: "retry", operation: pending.operation, attempt: pending.attempt + 1};
  }
  slot.pending = null;
  return {kind: "failed", operation: pending.operation, reason};
}

// Whether a reading can confirm anything: taken at or after the request
// (one from before, such as a cached state, can't), and not older than the
// last reading kept (out of order).
export type Freshness = "fresh" | "before-request" | "out-of-order";

export function readingFreshness(observedMs: number, requestedAtMs: number, lastObservedMs: number | null): Freshness {
  if (observedMs < requestedAtMs) return "before-request";
  if (lastObservedMs !== null && observedMs < lastObservedMs) return "out-of-order";
  return "fresh";
}

// Whether a fresh reading settles the request: it satisfies it, and readings
// have satisfied it for at least settleMs (0: at once). One that doesn't
// starts the wait again, so a target that takes the values and then drops
// them is never confirmed. Pass what it returns to judgeReading as satisfied.
export function settledReading<Op extends string>(slot: RequestSlot<Op>, satisfied: boolean, nowMs: number, settleMs: number): boolean {
  const pending = slot.pending;
  if (!pending) return satisfied;
  if (!satisfied) {
    pending.satisfiedSince = null;
    return false;
  }
  const since = pending.satisfiedSince ?? nowMs;
  pending.satisfiedSince = since;
  return nowMs - since >= settleMs;
}

// A fresh reading against the request: it satisfies it (confirmed); or it
// doesn't, and the target was ready or is held as someone else's (a manual
// change: reported, not fought); or it doesn't yet (still confirming).
export type ReadingOutcome = "confirmed" | "manual-change" | "still-manual" | "not-yet";

export function judgeReading<Op extends string>(slot: RequestSlot<Op>, satisfied: boolean, wasReady: boolean, heldManual: boolean): ReadingOutcome {
  if (satisfied) {
    slot.pending = null;
    return "confirmed";
  }
  if (wasReady) {
    slot.pending = null;
    return "manual-change";
  }
  if (heldManual) {
    slot.pending = null;
    return "still-manual";
  }
  return "not-yet";
}

// A request arriving against the one in hand, by generation: older is
// stale; the same is a duplicate (same request) or a conflict; newer
// supersedes it, unless it repeats it. repeats: the caller's judgement that
// a newer request asks for what the one in hand does, while that one can
// still answer it (it hasn't failed, and isn't held as someone else's); a
// repeat takes the answer of the one in hand, and nothing is sent again.
export type RequestArrival = "stale" | "duplicate" | "conflict" | "supersedes" | "repeats" | "first";

export function requestArrival(current: {generation: number; requestId: string} | null, generation: number, requestId: string, same: boolean,
  repeats = false): RequestArrival {
  if (!current) return "first";
  if (generation < current.generation) return "stale";
  if (generation === current.generation) return current.requestId === requestId && same ? "duplicate" : "conflict";
  return repeats ? "repeats" : "supersedes";
}

// What a controller says of a request, in the one shape every controller
// shares (msg.answer): accepted while it's in progress; then, once, done,
// superseded, failed or rejected. A repeat gets the answer of the request
// it repeats. reason: a short code, or null; generation: the controller's,
// or null when it never took the request.
export type AnswerOutcome = "accepted" | "done" | "superseded" | "failed" | "rejected";

export interface RequestAnswer {
  requestId: string;
  outcome: AnswerOutcome;
  reason: string | null;
  generation: number | null;
  at: string;
}

// Whether an outcome is the request's last word.
export function isFinal(outcome: AnswerOutcome): boolean {
  return outcome !== "accepted";
}

export function requestAnswer(requestId: string, outcome: AnswerOutcome, reason: string | null, generation: number | null, at: string): RequestAnswer {
  return {requestId, outcome, reason, generation, at};
}

// The most repeats the request in hand holds; another is rejected
// (join-limit).
export const JOINED_MAX = 8;

// What a controller keeps of the request in hand to answer it: its final
// answer, given once (null until then; absent: none is owed, as for one the
// controller took up itself), and its repeats (requestIds) still waiting.
// generation: null for a controller that has none (a room).
export interface AnsweredRequest<Generation extends number | null = number> {
  requestId: string;
  generation: Generation;
  answer?: {outcome: AnswerOutcome; reason: string | null} | null;
  joined?: string[];
}

// The repeats saved with a request: request IDs, at most JOINED_MAX.
export function savedJoined(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string").slice(0, JOINED_MAX) : undefined;
}

// The final answers the request in hand owes, given now: its own, once, and
// its repeats', which wait no more.
export function settleRequest(request: AnsweredRequest<number | null>, outcome: AnswerOutcome, reason: string | null, at: string): RequestAnswer[] {
  const answers: RequestAnswer[] = [];
  if (request.answer === null) {
    request.answer = {outcome, reason};
    answers.push(requestAnswer(request.requestId, outcome, reason, request.generation, at));
  }
  for (const requestId of request.joined ?? []) answers.push(requestAnswer(requestId, outcome, reason, request.generation, at));
  request.joined = [];
  return answers;
}

// A repeat in progress waits on the request in hand: joined, already
// waiting (said again), or full (JOINED_MAX wait).
export function joinRequest(request: AnsweredRequest<number | null>, requestId: string): "joined" | "waiting" | "full" {
  const joined = request.joined ?? [];
  if (joined.includes(requestId)) return "waiting";
  if (joined.length >= JOINED_MAX) return "full";
  request.joined = [...joined, requestId];
  return "joined";
}

// The request in hand's answer as it stands, by the controller's phase: done
// while ready (with the reason its own done had, else readyReason); else its
// final answer, once given; else failed, while failed (failureReason) or
// held as someone else's; else accepted.
export function answerSoFar(request: AnsweredRequest, phase: string, readyReason: string | null,
  failureReason: string | null): {outcome: AnswerOutcome; reason: string | null} {
  if (phase === "ready") return {outcome: "done", reason: request.answer?.outcome === "done" ? request.answer.reason : readyReason};
  if (request.answer) return request.answer;
  if (phase === "failed") return {outcome: "failed", reason: failureReason};
  if (phase === "manual_override") return {outcome: "failed", reason: "manual_override"};
  return {outcome: "accepted", reason: null};
}

// Whether a Last request showing `shown` takes this answer: the newest
// request's. A final answer for an older request (superseded, as a newer one
// is taken) doesn't replace it.
export function showsAnswer(shown: string | null, answer: RequestAnswer): boolean {
  return !(answer.outcome === "superseded" && shown !== null && shown !== answer.requestId);
}

// A new request taken: the loop starts again.
export function resetRequest<Op extends string>(slot: RequestSlot<Op>): void {
  slot.pending = null;
  slot.lastAttempt = 0;
}

// When its timer should next wake for the operation in flight: the next
// read-back or the deadline, whichever comes first.
export function requestWakeAt(slot: RequestSlot): number | null {
  return slot.pending ? Math.min(slot.pending.nextAt, slot.pending.deadlineAt) : null;
}
