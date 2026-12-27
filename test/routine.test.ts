"use strict";

// The routine: each run sends every request once, in list order, on its
// target's output, under "<run id>.<n>", and keeps nothing; its Run button
// and Last run in Home Assistant.

import assert from "node:assert/strict";
import test from "node:test";
import registerRoutine from "../nodes/routine";
import registerRoom from "../nodes/room-controller";
import registerScene from "../nodes/scene";
import {normaliseRoutineConfig} from "../lib/routine";
import {close, mqttOut, receive, runtime, settle, withBroker} from "./helpers/node-runtime";

type Message = Record<string, unknown>;
type Envelope = Array<Message | null>;

const targets = [
  {id: "t1", name: "Lounge", type: "home-lighting-room-controller"},
  {id: "t2", name: "Film night", type: "home-lighting-scene"}
];
const requests = [
  {target: "t1", action: "intent", args: {state: "OFF", targets: ["main"], manual: true}},
  {target: "t2", action: "end"},
  {target: "t1", action: "intent", args: {state: "ON", targets: ["lamp"], brightnessPct: 5}}
];

// Each envelope's one message, with its output.
const sent = (envelopes: unknown[]) => (envelopes as Envelope[]).map((envelope) => {
  const port = envelope.findIndex((message) => message !== null);
  return {port, msg: envelope[port]!};
});
const requestIdOf = (msg: Message) => ((msg.lighting ?? msg.scene) as {requestId?: string}).requestId;

test("its settings: a target it can send to, requests naming a target and an action it has, with what the action needs", () => {
  assert.equal(normaliseRoutineConfig({name: "Good night", targets, requests}).requests.map(({port}) => port).join(), "0,1,0");
  const fails = (config: Record<string, unknown>, reason: RegExp) => assert.throws(() => normaliseRoutineConfig({name: "Good night", targets, requests, ...config}), reason);
  fails({name: " "}, /name is required/);
  fails({targets: []}, /needs a target/);
  fails({targets: [{id: "t1", name: "Lounge", type: "switch"}]}, /"switch" isn't a controller a routine sends to/);
  fails({targets: [targets[0], {...targets[1], id: "t1"}]}, /different ids/);
  fails({requests: []}, /needs a request/);
  fails({requests: [{target: "t9", action: "intent", args: {state: "OFF"}}]}, /request 1's target isn't one of its targets/);
  fails({requests: [{target: "t2", action: "dim"}]}, /request 1: a lighting scene has no action "dim"/);
  fails({requests: [{target: "t1", action: "intent", args: {}}]}, /request 1 \(Lounge, set lights\) needs On or off/);
});

test("a run sends every request once, in list order, on its target's output, under the caller's ID; a room and a scene take them", async (t) => {
  const node = new (runtime(registerRoutine).Constructor)({id: "routine-good-night", name: "Good night", targets, requests});
  const room = new (runtime(registerRoom).Constructor)({id: "routine-room", area: "Lounge", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]", homeAssistant: "off"});
  const scene = new (runtime(registerScene).Constructor)({id: "routine-scene", name: "Film night", safetyHours: 0,
    lights: "[{\"area\":\"lounge\",\"target\":\"main\",\"state\":\"ON\",\"brightnessPct\":30}]"});
  for (const each of [node, room, scene]) t.after(() => close(each));
  assert.deepEqual(node.errors, []);
  assert.equal((node.statuses.at(-1) as {text: string}).text, "3 requests");

  await receive(scene, {scene: {kind: "start"}});
  const out = sent(await receive(node, {routine: {requestId: "bedtime-7"}}));
  assert.deepEqual(out.map(({port, msg}) => [port, requestIdOf(msg)]), [[0, "bedtime-7.1"], [1, "bedtime-7.2"], [0, "bedtime-7.3"]]);
  assert.deepEqual(out[0]!.msg, {lighting: {kind: "intent", state: "OFF", targets: ["main"], manual: true, requestId: "bedtime-7.1"}});
  assert.match((node.statuses.at(-1) as {text: string}).text, /^ran \d\d:\d\d · 3 sent$/);

  // Wired on: each controller answers under the request's ID.
  const answers: Array<[string, string]> = [];
  for (const {port, msg} of out) {
    const controller = port === 0 ? room : scene;
    for (const envelope of await receive<Envelope[]>(controller, msg)) {
      for (const message of envelope.flat()) {
        const answer = (message as {answer?: {requestId: string; outcome: string}} | null)?.answer;
        if (answer) answers.push([answer.requestId, answer.outcome]);
      }
    }
  }
  assert.deepEqual(answers, [["bedtime-7.1", "accepted"], ["bedtime-7.2", "done"], ["bedtime-7.3", "accepted"]]);
});

test("each start is a run of its own: none waits for another, and without a caller's ID each is named after the routine", async (t) => {
  const node = new (runtime(registerRoutine).Constructor)({id: "routine-twice", name: "Good night", targets, requests});
  t.after(() => close(node));
  const ids = sent([...await receive(node, {payload: "go"}), ...await receive(node, {})]).map(({msg}) => requestIdOf(msg)!);
  assert.equal(ids.length, 6);
  assert.match(ids[0]!, /^good_night-\d+-1\.1$/);
  assert.match(ids[3]!, /^good_night-\d+-2\.1$/);
  assert.deepEqual(node.context().get("state"), undefined, "nothing kept");
});

test("a caller's ID it can't use isn't run, and is said once per deploy and on its status", async (t) => {
  const node = new (runtime(registerRoutine).Constructor)({id: "routine-bad-id", name: "Good night", targets, requests});
  t.after(() => close(node));
  for (const requestId of ["has spaces", 42, "x".repeat(127)]) assert.deepEqual(await receive(node, {routine: {requestId}}), []);
  assert.equal(node.warnings.length, 1);
  assert.match(String(node.warnings[0]), /can't name this routine's requests/);
  assert.match((node.statuses.at(-1) as {text: string}).text, /request ID not valid$/);
  // One that leaves room for ".3" within 128 characters is used.
  assert.equal((await receive(node, {routine: {requestId: "x".repeat(126)}})).length, 3);
});

test("Home Assistant: a Run button and a Last run sensor; a press runs it under an ha- ID, and Last run says when, from where and how many", async (t) => {
  const {config, broker} = withBroker({id: "routine-ha", name: "Good night", area: "house", homeAssistant: "discovery", targets, requests});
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
  const ids = sent(node.sent).map(({msg}) => requestIdOf(msg)!);
  assert.match(ids[0]!, /^ha-\d+-1\.1$/);
  const lastRun = mqttOut(broker, from).filter(({topic}) => topic === "home/house/routine/good_night/last-run");
  assert.equal(lastRun.length, 1);
  assert.equal(lastRun[0]!.retain, true);
  const run = lastRun[0]!.payload as {runId: string; at: string; from: string; sent: number};
  assert.deepEqual([run.runId, run.from, run.sent, Number.isFinite(Date.parse(run.at))], [ids[0]!.replace(/\.1$/, ""), "home-assistant", 3, true]);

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
