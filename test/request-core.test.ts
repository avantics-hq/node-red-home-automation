"use strict";

// The shared request loop (lib/request-core.ts), on a made-up target with no
// device: send, confirm from a fresh reading, poll, retry, fail, supersede,
// a manual change, and a restart mid-request.

import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import test from "node:test";
import type {Node} from "node-red";
import {commandResult, judgeReading, readingFreshness, requestArrival, requestWakeAt, resetRequest, sendOperation, tickRequest, type RequestSlot, type RequestTiming, settledReading} from "../lib/request-core";
import {requestTimer} from "../nodes/request-timer";

const timing: RequestTiming = {confirmationTimeoutMs: 5000, pollMs: 1000, maxAttempts: 2};
type Op = "set" | "read";
const retryable = (operation: Op) => operation === "set";

function target() {
  const slot: RequestSlot<Op> = {pending: null, lastAttempt: 0};
  const sent: Array<[Op, number]> = [];
  const publish = (operation: Op, attempt: number) => { sent.push([operation, attempt]); };
  return {slot, sent, publish, read: (attempt: number) => publish("read", attempt)};
}

test("sent, read back on the poll, and confirmed from a fresh reading that satisfies it", () => {
  const t = target();
  assert.deepEqual(sendOperation(t.slot, "set", 1, 0, timing, t.publish), {kind: "sent", operation: "set", attempt: 1});
  assert.deepEqual(t.slot, {pending: {operation: "set", attempt: 1, deadlineAt: 5000, nextAt: 1000}, lastAttempt: 1});
  assert.deepEqual(tickRequest(t.slot, 500, timing, retryable, t.publish, t.read), {kind: "waiting"});
  assert.deepEqual(tickRequest(t.slot, 1000, timing, retryable, t.publish, t.read), {kind: "polled", operation: "set", attempt: 1});
  assert.deepEqual(t.sent, [["set", 1], ["read", 1]]);
  assert.equal(t.slot.pending?.nextAt, 2000);
  // Not yet as wanted: still confirming. Then as wanted: confirmed.
  assert.equal(judgeReading(t.slot, false, false, false), "not-yet");
  assert.ok(t.slot.pending);
  assert.equal(judgeReading(t.slot, true, false, false), "confirmed");
  assert.equal(t.slot.pending, null);
  // The transport accepting a send: read back at once.
  const u = target();
  sendOperation(u.slot, "set", 1, 0, timing, u.publish);
  assert.deepEqual(commandResult(u.slot, true, "", 200, timing, retryable, u.publish), {kind: "confirming"});
  assert.equal(u.slot.pending?.nextAt, 200);
});

test("a reading from before the request (a cached state) or out of order can't confirm it", () => {
  assert.equal(readingFreshness(999, 1000, null), "before-request");
  assert.equal(readingFreshness(1000, 1000, null), "fresh");
  assert.equal(readingFreshness(1500, 1000, 1600), "out-of-order");
  assert.equal(readingFreshness(1700, 1000, 1600), "fresh");
});

test("past the deadline: sent again up to the attempts, then failed; a refused send likewise, with its reason", () => {
  const t = target();
  sendOperation(t.slot, "set", 1, 0, timing, t.publish);
  assert.deepEqual(tickRequest(t.slot, 5000, timing, retryable, t.publish, t.read), {kind: "retry", operation: "set", attempt: 2});
  assert.deepEqual([t.slot.pending?.deadlineAt, t.slot.lastAttempt], [10000, 2]);
  assert.deepEqual(tickRequest(t.slot, 10000, timing, retryable, t.publish, t.read), {kind: "failed", operation: "set", reason: "confirmation-timeout"});
  assert.equal(t.slot.pending, null);
  assert.deepEqual(t.sent, [["set", 1], ["set", 2]]);
  // A read that isn't retryable fails at its deadline.
  const r = target();
  sendOperation(r.slot, "read", 0, 0, timing, r.publish);
  assert.equal(tickRequest(r.slot, 5000, timing, retryable, r.publish, r.read).kind, "failed");
  // A refused send: retried, then failed with the transport's reason.
  const c = target();
  sendOperation(c.slot, "set", 1, 0, timing, c.publish);
  assert.equal(commandResult(c.slot, false, "offline", 100, timing, retryable, c.publish).kind, "retry");
  assert.deepEqual(commandResult(c.slot, false, "offline", 200, timing, retryable, c.publish), {kind: "failed", operation: "set", reason: "offline"});
});

