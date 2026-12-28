"use strict";

// The routine: each start is a run, named and passed on with msg.routine, so
// the request nodes after it name their requests after it; it keeps nothing.
// Its Run button and Last run in Home Assistant.

import assert from "node:assert/strict";
import test from "node:test";
import registerRoutine from "../nodes/routine";
import registerRequest from "../nodes/request";
import registerRoom from "../nodes/room-controller";
import {RUN_ID_MAX, nestedRunId, normaliseRoutineConfig, parentRun} from "../lib/routine";
import {close, mqttOut, receive, runtime, settle, traces, withBroker} from "./helpers/node-runtime";

type Message = Record<string, unknown>;

const runOf = (msg: Message) => (msg.routine as {name: string; runId: string; parentRunId?: string; rootRunId?: string; depth?: number});

test("its settings: a name, with a letter or digit", () => {
  assert.deepEqual(normaliseRoutineConfig({name: " Good night "}), {name: "Good night"});
  assert.throws(() => normaliseRoutineConfig({name: " - "}), /name is required/);
});

test("a run passes its message on, named for the run; a request node after it names its request after the run, and a room takes it", async (t) => {
  const node = new (runtime(registerRoutine).Constructor)({id: "routine-good-night", name: "Good night"});
  const request = new (runtime(registerRequest).Constructor)({id: "routine-request", name: "Every light off", controller: "home-lighting-room-controller",
    action: "intent", args: {state: "OFF", manual: true}});
  const room = new (runtime(registerRoom).Constructor)({id: "routine-room", area: "Lounge", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]", homeAssistant: "off"});
  for (const each of [node, request, room]) t.after(() => close(each));
  assert.deepEqual(node.errors, []);

  const msg: Message = {_msgid: "m1", payload: "go", mine: "kept", routine: {requestId: "bedtime-7"}};
  const [out] = await receive<Message>(node, msg);
  assert.equal(out, msg, "the message that started it, passed on");
  assert.deepEqual(out, {_msgid: "m1", payload: "go", mine: "kept", routine: {name: "Good night", runId: "bedtime-7"}});
  assert.match((node.statuses.at(-1) as {text: string}).text, /^ran \d\d:\d\d · bedtime-7$/);

  const [asked] = await receive<Message>(request, out!);
  const requestId = (asked!.lighting as {requestId: string}).requestId;
  assert.match(requestId, /^bedtime-7\.every_light_off\.[0-9a-z]+$/);
  const answers = (await receive<unknown[]>(room, asked!)).flat(2).map((entry) => (entry as Message | null)?.answer as {requestId: string} | undefined).filter(Boolean);
  assert.deepEqual(answers.map((answer) => answer!.requestId), [requestId]);
});

test("each start is a run of its own, named after the routine without a caller's ID; nothing is kept", async (t) => {
  const node = new (runtime(registerRoutine).Constructor)({id: "routine-twice", name: "Good night"});
  t.after(() => close(node));
  const runs = [...await receive<Message>(node, {payload: "go"}), ...await receive<Message>(node, {payload: "again"})].map(runOf);
  assert.match(runs[0]!.runId, /^good_night-\d+-1$/);
  assert.match(runs[1]!.runId, /^good_night-\d+-2$/);
  assert.deepEqual(runs.map(Object.keys), [["name", "runId"], ["name", "runId"]], "a first run carries no chain");
  assert.deepEqual(node.context().get("state"), undefined, "nothing kept");
});

test("a caller's ID it can't use isn't run, and is said once per deploy and on its status", async (t) => {
  const node = new (runtime(registerRoutine).Constructor)({id: "routine-bad-id", name: "Good night"});
  t.after(() => close(node));
  for (const requestId of ["has spaces", 42, "x".repeat(RUN_ID_MAX + 1)]) assert.deepEqual(await receive(node, {routine: {requestId}}), []);
  assert.equal(node.warnings.length, 1);
  assert.match(String(node.warnings[0]), /can't name this routine's runs/);
  assert.match((node.statuses.at(-1) as {text: string}).text, /request ID not valid$/i);
  // One that leaves room for any request's name, 80 characters, is used.
  assert.equal(RUN_ID_MAX, 80);
  assert.equal(runOf((await receive<Message>(node, {routine: {requestId: "x".repeat(80)}}))[0]!).runId, "x".repeat(80));
});

test("five routines, each started by the one before, with 40-character names: every run keeps its parent, the first run and its depth, and a request's ID leads back to the first", async (t) => {
  const names = ["a", "b", "c", "d", "e"].map((letter) => `Level ${letter} `.padEnd(40, letter));
  const routines = names.map((name, index) => new (runtime(registerRoutine).Constructor)({id: `routine-level-${index + 1}`, name}));
  const request = new (runtime(registerRequest).Constructor)({id: "routine-level-request", name: "x".repeat(40), controller: "home-lighting-room-controller",
    action: "intent", args: {state: "OFF"}});
  for (const each of [...routines, request]) t.after(() => close(each));

  let msg: Message = {payload: "go"};
  const runs: ReturnType<typeof runOf>[] = [];
  for (const routine of routines) {
    [msg] = await receive<Message>(routine, msg) as [Message];
    runs.push({...runOf(msg)});
  }
  const root = runs[0]!.runId;
  assert.match(root, /^level_a_a+-\d+-1$/);
  assert.deepEqual(Object.keys(runs[0]!), ["name", "runId"]);
  runs.slice(1).forEach((run, index) => {
    assert.deepEqual([run.parentRunId, run.rootRunId, run.depth], [runs[index]!.runId, root, index + 2]);
    // Its parent's ID is its own without the last part.
    assert.equal(run.runId.slice(0, run.runId.lastIndexOf(":")), run.parentRunId);
    assert.ok(run.runId.length <= RUN_ID_MAX, run.runId);
  });
  assert.equal(runs[4]!.runId.split(":").length, 5);
  assert.match((routines[4]!.statuses.at(-1) as {text: string}).text, new RegExp(`^ran \\d\\d:\\d\\d · level 5 · ${runs[4]!.runId}$`));
  assert.deepEqual(traces(routines[4]!).at(-1)!.details, {runId: runs[4]!.runId, from: "flow", parentRunId: runs[3]!.runId, rootRunId: root, depth: 5});

  // A request after the fifth: its ID holds its 40-character name, within 128.
  const [asked] = await receive<Message>(request, msg);
  const requestId = (asked!.lighting as {requestId: string}).requestId;
  assert.ok(requestId.length <= 128, requestId);
  assert.ok(requestId.startsWith(`${runs[4]!.runId}.${"x".repeat(40)}.`), requestId);
  assert.ok(requestId.startsWith(`${root}:`));
});

test("a nested run's ID leaves out the oldest runs between the first and its own to keep within its limit; a parent it can't use isn't run", async (t) => {
  const root = "r".repeat(75);
  const deep = parentRun({runId: `${root}:1:2`, rootRunId: root, depth: 3});
  assert.deepEqual(deep, {parentRunId: `${root}:1:2`, rootRunId: root, depth: 3, path: ["1", "2"]});
  assert.equal(nestedRunId(deep as Exclude<typeof deep, "invalid" | null>, 3), `${root}:2:3`);
  const longest = parentRun({runId: "r".repeat(80)});
  assert.equal(nestedRunId(longest as Exclude<typeof longest, "invalid" | null>, 36 ** 4), `${"r".repeat(80)}:10000`, "the first and its own always stay");
  // A first run's msg.routine is its own root; one whose root doesn't lead to it is, too.
  assert.deepEqual(parentRun({runId: "good_night-1-1"}), {parentRunId: "good_night-1-1", rootRunId: "good_night-1-1", depth: 1, path: []});
  assert.deepEqual(parentRun({runId: "a:b", rootRunId: "z", depth: 2}), {parentRunId: "a:b", rootRunId: "a:b", depth: 1, path: []});
  assert.equal(parentRun(undefined), null);
  assert.equal(parentRun({requestId: "x"} as {runId?: unknown}), null);

  const node = new (runtime(registerRoutine).Constructor)({id: "routine-bad-parent", name: "Good night"});
  t.after(() => close(node));
  for (const runId of ["has spaces", 42, "r".repeat(81)]) assert.deepEqual(await receive(node, {routine: {runId}}), []);
  assert.equal(node.warnings.length, 1);
  assert.match(String(node.warnings[0]), /msg\.routine\.runId "has spaces" can't start a nested run.*not run/);
  assert.match((node.statuses.at(-1) as {text: string}).text, /parent run not valid$/i);
});

test("Home Assistant: a Run button and a Last run sensor; a press runs it under an ha- ID, and Last run says when and from where, nothing more", async (t) => {
  const {config, broker} = withBroker({id: "routine-ha", name: "Good night", area: "house", homeAssistant: "discovery"});
  const node = new (runtime(registerRoutine).Constructor)(config);
  t.after(() => close(node));
  broker.connect();
  await settle();
  const entries = mqttOut(broker).filter(({topic}) => topic.endsWith("/config")).map(({topic, payload}) => [topic, payload as Message]);
  assert.deepEqual(entries.map(([topic]) => topic), ["homeassistant/button/nrha_routine-ha_routine_good_night/config", "homeassistant/sensor/nrha_routine-ha_routine_good_night_last_run/config"]);
  const [button, sensor] = entries.map(([, payload]) => payload as Message);
  assert.deepEqual([button!.name, button!.command_topic, button!.payload_press], ["Run", "home/house/routine/good_night/run", "PRESS"]);
  assert.deepEqual([sensor!.name, sensor!.state_topic, sensor!.device_class], ["Last run", "home/house/routine/good_night/last-run", "timestamp"]);

  let from = broker.published.length;
  broker.deliver("home/house/routine/good_night/run", "PRESS");
  await settle();
  // A message of its own, not the press: nothing of the run topic goes on.
  const pressed = node.sent.at(-1) as Message;
  assert.deepEqual(Object.keys(pressed), ["routine"]);
  assert.match(runOf(pressed).runId, /^ha-\d+-1$/);
  const lastRun = mqttOut(broker, from).filter(({topic}) => topic === "home/house/routine/good_night/last-run");
  assert.equal(lastRun.length, 1);
  assert.equal(lastRun[0]!.retain, true);
  const run = lastRun[0]!.payload as Message;
  assert.deepEqual(Object.keys(run).sort(), ["at", "from", "runId"]);
  assert.deepEqual([run.runId, run.from, Number.isFinite(Date.parse(String(run.at)))], [runOf(pressed).runId, "home-assistant", true]);

  // A run nested in another routine's: Last run says its parent, its first run and its depth, as attributes.
  from = broker.published.length;
  await receive(node, {routine: {name: "Evening", runId: "evening-1-1:a", rootRunId: "evening-1-1", depth: 2}});
  const nested = mqttOut(broker, from).find(({topic}) => topic.endsWith("/last-run"))!.payload as Message;
  assert.match(String(nested.runId), /^evening-1-1:a:[0-9a-z]+$/);
  assert.deepEqual([nested.from, nested.parentRunId, nested.rootRunId, nested.depth], ["flow", "evening-1-1:a", "evening-1-1", 3]);

  // A flow's run says so; a retained press, and anything but a press, don't run it.
  from = broker.published.length;
  await receive(node, {});
  assert.equal((mqttOut(broker, from).find(({topic}) => topic.endsWith("/last-run"))!.payload as {from: string}).from, "flow");
  const before = node.sent.length;
  broker.deliver("home/house/routine/good_night/run", "PRESS", true);
  broker.deliver("home/house/routine/good_night/run", "go");
  await settle();
  assert.equal(node.sent.length, before);
  assert.equal(node.warnings.filter((warning) => /takes PRESS/.test(String(warning))).length, 1);
});
