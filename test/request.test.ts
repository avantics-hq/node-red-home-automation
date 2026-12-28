"use strict";

// The request node: each message sends its one request, set on that message,
// named after the run (msg.routine.runId) or the message (msg._msgid) and the
// node's name; a controller takes it and answers on it.

import assert from "node:assert/strict";
import test from "node:test";
import registerRequest from "../nodes/request";
import registerRoom from "../nodes/room-controller";
import {normaliseRequestConfig, requestIdFor, requestNamePart} from "../lib/request";
import {close, receive, runtime, traces} from "./helpers/node-runtime";

type Message = Record<string, unknown>;

const lightsOff = {controller: "home-lighting-room-controller", action: "intent", args: {state: "OFF", manual: true}};

test("its settings: a controller a request goes to, one of its actions, and what that action needs", () => {
  assert.equal(normaliseRequestConfig(lightsOff).action.label, "set lights");
  assert.deepEqual(normaliseRequestConfig({...lightsOff, args: "{\"state\":\"ON\"}"}).args, {state: "ON"});
  const fails = (config: Record<string, unknown>, reason: RegExp) => assert.throws(() => normaliseRequestConfig({...lightsOff, ...config}), reason);
  fails({controller: "switch"}, /"switch" isn't a controller a request goes to/);
  fails({action: "dim"}, /a room lighting has no action "dim"/);
  fails({args: {}}, /set lights needs On or off/);
  fails({args: "[1]"}, /must be an object/);
});

test("a request's ID: the run's, its name as in topics (or its node ID), then its send's number; the name gives way to keep it within 128 characters", () => {
  assert.equal(requestNamePart("Every light off", "a1b2"), "every_light_off");
  assert.equal(requestNamePart("", "all-off-lights"), "all-off-lights");
  assert.equal(requestNamePart(" !! ", "a1b2"), "a1b2");
  assert.equal(requestNamePart("x".repeat(60), "a1b2").length, 40);
  assert.equal(requestIdFor("good_night-1766870400000-1", "every_light_off", 1), "good_night-1766870400000-1.every_light_off.1");
  assert.equal(requestIdFor("good_night-1766870400000-1", "every_light_off", 1295), "good_night-1766870400000-1.every_light_off.zz");
  // However long the run: the name is shortened, then left out.
  const name = "n".repeat(40);
  assert.equal(requestIdFor("r".repeat(80), name, 1), `${"r".repeat(80)}.${name}.1`);
  assert.equal(requestIdFor("r".repeat(100), "lights_by_the_door", 1), `${"r".repeat(100)}.lights_by_the_door.1`);
  assert.equal(requestIdFor("r".repeat(112), "lights_by_the_door", 1), `${"r".repeat(112)}.lights_by_the.1`);
  assert.equal(requestIdFor("r".repeat(118), "lights_by_the_door", 1), `${"r".repeat(118)}.lights.1`);
  assert.equal(requestIdFor("r".repeat(125), "lights", 36), `${"r".repeat(125)}.10`);
  for (const run of [70, 80, 100, 110]) assert.equal(requestIdFor("r".repeat(run), name, 2 ** 40)!.length, Math.min(128, run + 50));
  assert.equal(requestIdFor("r".repeat(126), "lights", 36), null);
  assert.equal(requestIdFor("bad id", "lights", 1), null);
  assert.equal(requestIdFor(7, "lights", 1), null);
});

test("it sets the request on the message it got, keeping the caller's fields, and a room takes and answers it on that message", async (t) => {
  const node = new (runtime(registerRequest).Constructor)({id: "request-lights", name: "Every light off", ...lightsOff});
  const room = new (runtime(registerRoom).Constructor)({id: "request-room", area: "Lounge", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]", homeAssistant: "off"});
  for (const each of [node, room]) t.after(() => close(each));
  assert.deepEqual(node.errors, []);
  assert.equal((node.statuses.at(-1) as {text: string}).text, "room lighting: set lights OFF");

  const link = [{id: "call-1", node: "caller"}];
  const msg: Message = {_msgid: "m1", payload: "go", topic: "house/all-off", _linkSource: link, routine: {name: "Good night", runId: "good_night-7"}};
  const [out] = await receive<Message>(node, msg);
  assert.equal(out, msg, "the same message, as a change node passes it on");
  const requestId = (out!.lighting as {requestId: string}).requestId;
  assert.match(requestId, /^good_night-7\.every_light_off\.[0-9a-z]+$/);
  assert.deepEqual(out, {_msgid: "m1", _linkSource: link, routine: {name: "Good night", runId: "good_night-7"},
    lighting: {kind: "intent", state: "OFF", manual: true, requestId}});
  assert.equal((node.statuses.at(-1) as {text: string}).text.replace(/^sent \d\d:\d\d · /, ""), requestId);
  assert.deepEqual(traces(node).map(({event, outcome, details}) => [event, outcome, details.requestId]), [["request", "sent", requestId]]);

  const answers = (await receive<unknown[]>(room, out!)).flat(2).filter((entry): entry is Message => Boolean((entry as Message | null)?.answer));
  assert.deepEqual(answers.map(({answer}) => [(answer as {requestId: string}).requestId, (answer as {outcome: string}).outcome]), [[requestId, "accepted"]]);
});

test("no two requests in a run share an ID: two nodes of one name, or one node sending twice", async (t) => {
  const nodes = ["request-same-1", "request-same-2"].map((id) => new (runtime(registerRequest).Constructor)({id, name: "Every light off", ...lightsOff}));
  for (const each of nodes) t.after(() => close(each));
  const run = {routine: {name: "Good night", runId: "good_night-8"}};
  const ids: string[] = [];
  for (const node of [nodes[0]!, nodes[1]!, nodes[0]!]) {
    const [out] = await receive<Message>(node, structuredClone(run));
    ids.push((out!.lighting as {requestId: string}).requestId);
  }
  for (const id of ids) assert.match(id, /^good_night-8\.every_light_off\.[0-9a-z]+$/);
  assert.equal(new Set(ids).size, 3);
});

test("without a routine's run, a request is named after the message it came on; a cover's request keeps the payload it sets", async (t) => {
  const node = new (runtime(registerRequest).Constructor)({id: "request-blind", name: "", controller: "home-cover-controller", action: "position", args: {position: 40}});
  t.after(() => close(node));
  const [out] = await receive<Message>(node, {_msgid: "9f3c", payload: true, topic: "button"});
  assert.match(String(out!.coverRequestId), /^9f3c\.request-blind\.[0-9a-z]+$/);
  assert.deepEqual(out, {_msgid: "9f3c", payload: 40, coverRequestId: out!.coverRequestId});
  // A message from something other than a routine, with no run ID, is its own run.
  const [again] = await receive<Message>(node, {_msgid: "9f3d", routine: {requestId: "x"}});
  assert.match(String(again!.coverRequestId), /^9f3d\.request-blind\.[0-9a-z]+$/);
});

test("a run ID that can't name a request isn't sent, and is said once with a note", async (t) => {
  const node = new (runtime(registerRequest).Constructor)({id: "request-bad", name: "Lights", ...lightsOff});
  t.after(() => close(node));
  for (const runId of ["no spaces", 42, "r".repeat(127)]) assert.deepEqual(await receive(node, {_msgid: "m", routine: {runId}}), []);
  assert.equal(node.warnings.length, 1);
  assert.match(String(node.warnings[0]), /msg\.routine\.runId "no spaces" can't name this request.*not sent/);
  assert.match((node.statuses.at(-1) as {text: string}).text, /Run ID not valid/);
});

test("a request it can't build is an invalid configuration, with the reason in the log", async (t) => {
  const node = new (runtime(registerRequest).Constructor)({id: "request-invalid", ...lightsOff, args: {}});
  t.after(() => close(node));
  assert.equal((node.statuses.at(-1) as {text: string}).text, "invalid configuration");
  assert.match(String(node.errors[0]), /set lights needs On or off/);
});
