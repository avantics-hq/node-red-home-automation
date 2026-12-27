"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {coverGroupMembers, coverGroupRequestId, transitionCoverGroup, type CoverGroupState} from "../lib/cover-group";

const members = ["left", "right"];
const now = new Date("2026-11-24T08:00:00Z");
const run = (state: Partial<CoverGroupState> | undefined, event: Parameters<typeof transitionCoverGroup>[1]) =>
  transitionCoverGroup(state, event, members, now);

test("a group sends each member the request under its own ID, and is ready only when all confirm", () => {
  let result = run(undefined, {kind: "request", payload: "open", stopIfMoving: true});
  assert.deepEqual(result.commands.map(({topic, payload, stopIfMoving}) => [topic, payload, stopIfMoving]), [["left", "open", true], ["right", "open", true]]);
  const [left, right] = result.commands.map(({coverRequestId}) => coverRequestId);
  assert.equal(result.events[0]?.theatre.status, "transitioning");
  result = run(result.state, {kind: "member", requestId: left!, status: "ready"});
  assert.deepEqual([result.events[0]?.theatre.status, result.status.text], ["transitioning", "1/2 confirmed"]);
  result = run(result.state, {kind: "member", requestId: right!, status: "ready"});
  assert.equal(result.events[0]?.theatre.status, "ready");
});

test("when only one confirms, the group says which, rather than claiming the move", () => {
  let result = run(undefined, {kind: "request", payload: 60});
  const [left, right] = result.commands.map(({coverRequestId}) => coverRequestId);
  result = run(result.state, {kind: "member", requestId: left!, status: "ready"});
  result = run(result.state, {kind: "member", requestId: right!, status: "transitioning", classification: "manual_override"});
  const theatre = result.events[0]?.theatre;
  assert.equal(theatre?.status, "failed");
  assert.deepEqual(theatre?.failure, {reason: "partial", confirmed: ["left"]});
  assert.deepEqual((theatre?.details as {members: Record<string, {status: string}>}).members.right?.status, "manual_override");
  // A result for an earlier request changes nothing.
  assert.deepEqual(run(result.state, {kind: "member", requestId: "group-old:left", status: "ready"}).events, []);
  // None confirmed.
  let none = run(undefined, {kind: "request", payload: "close"});
  for (const command of none.commands) none = run(none.state, {kind: "member", requestId: command.coverRequestId, status: "unavailable", reason: "unavailable"});
  assert.deepEqual(none.events[0]?.theatre.failure, {reason: "none-confirmed", confirmed: []});
});

test("a request with the caller's ID is answered: accepted, then failed with why when a member isn't done, superseded when replaced", () => {
  type Answer = {requestId: string; outcome: string; reason: string | null; generation: number | null};
  const answers = (result: ReturnType<typeof run>) => result.answers.map(({answer}) => answer as Answer)
    .map(({requestId, outcome, reason, generation}) => [requestId, outcome, reason, generation]);
  let result = run(undefined, {kind: "request", payload: 60, requestId: "night-1.2"});
  assert.deepEqual(answers(result), [["night-1.2", "accepted", null, 1]]);
  assert.deepEqual(result.commands.map(({coverRequestId}) => coverRequestId), ["night-1.2:left", "night-1.2:right"]);
  result = run(result.state, {kind: "member", requestId: "night-1.2:left", status: "ready"});
  assert.deepEqual(answers(result), [], "not final while a member is still moving");
  result = run(result.state, {kind: "member", requestId: "night-1.2:right", status: "failed", reason: "manual-hold"});
  assert.deepEqual(answers(result), [["night-1.2", "failed", "partial", 1]]);
  // Each member's outcome, traced.
  assert.deepEqual(result.traces.at(-1)?.details.members, {left: {outcome: "ready", reason: null}, right: {outcome: "failed", reason: "manual-hold"}});
  // Sent again under its ID: said again, nothing sent; a late member result changes nothing.
  const again = run(result.state, {kind: "request", payload: 60, requestId: "night-1.2"});
  assert.deepEqual([answers(again), again.commands], [[["night-1.2", "failed", "partial", 1]], []]);
  assert.deepEqual(answers(run(again.state, {kind: "member", requestId: "night-1.2:right", status: "ready"})), []);

  // Replaced by a newer request before it settles: superseded, naming the new one.
  let open = run(undefined, {kind: "request", payload: "open", requestId: "night-2.1"});
  open = run(open.state, {kind: "request", payload: "close", requestId: "night-3.1"});
  assert.deepEqual(answers(open), [["night-2.1", "superseded", null, 1], ["night-3.1", "accepted", null, 2]]);
  assert.equal((open.events[0]?.theatre as {details: {supersededBy?: string}}).details.supersededBy, "night-3.1");
  // Without the caller's ID, nothing is answered, as before.
  assert.deepEqual(answers(run(undefined, {kind: "request", payload: "open"})), []);
});

test("a caller's ID is taken only when each member's own (<id>:<member>) is still an ID", () => {
  assert.equal(coverGroupRequestId("night-1.2", members), "night-1.2");
  assert.equal(coverGroupRequestId("a".repeat(122), members), "a".repeat(122));
  assert.equal(coverGroupRequestId("a".repeat(123), members), null, "\"<id>:right\" would be 129");
  for (const bad of ["has spaces", "", 7, null]) assert.equal(coverGroupRequestId(bad, members), null);
});

test("members are at least two unique lowercase names", () => {
  assert.deepEqual(coverGroupMembers("[\"left\",\"right\"]"), ["left", "right"]);
  assert.throws(() => coverGroupMembers("[\"left\"]"), /at least two/);
  assert.throws(() => coverGroupMembers("[\"left\",\"left\"]"), /unique/);
  assert.throws(() => coverGroupMembers("[\"Left\",\"right\"]"), /lowercase/);
});

test("a member that never answers doesn't hang the group: at the deadline it is no-answer", () => {
  let result = transitionCoverGroup(undefined, {kind: "request", payload: "partial"}, members, now, 120);
  const [left] = result.commands.map(({coverRequestId}) => coverRequestId);
  result = transitionCoverGroup(result.state, {kind: "member", requestId: left!, status: "ready"}, members, new Date(now.getTime() + 1000), 120);
  assert.equal(result.events[0]?.theatre.status, "transitioning");
  const late = transitionCoverGroup(result.state, {kind: "tick"}, members, new Date(now.getTime() + 121_000), 120);
  const theatre = late.events[0]?.theatre;
  assert.deepEqual([theatre?.status, theatre?.failure], ["failed", {reason: "partial", confirmed: ["left"]}]);
  assert.deepEqual((theatre?.details as {members: Record<string, {status: string; reason: string}>}).members.right, {status: "failed", reason: "no-answer"});
  assert.equal(late.state.request?.settled, true);
});

test("a new request first gives the open one its final answer, superseded; its late results are ignored", () => {
  let result = run(undefined, {kind: "request", payload: "open"});
  const first = result.state.request!.requestId;
  const oldRight = result.commands[1]!.coverRequestId;
  result = run(result.state, {kind: "request", payload: "close"});
  assert.deepEqual(result.events.map(({theatre}) => [theatre.requestId, theatre.status, (theatre.failure as {reason?: string} | undefined)?.reason ?? null]),
    [[first, "failed", "superseded"], [result.state.request!.requestId, "transitioning", null]]);
  assert.deepEqual(result.commands.map(({payload}) => payload), ["close", "close"]);
  const stale = run(result.state, {kind: "member", requestId: oldRight, status: "ready"});
  assert.deepEqual([stale.events, stale.traces.at(-1)?.reason], [[], "other-request"]);
});
