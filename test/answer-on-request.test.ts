"use strict";

// Each controller's final answer goes out on the request's own message, with
// whatever the caller put there (such as link call's msg._linkSource), so a
// stock link call can wait on it. An answer that isn't final goes on a new
// message. scripts/node-red-smoke.mjs runs the round trip through Node-RED's
// own link call and link out.

import assert from "node:assert/strict";
import test from "node:test";
import registerCircadian from "../nodes/circadian-policy";
import registerCover from "../nodes/cover-controller";
import registerCoverGroup from "../nodes/cover-group";
import registerRoom from "../nodes/room-controller";
import registerScene from "../nodes/scene";
import registerTheatreActivity from "../nodes/theatre-activity-controller";
import registerTheatreStateContract from "../nodes/theatre-state-contract";
import {KEPT_MAX, requestMessages} from "../nodes/request-messages";
import {requestAnswer} from "../lib/request-core";
import {STORE, close, receive, runtime, withBroker} from "./helpers/node-runtime";

type Message = Record<string, unknown> & {answer?: {requestId: string; outcome: string; reason: string | null}};
type Envelope = Array<Message | Message[] | null>;

// What the caller put on its message: link call's return address, and its own field.
const caller = (mine: string) => ({_linkSource: [{id: `event-${mine}`, node: "link-call"}], mine});

// The answers a node sent on one output, across its sends.
function answers(sent: unknown[], index: number): Message[] {
  return (sent as Envelope[]).flatMap((envelope) => {
    const port = envelope[index];
    return port === null || port === undefined ? [] : Array.isArray(port) ? port : [port];
  }).filter((message) => message.answer);
}

// An answer as [requestId, outcome, the caller's field, whether it has the return address].
const shape = (message: Message) => [message.answer?.requestId, message.answer?.outcome, message.mine ?? null, "_linkSource" in message];

test("the helper: a final answer goes on the request's message, one that isn't on a new message, and the oldest past the bound is let go", () => {
  const at = "2026-12-27T21:00:00.000Z";
  const messages = requestMessages(2);
  // Answered at once: on its own message, with the answer's fields set and the caller's kept.
  const own = {payload: "open", ...caller("a")};
  const done = messages.take("a-1", own, () => messages.answer(requestAnswer("a-1", "done", null, 1, at), {scene: {kind: "answer"}}));
  assert.equal(done, own);
  assert.deepEqual([done.payload, (done as Message).scene, (done as Message).answer?.outcome], ["open", {kind: "answer"}, "done"]);

  // Taken: accepted on a new message, its own kept unchanged, and its final answer on it later.
  const waiting = {payload: 40, ...caller("b")};
  const accepted = messages.take("b-1", waiting, () => messages.answer(requestAnswer("b-1", "accepted", null, 2, at), {theatre: {kind: "answer"}}));
  assert.notEqual(accepted, waiting);
  assert.deepEqual(shape(accepted as Message), ["b-1", "accepted", null, false]);
  assert.deepEqual(waiting, {payload: 40, ...caller("b")}, "kept as received");
  assert.equal(messages.answer(requestAnswer("b-1", "done", null, 2, at), {theatre: {kind: "answer"}}), waiting);
  // Its final answer was given: another goes on a new message.
  assert.deepEqual(shape(messages.answer(requestAnswer("b-1", "done", null, 2, at), {}) as Message), ["b-1", "done", null, false]);

  // No ID: nothing kept.
  const none = messages.take(undefined, {...caller("c")}, () => messages.answer(requestAnswer("x", "done", null, 1, at), {}));
  assert.deepEqual(shape(none as Message), ["x", "done", null, false]);

  // Past the bound, the oldest kept is let go: its final answer goes on a new message.
  for (const id of ["c-1", "c-2", "c-3"]) messages.take(id, {...caller(id)}, () => messages.answer(requestAnswer(id, "accepted", null, 1, at), {}));
  assert.deepEqual(["c-1", "c-2", "c-3"].map((id) => shape(messages.answer(requestAnswer(id, "done", null, 1, at), {}) as Message)[2]),
    [null, "c-2", "c-3"]);
  assert.equal(KEPT_MAX, 64);
});

test("scene and circadian lighting answer at once: on the request's own message", async (t) => {
  const scene = new (runtime(registerScene).Constructor)({id: "aor-scene", name: "Bath", safetyHours: 0,
    lights: "[{\"area\":\"bathroom\",\"target\":\"main\",\"state\":\"ON\"}]"});
  const circadian = new (runtime(registerCircadian).Constructor)({id: "aor-circadian", area: "lounge"});
  t.after(() => close(scene));
  t.after(() => close(circadian));
  const start = {scene: {kind: "start", requestId: "night-1.1"}, ...caller("scene")};
  const started = await receive<Envelope>(scene, start);
  assert.deepEqual(answers(started, 2).map(shape), [["night-1.1", "done", "scene", true]]);
  assert.equal(answers(started, 2)[0], start, "the same message, passed on");
  assert.deepEqual(answers(started, 2)[0]?.scene, {kind: "answer", name: "Bath"});
  // A rejection, too.
  const bad = await receive<Envelope>(scene, {scene: {kind: "end", requestId: "has spaces"}, ...caller("bad")});
  assert.deepEqual(answers(bad, 2).map(shape), [["has spaces", "rejected", "bad", true]]);

  const sleep = await receive<Envelope>(circadian, {lighting: {kind: "sleep", enabled: true, requestId: "night-1.2"}, ...caller("circadian")});
  assert.deepEqual(answers(sleep, 1).map(shape), [["night-1.2", "done", "circadian", true]]);
  // Without an ID, as before: nothing answered.
  assert.deepEqual(answers(await receive<Envelope>(circadian, {lighting: {kind: "sleep", enabled: false}, ...caller("none")}), 1), []);
});