test("a newer generation supersedes; an older is stale; the same is a duplicate or a conflict; a new request starts the loop again", () => {
  const current = {generation: 4, requestId: "r4"};
  assert.equal(requestArrival(null, 1, "r1", false), "first");
  assert.equal(requestArrival(current, 3, "r3", false), "stale");
  assert.equal(requestArrival(current, 4, "r4", true), "duplicate");
  assert.equal(requestArrival(current, 4, "other", true), "conflict");
  assert.equal(requestArrival(current, 4, "r4", false), "conflict", "the same request asking something else");
  assert.equal(requestArrival(current, 5, "r5", false), "supersedes");
  assert.equal(requestArrival(current, 5, "r5", true, true), "repeats", "asking for what the one in hand does, while it can answer");
  assert.equal(requestArrival(current, 4, "r4", true, true), "duplicate", "the same request again is still a duplicate");
  const t = target();
  sendOperation(t.slot, "set", 2, 0, timing, t.publish);
  resetRequest(t.slot);
  assert.deepEqual(t.slot, {pending: null, lastAttempt: 0});
});

test("a change seen once ready is someone else's: reported, and the loop stops; held as such, it stays so", () => {
  const t = target();
  assert.equal(judgeReading(t.slot, false, true, false), "manual-change");
  assert.equal(t.slot.pending, null);
  sendOperation(t.slot, "set", 1, 0, timing, t.publish);
  assert.equal(judgeReading(t.slot, false, false, true), "still-manual");
  assert.equal(t.slot.pending, null, "nothing sent to undo it");
});

test("a restart mid-request: the slot saved and read back carries on at its deadline", () => {
  const t = target();
  sendOperation(t.slot, "set", 1, 0, timing, t.publish);
  const restored = JSON.parse(JSON.stringify(t.slot)) as RequestSlot<Op>;
  const after = target();
  after.slot.pending = restored.pending;
  after.slot.lastAttempt = restored.lastAttempt;
  assert.deepEqual(tickRequest(after.slot, 5000, timing, retryable, after.publish, after.read), {kind: "retry", operation: "set", attempt: 2});
  assert.deepEqual(after.sent, [["set", 2]]);
});

test("its timer wakes at the next read-back or the deadline, whichever first, and for nothing when none is in flight; cleared on close", (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: 0});
  const node = new EventEmitter() as unknown as Node;
  let woken = 0;
  const timer = requestTimer(node, () => { woken += 1; });
  const slot: RequestSlot<Op> = {pending: {operation: "set", attempt: 1, deadlineAt: 5000, nextAt: 1000}, lastAttempt: 1};
  assert.equal(requestWakeAt(slot), 1000);
  timer.follow(slot);
  t.mock.timers.tick(999);
  assert.equal(woken, 0);
  t.mock.timers.tick(1);
  assert.equal(woken, 1);
  timer.follow({pending: null, lastAttempt: 1});
  t.mock.timers.tick(10_000);
  assert.equal(woken, 1);
  timer.follow(slot);
  (node as unknown as EventEmitter).emit("close", false, () => {});
  t.mock.timers.tick(10_000);
  assert.equal(woken, 1, "cleared on close");
});

test("settled: confirmed only once satisfying readings have held for settleMs; one that doesn't starts the wait again", () => {
  const t = target();
  sendOperation(t.slot, "set", 1, 0, timing, t.publish);
  // 0: at once, as before.
  assert.equal(settledReading(t.slot, true, 1000, 0), true);
  const u = target();
  sendOperation(u.slot, "set", 1, 0, timing, u.publish);
  assert.equal(settledReading(u.slot, true, 1000, 2000), false);
  assert.equal(settledReading(u.slot, true, 2000, 2000), false);
  // Dropped: the wait starts again from the next match.
  assert.equal(settledReading(u.slot, false, 2500, 2000), false);
  assert.equal(settledReading(u.slot, true, 3000, 2000), false);
  assert.equal(settledReading(u.slot, true, 4900, 2000), false);
  assert.equal(settledReading(u.slot, true, 5000, 2000), true);
  assert.equal(judgeReading(u.slot, true, false, false), "confirmed");
  // Sent again: a match before the send says nothing of it.
  const v = target();
  sendOperation(v.slot, "set", 1, 0, timing, v.publish);
  settledReading(v.slot, true, 1000, 2000);
  sendOperation(v.slot, "set", 2, 1500, timing, v.publish);
  assert.equal(settledReading(v.slot, true, 2500, 2000), false);
});