test("room lighting: accepted on a new message, its final answer on the request's own once its light reports", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: Date.parse("2026-12-27T21:00:00Z")});
  const node = new (runtime(registerRoom).Constructor)({id: "aor-room", area: "lounge", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  t.after(() => close(node));
  const sent = await receive<Envelope>(node, {lighting: {kind: "intent", area: "lounge", targets: ["main"], state: "ON", requestId: "night-2.1"}, ...caller("room")});
  assert.deepEqual(answers(sent, 2).map(shape), [["night-2.1", "accepted", null, false]]);
  const command = ((sent[0]?.[0] ?? []) as Message[])[0]?.light as {target: string; id: string};
  const confirmed = await receive<Envelope>(node, {light: {kind: "observed", target: command.target, on: true, fields: [], showsLast: true, id: command.id,
    observedAt: new Date().toISOString()}});
  assert.deepEqual(answers(confirmed, 2).map(shape), [["night-2.1", "done", "room", true]]);
  assert.deepEqual(answers(confirmed, 2)[0]?.lighting, {kind: "answer", area: "lounge"});
});

test("cover: accepted on a new message, done on the request's own; after a redeploy the request's message is gone, and its answer goes on a new one", async (t) => {
  const coverRuntime = runtime(registerCover, {}, STORE);
  const config = {id: "aor-cover"};
  const observed = (node: Parameters<typeof receive>[0], position: number) =>
    receive<Envelope>(node, {cover: {kind: "observed", position, motion: "stopped", observedAt: new Date(Date.now() + 1000).toISOString()}});
  const node = new coverRuntime.Constructor(config);
  const asked = await receive<Envelope>(node, {payload: 40, coverRequestId: "night-3.1", ...caller("cover")});
  assert.deepEqual(answers(asked, 1).map(shape), [["night-3.1", "accepted", null, false]]);
  assert.deepEqual(answers(await observed(node, 40), 1).map(shape), [["night-3.1", "done", "cover", true]]);

  // In flight across a redeploy: answered, on a new message.
  await receive(node, {payload: 70, coverRequestId: "night-4.1", ...caller("lost")});
  await close(node);
  const after = new coverRuntime.Constructor(config);
  t.after(() => close(after));
  assert.deepEqual(answers(await observed(after, 70), 1).map(shape), [["night-4.1", "done", null, false]]);
});

test("cover group: accepted on a new message, its final answer on the request's own once its members have answered", async (t) => {
  const group = new (runtime(registerCoverGroup).Constructor)({id: "aor-group", members: "[\"left\",\"right\"]"});
  t.after(() => close(group));
  const sent = await receive<Envelope>(group, {payload: "open", coverRequestId: "night-5.1", ...caller("group")});
  assert.deepEqual(answers(sent, 0).map(shape), [["night-5.1", "accepted", null, false]]);
  // Each member's command is the group's own message, not the caller's.
  assert.equal(((sent[0]?.[1] ?? []) as Message[])[0]?.mine, undefined);
  const member = (name: string) => ({theatre: {kind: "answer", target: "cover"}, answer: {requestId: `night-5.1:${name}`, outcome: "done", reason: null}});
  await receive(group, member("left"));
  assert.deepEqual(answers(await receive<Envelope>(group, member("right")), 0).map(shape), [["night-5.1", "done", "group", true]]);
});

test("theatre: the contract passes a flow's request message on, and the activity controller's final answer goes out on it", async (t) => {
  const {config, broker} = withBroker({area: "room", displayName: "Room", baseTopic: "home/room/theatre", discoveryPrefix: "homeassistant",
    activities: "[\"off\",\"tv\"]"});
  const contract = new (runtime(registerTheatreStateContract).Constructor)(config);
  const controller = new (runtime(registerTheatreActivity).Constructor)({area: "room", freshnessMs: 30000, activityProfiles: JSON.stringify({
    off: {display: {mode: "off"}, avr: {power: "off"}, source: {action: "deactivate", readiness: "optional"}, lighting: {profile: "off"}, backlighting: {power: "off"}},
    tv: {display: {mode: "tv"}, avr: {power: "on", source: "shield"}, source: {action: "activate", sourceId: "streamer", readiness: "required"}, lighting: {profile: "tv"}, backlighting: {power: "on"}}
  })});
  t.after(() => close(contract));
  t.after(() => close(controller));
  broker.connect();
  const request = {theatre: {kind: "request", requestId: "night-6.1", activity: "tv"}, ...caller("theatre")};
  const passed = ((await receive<Envelope>(contract, request))[0]?.[0] ?? []) as Message[];
  assert.equal(passed[0], request, "the request's own message, passed on");
  assert.equal((passed[0]?.theatre as {kind: string}).kind, "intent");
  const taken = await receive<Envelope>(controller, passed[0]!);
  assert.deepEqual(answers(taken, 1).map(shape), [["night-6.1", "accepted", null, false]]);
  // Replaced by another activity before it was ready: its final answer, superseded, on its own message.
  const next = ((await receive<Envelope>(contract, {theatre: {kind: "request", requestId: "night-7.1", activity: "off"}}))[0]?.[0] ?? []) as Message[];
  const superseded = await receive<Envelope>(controller, next[0]!);
  assert.deepEqual(answers(superseded, 1).filter((message) => message.answer?.requestId === "night-6.1").map(shape), [["night-6.1", "superseded", "theatre", true]]);
});
