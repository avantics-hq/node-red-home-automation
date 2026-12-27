"use strict";

// The cover nodes through the fake runtime: the cover controller and group,
// their device nodes, and the cover comfort policy.

import assert from "node:assert/strict";
import {resolve} from "node:path";
import test from "node:test";
import registerCover from "../nodes/cover-controller";
import registerCoverGroup from "../nodes/cover-group";
import registerCoverComfort from "../nodes/cover-comfort-policy";
import registerShellyCover from "../nodes/shelly-cover";
import registerZ2mCover from "../nodes/z2m-cover";
import registerZ2mSensor from "../nodes/z2m-sensor";
import registerScene from "../nodes/scene";
import {fakeBroker} from "./helpers/fake-broker";
import {RuntimeNode, SendEnvelope, STORE, builtNodes, runtime, receive, close, withBroker, mqttOut, stopped, traces, londonLocation, savedState} from "./helpers/node-runtime";

test("after a restart with a context store, a zigbee2mqtt sensor passes on its first contact even if unchanged, so cover comfort reads its window", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-contact-restart", broker);
  const sensors = runtime(registerZ2mSensor, {}, STORE);
  const config = {id: "window-sensor", baseTopic: "z2m", friendlyName: "bedroom/window", broker: "broker-contact-restart"};
  const contacts = (node: RuntimeNode) => (node.sent as unknown[][]).map((envelope) => envelope[2]).filter(Boolean).flat() as Array<{payload: string}>;
  const before = new sensors.Constructor(config);
  broker.connect();
  broker.deliver("z2m/bedroom/window", "{\"contact\":true}");
  assert.deepEqual(contacts(before).map(({payload}) => payload), ["closed"]);
  await close(before);
  const after = new sensors.Constructor(config);
  t.after(() => close(after));
  assert.equal((after.context().get("state") as {contact: string}).contact, "closed", "saved");
  // The same reading after the restart: passed on, once.
  broker.deliver("z2m/bedroom/window", "{\"contact\":true}");
  broker.deliver("z2m/bedroom/window", "{\"contact\":true}");
  assert.deepEqual(contacts(after).map(({payload}) => payload), ["closed"]);
  // Cover comfort, started afresh (#313), reads its window from it.
  const comfort = new (runtime(registerCoverComfort).Constructor)({id: "comfort-restart-contact", location: londonLocation("comfort-location-restart-contact"), facing: "180"});
  t.after(() => close(comfort));
  for (const msg of contacts(after)) await receive(comfort, msg as unknown as Record<string, unknown>);
  assert.equal((comfort.context().get("state") as {contact: {state: string}}).contact.state, "closed");
});

// The cover comfort policy's tests run in UK time, as the policy reads the host's local wake and bed times: set for
// the test, and put back after it.
function ukTime(t: {after(fn: () => void): void}) {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
}

// The cover controller's state output, as wired back into a policy.
const coverState = (requestId: string, source: string | null, observedPosition: number, manual = false) =>
  ({theatre: {kind: "target_state", target: "cover", requestId, generation: 1, status: "ready", details: {operation: "set_position", position: observedPosition,
    observedPosition, source}, classification: manual ? "manual_override" : null}});

test("cover comfort policy: invalid without a location or a facing, naming which; a new one starts in a dry run and moves nothing", async (t) => {
  ukTime(t);
  for (const [config, named] of [
    [{facing: "180"}, /choose its Location: a home location configuration node/],
    [{location: londonLocation("comfort-location-a")}, /facing must be a compass bearing from 0 to 359 degrees/],
    [{location: "comfort-location-a", facing: "400"}, /facing must be a compass bearing/],
    [{location: "comfort-location-a", facing: "180", comfortLow: 24, comfortHigh: 22}, /comfort high must be above comfort low/],
    [{location: "comfort-location-a", facing: "180", homeAssistant: "state", area: "bedroom"}, /cover name is required to publish/]
  ] as const) {
    const invalid = new (runtime(registerCoverComfort).Constructor)({id: "comfort-invalid", ...config});
    assert.match(String(invalid.errors.at(-1)), named, JSON.stringify(config));
  }
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: new Date("2026-06-21T14:00:00").getTime()});
  const comfortRuntime = runtime(registerCoverComfort);
  // As the editor saves a new one: no area or cover name, not publishing.
  const node = new comfortRuntime.Constructor({id: "comfort-dry", location: londonLocation("comfort-location-b"), facing: "180", area: "", coverName: ""});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  comfortRuntime.events.emit("flows:started");
  assert.deepEqual(node.statuses.at(-1), {fill: "grey", shape: "ring", text: "dry run · starting: reading the cover"});
  await receive(node, coverState("r1", null, 0));
  const sent = await receive(node, {source: "window", payload: "closed"});
  // It would open the closed blind for the afternoon, and says so; nothing is sent.
  assert.deepEqual([sent, node.sent], [[], []]);
  assert.deepEqual(node.statuses.at(-1), {fill: "green", shape: "ring", text: "dry run: would move to 100%, open for light"});
});

test("cover comfort policy: asks the cover controller only when its target changes, holds for a person's move, and follows its readings", async (t) => {
  ukTime(t);
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: new Date("2026-06-21T14:00:00").getTime()});
  const comfortRuntime = runtime(registerCoverComfort);
  const node = new comfortRuntime.Constructor({id: "comfort-on", location: londonLocation("comfort-location-c"), facing: "180", mode: "on"});
  t.after(() => close(node));
  comfortRuntime.events.emit("flows:started");
  const own = "comfort:comfort-on";
  await receive(node, coverState("r1", null, 0));
  // Its request: a position, an automatic target, with its own source; the controller numbers it.
  const asked = await receive(node, {source: "window", payload: false});
  assert.deepEqual(asked, [[{payload: 100, respectManual: true, source: own, comfort: {rule: "light", reason: "open for light"}}]]);
  assert.deepEqual(node.statuses.at(-1), {fill: "green", shape: "dot", text: "open for light"});
  // The controller's answer, its own request: nothing more.
  assert.deepEqual(await receive(node, coverState("r2", own, 100)), []);
  // A hot room with the sun on the south glass: shade, once the 30 minutes since its last move have passed.
  assert.deepEqual(await receive(node, {source: "room-temperature", payload: 26}), []);
  assert.match((node.statuses.at(-1) as {text: string}).text, /^shading: sun on the glass, 26 °C · waiting: moved recently$/);
  t.mock.timers.tick(30 * 60_000);
  assert.deepEqual(node.sent.splice(0).map((out) => (out as Array<{payload: unknown}>)[0]!.payload), [20]);
  await receive(node, coverState("r3", own, 20));
  // A button opens it fully: a person's move holds until the evening.
  assert.deepEqual(await receive(node, coverState("r4", null, 100)), []);
  assert.deepEqual(node.statuses.at(-1), {fill: "yellow", shape: "dot", text: "held: moved by hand until 21:21"});
  t.mock.timers.tick(60 * 60_000);
  assert.deepEqual(node.sent, []);
  // Switched off by a flow: asks nothing, and says off.
  await receive(node, {source: "enabled", payload: false});
  assert.deepEqual(node.statuses.at(-1), {fill: "grey", shape: "dot", text: "off"});
});

test("cover comfort policy: redeployed with its saved state (a context store), it reads the cover again before asking anything (#313)", async (t) => {
  ukTime(t);
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: new Date("2026-06-21T14:00:00").getTime()});
  const comfortRuntime = runtime(registerCoverComfort, {}, STORE);
  const config = {id: "comfort-restart", location: londonLocation("comfort-location-r"), facing: "180", mode: "on"};
  const first = new comfortRuntime.Constructor(config);
  comfortRuntime.events.emit("flows:started");
  await receive(first, coverState("r1", null, 0));
  const opened = await receive(first, {source: "window", payload: "closed"});
  assert.deepEqual(opened.map((out) => (out as Array<{payload: unknown}>)[0]!.payload), [100], "the first start opened it");
  await receive(first, coverState("r2", "comfort:comfort-restart", 100));
  await close(first);
  // An hour later, a new start of the same node with its saved state: the cover was moved by hand to 30% meanwhile.
  t.mock.timers.tick(60 * 60_000);
  const second = new comfortRuntime.Constructor(config);
  t.after(() => close(second));
  comfortRuntime.events.emit("flows:started");
  assert.deepEqual(second.sent, [], "nothing from the saved reading");
  assert.deepEqual(second.statuses.at(-1), {fill: "grey", shape: "ring", text: "starting: reading the cover"});
  assert.deepEqual(await receive(second, {source: "room-temperature", payload: 21}), [], "still reading");
  // The window, then the cover's fresh reading: now it decides, from 30%.
  await receive(second, {source: "window", payload: "closed"});
  const asked = await receive(second, coverState("r9", null, 30));
  assert.deepEqual(asked.map((out) => (out as Array<{payload: unknown}>)[0]!.payload), [100]);
});

test("cover comfort policy: an input it can't use is said once and noted on its status, never dropped silently", async (t) => {
  ukTime(t);
  const node = new (runtime(registerCoverComfort).Constructor)({id: "comfort-inputs", location: londonLocation("comfort-location-d"), facing: "90"});
  t.after(() => close(node));
  for (const [msg, note] of [
    [{payload: "open"}, "input not understood"],
    [{source: "room-temperature", payload: "warm"}, "room-temperature not a number"],
    [{source: "window", payload: "ajar"}, "window reading not understood"],
    [{source: "enabled", payload: "yes"}, "enabled not true or false"],
    // A unit that isn't a temperature's: refused, not read as °C (#371).
    [{source: "room-temperature", payload: 40, unit: "percent"}, "room-temperature unit not a temperature's"]
  ] as const) {
    assert.deepEqual(await receive(node, msg), []);
    assert.ok(node.warnings.some((warning) => String(warning).length > 0), note);
    assert.match((node.statuses.at(-1) as {text?: string}).text ?? "", new RegExp(note, "i"), note);
  }
  assert.equal(node.warnings.length, 5);
  await receive(node, {payload: "open"});
  assert.equal(node.warnings.length, 5, "once per deploy");
  assert.equal((savedState(node) as {room?: unknown} | undefined)?.room ?? null, null, "nothing taken from the refused ones");
});

test("cover comfort policy with a Broker: a Home Assistant switch and a reason sensor; the switch turns it on and off", async (t) => {
  ukTime(t);
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: new Date("2026-06-21T14:00:00").getTime()});
  const {config, broker} = withBroker({id: "comfort-ha", location: londonLocation("comfort-location-e"), facing: "180", area: "Bedroom",
    coverName: "Blind", homeAssistant: "discovery"});
  const comfortRuntime = runtime(registerCoverComfort);
  const node = new comfortRuntime.Constructor(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  broker.connect();
  comfortRuntime.events.emit("flows:started");
  const published = mqttOut(broker);
  const entries = published.filter(({topic}) => topic.endsWith("/config")).map(({topic}) => topic).sort();
  assert.deepEqual(entries, ["homeassistant/sensor/nrha_comfort-ha_cover_comfort_reason/config", "homeassistant/switch/nrha_comfort-ha_cover_comfort/config"]);
  assert.ok(published.some(({topic, payload}) => topic === "home/bedroom/cover-comfort/blind/availability" && payload === "online"));
  assert.ok(published.some(({topic, payload}) => topic === "home/bedroom/cover-comfort/blind/enabled/state" && payload === "ON"));
  // The reason, as its status says it: a dry run says so.
  assert.ok(published.some(({topic, payload}) => topic === "home/bedroom/cover-comfort/blind/reason/state" && payload === "dry run · starting: reading the cover"));
  assert.ok(broker.subscriptions.has("home/bedroom/cover-comfort/blind/enabled/set"));
  // Home Assistant switches it off: the switch's state follows, and the reason says off.
  const from = broker.published.length;
  broker.deliver("home/bedroom/cover-comfort/blind/enabled/set", "OFF");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(mqttOut(broker, from).filter(({topic}) => !topic.endsWith("/availability")).map(({topic, payload}) => [topic, payload]), [
    ["home/bedroom/cover-comfort/blind/enabled/state", "OFF"],
    ["home/bedroom/cover-comfort/blind/reason/state", "dry run · off"]
  ]);
});

test("an off policy restarted with a Broker: its retained reason ends as its latest evaluation, off, whichever comes first (#319)", async (t) => {
  const comfortRuntime = runtime(registerCoverComfort, {}, STORE);
  const reasons = (broker: ReturnType<typeof fakeBroker>, from: number) => mqttOut(broker, from).filter(({topic}) => topic === "home/bedroom/cover-comfort/blind/reason/state").map(({payload}) => payload);
  for (const order of ["flows first", "connect first"]) {
    const {config, broker} = withBroker({id: `comfort-restart-${order.split(" ")[0]}`, location: londonLocation(`comfort-location-${order.split(" ")[0]}`), facing: "180",
      area: "Bedroom", coverName: "Blind", homeAssistant: "discovery"});
    // Switched off, then restarted with its saved state.
    const before = new comfortRuntime.Constructor(config);
    broker.connect();
    comfortRuntime.events.emit("flows:started");
    await receive(before, {source: "enabled", payload: false});
    await close(before);
    broker.disconnect();
    const node = new comfortRuntime.Constructor(config);
    t.after(() => close(node));
    assert.deepEqual(node.errors, []);
    const from = broker.published.length;
    if (order === "flows first") {
      comfortRuntime.events.emit("flows:started");
      broker.connect();
    } else {
      broker.connect();
      comfortRuntime.events.emit("flows:started");
    }
    await receive(node, {source: "room-temperature", payload: 21});
    // Home Assistant restarts: it announces again.
    broker.deliver("homeassistant/status", "online");
    await new Promise((resolve) => setImmediate(resolve));
    const after = reasons(broker, from);
    assert.equal(after.at(-1), "dry run · off", `${order}: ${JSON.stringify(after)}`);
  }
});

test("cover node: simple requests, presets, and a moving signal on output 3", async (t) => {
  const node = new (runtime(registerCover).Constructor)({presets: "{\"partial\":60}"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const opened = await receive<SendEnvelope>(node, {payload: "partial"});
  const command = (opened[0]?.[0]?.[0] as {cover_command?: {operation: string; position: number}} | undefined)?.cover_command;
  assert.deepEqual([command?.operation, command?.position], ["set_position", 60]);
  assert.deepEqual(opened[0]?.[2], {topic: "moving", payload: true}, "moving while the move is unconfirmed");
  const reported = await receive<SendEnvelope>(node, {cover: {kind: "observed", position: 60, motion: "stopped", observedAt: new Date().toISOString(), battery: 90}});
  assert.deepEqual(reported[0]?.[2], {topic: "moving", payload: false});
  const theatre = (reported[0]?.[1]?.[0] as {theatre?: {status: string; details: {position: number}}} | undefined)?.theatre;
  assert.deepEqual([theatre?.status, theatre?.details.position], ["ready", 60]);
  assert.match(String((node.statuses.at(-1) as {text: string}).text), /battery 90%/);
  assert.deepEqual(await receive(node, {payload: "half"}), [], "unknown requests are ignored");
  assert.equal(traces(node).at(-1)?.reason, "unknown-request");
  // Already there: nothing to send.
  assert.deepEqual((await receive<SendEnvelope>(node, {payload: 60}))[0]?.[0], null);

  const bad = new (runtime(registerCover).Constructor)({presets: "{\"open\":10}"});
  assert.match(String(bad.errors[0]), /invalid configuration: preset name open/);
});

test("cover node: a button stops a moving cover, and an offline cover rejects requests", async (t) => {
  const node = new (runtime(registerCover).Constructor)({});
  t.after(() => close(node));
  await receive(node, {cover: {kind: "observed", position: 20, motion: "opening", observedAt: new Date().toISOString()}});
  const stopped = await receive<SendEnvelope>(node, {payload: "open", stopIfMoving: true});
  assert.equal((stopped[0]?.[0]?.[0] as {cover_command?: {operation: string}} | undefined)?.cover_command?.operation, "stop");
  await receive(node, {cover: {kind: "observed", position: 30, motion: "stopped", observedAt: new Date().toISOString()}});
  const opened = await receive<SendEnvelope>(node, {payload: "open", stopIfMoving: true});
  assert.equal((opened[0]?.[0]?.[0] as {cover_command?: {operation: string; position: number}} | undefined)?.cover_command?.position, 100);

  await receive(node, {cover: {kind: "availability", online: false}});
  assert.match(String((node.statuses.at(-1) as {text: string}).text), /unavailable/);
  const offline = await receive<SendEnvelope>(node, {payload: "close"});
  assert.equal(offline[0]?.[0], null, "nothing sent");
  assert.ok((offline[0]?.[1] ?? []).some((message) => (message as {theatre?: {status: string}}).theatre?.status === "unavailable"));
  const back = await receive<SendEnvelope>(node, {cover: {kind: "availability", online: true}});
  assert.equal((back[0]?.[0]?.[0] as {cover_command?: {operation: string}} | undefined)?.cover_command?.operation, "observe");
});

test("cover node: an open/close-only cover takes open, close and stop, not positions", async (t) => {
  const node = new (runtime(registerCover).Constructor)({coverType: "open-close", travelMs: 20000});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const opened = await receive<SendEnvelope>(node, {payload: "open"});
  assert.equal((opened[0]?.[0]?.[0] as {cover_command?: {operation: string}} | undefined)?.cover_command?.operation, "open");
  assert.deepEqual(opened[0]?.[2], {topic: "moving", payload: true});
  assert.deepEqual(await receive(node, {payload: 40}), []);
  assert.equal(traces(node).at(-1)?.reason, "position-not-supported");
  const ended = await receive<SendEnvelope>(node, {cover: {kind: "observed", state: "open", motion: "stopped", observedAt: new Date().toISOString()}});
  const theatre = (ended[0]?.[1]?.[0] as {theatre?: {status: string; details: {state: string; evidence: string}}} | undefined)?.theatre;
  assert.deepEqual([theatre?.status, theatre?.details.state, theatre?.details.evidence], ["ready", "open", "reported"]);
  assert.deepEqual(ended[0]?.[2], {topic: "moving", payload: false});
  const bad = new (runtime(registerCover).Constructor)({coverType: "curtain"});
  assert.deepEqual(bad.errors.map(String), ["invalid configuration: cover type must be position or open-close"]);
});

test("cover node: closing while the cover moves says it is no longer moving", async () => {
  const node = new (runtime(registerCover).Constructor)({id: "c-close"});
  await receive(node, {cover: {kind: "observed", position: 20, motion: "opening", observedAt: new Date().toISOString()}});
  const before = node.sent.length;
  await close(node);
  assert.deepEqual(node.sent.slice(before), [[null, null, {topic: "moving", payload: false}]]);
  const still = new (runtime(registerCover).Constructor)({id: "c-still"});
  await receive(still, {cover: {kind: "observed", position: 20, motion: "stopped", observedAt: new Date().toISOString()}});
  const stillBefore = still.sent.length;
  await close(still);
  assert.deepEqual(still.sent.slice(stillBefore), [], "nothing to say when it was still");
});

test("cover group node: a Status node's message is never sent to the covers, and is said once (#245)", async (t) => {
  const group = new (runtime(registerCoverGroup).Constructor)({id: "group-status", members: "[\"left\",\"right\"]"});
  t.after(() => close(group));
  assert.deepEqual(group.errors, []);
  const status = {status: {fill: "green", shape: "dot", text: "node-red:common.status.connected", source: {id: "mqtt-out-1", type: "mqtt out", name: ""}}};
  for (let i = 0; i < 2; i += 1) assert.deepEqual(await receive(group, status), []);
  assert.deepEqual(group.sent, [], "no request to any member");
  assert.equal(group.warnings.filter((warning) => /a Status node's message isn't a cover request: it was ignored, not sent to the covers/.test(String(warning))).length, 1);
  // A real request still goes out, and the status carries the note.
  const sent = (await receive<SendEnvelope>(group, {payload: "open"}))[0] ?? [];
  assert.deepEqual([sent[1]?.[0]?.topic, sent[2]?.[0]?.topic], ["left", "right"]);
  assert.match((group.statuses.at(-1) as {text: string}).text, / · Status node message ignored$/);
});

test("cover group node: one request moves both members, and their results come back together", async (t) => {
  const group = new (runtime(registerCoverGroup).Constructor)({members: "[\"left\",\"right\"]"});
  const coverRuntime = runtime(registerCover);
  const left = new coverRuntime.Constructor({id: "left"});
  const right = new coverRuntime.Constructor({id: "right"});
  t.after(() => close(left));
  t.after(() => close(right));
  // The result on output 1, then one output per member, in Members order.
  const sent = (await receive<SendEnvelope>(group, {payload: 40}))[0] ?? [];
  assert.equal(sent.length, 3);
  assert.equal((sent[0]?.[0] as {theatre?: {target: string}} | undefined)?.theatre?.target, "cover", "the group's own state first");
  const requests = [sent[1]?.[0], sent[2]?.[0]];
  assert.deepEqual(requests.map((message) => message?.topic), ["left", "right"]);
  const forward = async (member: RuntimeNode, request: unknown) => {
    await receive(member, request as Record<string, unknown>);
    const result = await receive<SendEnvelope>(member, {cover: {kind: "observed", position: 40, motion: "stopped", observedAt: new Date().toISOString()}});
    return (result[0]?.[1] ?? [])[0];
  };
  const leftResult = await forward(left, requests[0]);
  const rightResult = await forward(right, requests[1]);
  await receive(group, leftResult as Record<string, unknown>);
  const done = await receive<SendEnvelope>(group, rightResult as Record<string, unknown>);
  assert.equal((done[0]?.[0]?.[0] as {theatre?: {status: string}} | undefined)?.theatre?.status, "ready");
  assert.equal(String((group.statuses.at(-1) as {text: string}).text), "2/2 confirmed");
});

test("cover group node: members already there take its request as a repeat, and their answers settle it", async (t) => {
  const group = new (runtime(registerCoverGroup).Constructor)({members: "[\"left\",\"right\"]"});
  const coverRuntime = runtime(registerCover);
  const members = [new coverRuntime.Constructor({id: "left"}), new coverRuntime.Constructor({id: "right"})];
  t.after(() => close(group));
  for (const member of members) {
    t.after(() => close(member));
    await receive(member, {payload: 40});
    await receive(member, {cover: {kind: "observed", position: 40, motion: "stopped", observedAt: new Date().toISOString()}});
  }
  const sent = (await receive<SendEnvelope>(group, {payload: 40}))[0] ?? [];
  let done: SendEnvelope[] = [];
  for (const [index, member] of members.entries()) {
    const result = await receive<SendEnvelope>(member, sent[index + 1]?.[0] as Record<string, unknown>);
    assert.equal(result.flatMap((envelope) => envelope[0] ?? []).length, 0, "nothing sent to the cover");
    // Its target state names the request in hand; its answer names the group's.
    for (const message of result.flatMap((envelope) => envelope[1] ?? [])) done = await receive<SendEnvelope>(group, message as Record<string, unknown>);
  }
  assert.equal((done[0]?.[0]?.[0] as {theatre?: {status: string}} | undefined)?.theatre?.status, "ready");
  assert.equal(String((group.statuses.at(-1) as {text: string}).text), "2/2 confirmed");
});

test("cover group node: a request with the caller's ID is answered on output 1, done once every member is; one it can't use is said", async (t) => {
  const group = new (runtime(registerCoverGroup).Constructor)({members: "[\"left\",\"right\"]"});
  const coverRuntime = runtime(registerCover);
  const members = [new coverRuntime.Constructor({id: "left"}), new coverRuntime.Constructor({id: "right"})];
  t.after(() => close(group));
  for (const member of members) {
    t.after(() => close(member));
    await receive(member, {payload: 40});
    await receive(member, {cover: {kind: "observed", position: 40, motion: "stopped", observedAt: new Date().toISOString()}});
  }
  type Answer = {theatre?: {kind: string}; answer?: {requestId: string; outcome: string; reason: string | null; generation: number}};
  const answers = (sent: SendEnvelope[]) => sent.flatMap((envelope) => envelope[0] ?? []).map((message) => message as Answer)
    .filter(({theatre}) => theatre?.kind === "answer").map(({answer}) => [answer?.requestId, answer?.outcome, answer?.reason]);
  const sent = await receive<SendEnvelope>(group, {payload: 40, coverRequestId: "night-1.4"});
  assert.deepEqual(answers(sent), [["night-1.4", "accepted", null]]);
  const requests = sent[0] ?? [];
  let settled: SendEnvelope[] = [];
  for (const [index, member] of members.entries()) {
    const request = requests[index + 1]?.[0] as Record<string, unknown>;
    assert.equal(request.coverRequestId, `night-1.4:${index ? "right" : "left"}`);
    for (const message of (await receive<SendEnvelope>(member, request)).flatMap((envelope) => envelope[1] ?? [])) {
      settled = settled.concat(await receive<SendEnvelope>(group, message as Record<string, unknown>));
    }
  }
  assert.deepEqual(answers(settled), [["night-1.4", "done", null]]);
  // The older result is still sent, as before.
  assert.ok(settled.some((envelope) => (envelope[0] as Array<{theatre?: {kind: string; status?: string}}> | null)?.some(({theatre}) =>
    theatre?.kind === "target_state" && theatre.status === "ready")));

  // An ID it can't use: said once, and the request goes out under the group's own ID, unanswered.
  const bad = await receive<SendEnvelope>(group, {payload: "open", coverRequestId: "has spaces"});
  assert.deepEqual(answers(bad), []);
  assert.match(String((bad[0]?.[1]?.[0] as {coverRequestId?: string}).coverRequestId), /^group-\d+-\d+:left$/);
  assert.match(String(group.warnings.at(-1)), /coverRequestId "has spaces" can't be used/);
  assert.match(String((group.statuses.at(-1) as {text?: string}).text), /request ID not valid$/);
});

test("cover node: a group's request it declines is answered with why, and only coverRequestId is read", async (t) => {
  const node = new (runtime(registerCover).Constructor)({id: "c-answer", coverType: "open-close"});
  t.after(() => close(node));
  const declined = await receive<SendEnvelope>(node, {payload: 40, coverRequestId: "group-1:left"});
  const [result, answered] = (declined[0]?.[1] ?? []) as Array<{theatre?: {kind: string; requestId: string; status: string; failure: {reason: string}};
    answer?: {requestId: string; outcome: string; reason: string; generation: number | null}}>;
  const theatre = result?.theatre;
  assert.deepEqual([theatre?.requestId, theatre?.status, theatre?.failure.reason], ["group-1:left", "failed", "position-not-supported"]);
  // And its answer, in the shared shape: rejected, with why, never taken.
  assert.deepEqual([answered?.theatre?.kind, answered?.answer?.requestId, answered?.answer?.outcome, answered?.answer?.reason, answered?.answer?.generation],
    ["answer", "group-1:left", "rejected", "position-not-supported", null]);
  // A request it can't read at all, the same.
  const unknown = await receive<SendEnvelope>(node, {payload: "sideways", coverRequestId: "run-9.1"});
  assert.deepEqual(((unknown[0]?.[1] ?? []) as Array<{answer?: {outcome: string; reason: string}}>).flatMap(({answer}) => answer ? [[answer.outcome, answer.reason]] : []),
    [["rejected", "unknown-request"]]);
  // Not answered without a caller's ID.
  assert.deepEqual(await receive(node, {payload: "half"}), []);
  // msg.requestId from elsewhere is not taken as the caller's.
  const opened = await receive<SendEnvelope>(node, {payload: "open", requestId: "someone-else"});
  const answer = ((opened[0]?.[1] ?? []) as Array<{theatre?: {requestId: string}}>)[0]?.theatre?.requestId;
  assert.notEqual(answer, "someone-else");
  assert.match(String(answer), /^cover-/);
  // A badly formed coverRequestId is not used either.
  const bad = await receive<SendEnvelope>(node, {payload: "close", coverRequestId: "has spaces"});
  assert.match(String(((bad[0]?.[1] ?? []) as Array<{theatre?: {requestId: string}}>)[0]?.theatre?.requestId), /^cover-/);
});

test("cover reducers answer a request a person's move holds back", async () => {
  const position = new (runtime(registerCover).Constructor)({id: "c-hold"});
  await receive(position, {payload: 40});
  await receive(position, {cover: {kind: "observed", position: 40, motion: "stopped", observedAt: new Date().toISOString()}});
  await receive(position, {cover: {kind: "observed", position: 80, motion: "stopped", observedAt: new Date(Date.now() + 1000).toISOString()}});
  const held = await receive<SendEnvelope>(position, {payload: 20, respectManual: true, coverRequestId: "group-2:left"});
  const answers = ((held[0]?.[1] ?? []) as Array<{theatre?: {requestId: string; status: string; failure?: {reason: string}}}>).map(({theatre}) => theatre);
  assert.ok(answers.some((answer) => answer?.requestId === "group-2:left" && answer.status === "failed" && answer.failure?.reason === "manual-hold"), JSON.stringify(answers));
  await close(position);
});

test("cover group node: a cover's other state and its moving signal are not requests", async (t) => {
  const group = new (runtime(registerCoverGroup).Constructor)({members: "[\"left\",\"right\"]"});
  t.after(() => close(group));
  assert.deepEqual(await receive(group, {topic: "moving", payload: true}), []);
  assert.deepEqual(await receive(group, {theatre: {kind: "state", requestId: "x"}}), []);
  assert.equal(traces(group).at(-1)?.reason, "not-a-member-answer");
  const sent = (await receive<SendEnvelope>(group, {payload: "open"}))[0] ?? [];
  assert.deepEqual(sent.slice(1).map((output) => (output?.[0] as {coverRequestId?: string} | undefined)?.coverRequestId?.endsWith(":left")), [true, false]);
});

test("cover group node: a request still open after a redeploy settles at its deadline", async (t) => {
  const groupRuntime = runtime(registerCoverGroup, {}, STORE);
  const config = {id: "g-redeploy", members: "[\"left\",\"right\"]", deadlineSeconds: 1};
  const before = new groupRuntime.Constructor(config);
  await receive(before, {payload: "open"});
  await close(before);
  // Redeployed: no input at all, yet the deadline still comes.
  const after = new groupRuntime.Constructor(config);
  t.after(() => close(after));
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const answer = (after.sent as SendEnvelope[]).flatMap((envelope) => envelope[0] ?? [])
    .map((message) => (message as {theatre?: {status: string; failure?: {reason: string}; details: {members: Record<string, {reason: string}>}}}).theatre);
  assert.equal(answer.at(-1)?.status, "failed");
  assert.deepEqual([answer.at(-1)?.failure?.reason, answer.at(-1)?.details.members.left?.reason], ["none-confirmed", "no-answer"]);
});

test("cover node: its name in topics has no default, and is needed only while it publishes", (t) => {
  const coverRuntime = runtime(registerCover);
  const unnamed = new coverRuntime.Constructor(withBroker({id: "cover-unnamed", area: "bedroom", homeAssistant: "state"}).config);
  assert.deepEqual(unnamed.errors.map(String), ["invalid configuration: name in topics is required"],
    "two covers in a room can't share topics by leaving it alone");
  const quiet = new coverRuntime.Constructor({id: "cover-not-publishing", area: "bedroom"});
  t.after(() => close(quiet));
  assert.deepEqual(quiet.errors, [], "a cover that doesn't publish has no topics to name");
});

test("cover node publishing: a Home Assistant cover entity, its state as it changes, and its commands as requests", async (t) => {
  const coverRuntime = runtime(registerCover);
  const quiet = new coverRuntime.Constructor({id: "cover-quiet"});
  t.after(() => close(quiet));
  const {config, broker} = withBroker({id: "cover-ha", area: "bedroom", topicName: "left", homeAssistant: "discovery", idScheme: "node"});
  const node = new coverRuntime.Constructor(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  coverRuntime.events.emit("flows:started");
  assert.equal(quiet.sent.length, 0, "off unless switched on");
  broker.connect();
  assert.deepEqual(mqttOut(broker).map(({topic}) => topic),
    ["homeassistant/cover/nrha_cover-ha_cover_left/config", "homeassistant/sensor/nrha_cover-ha_cover_left_last_request/config", "home/bedroom/cover/left/availability"]);

  // The cover reports: its state and position go to Home Assistant.
  let from = broker.published.length;
  await receive<SendEnvelope>(node, {cover: {kind: "observed", position: 0, motion: "stopped", observedAt: new Date().toISOString()}});
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]),
    [["home/bedroom/cover/left/state", "closed"], ["home/bedroom/cover/left/position", "0"]]);

  // Home Assistant's OPEN, through its Broker, is a request like any other: a device command on output 1.
  const commandsSince = (sentFrom: number) => (node.sent.slice(sentFrom) as SendEnvelope[]).flatMap((envelope) => envelope[0] ?? [])
    .map((message) => (message as {cover_command?: {operation: string; position?: number}}).cover_command);
  let sentFrom = node.sent.length;
  broker.deliver("home/bedroom/cover/left/set", "OPEN");
  assert.deepEqual(commandsSince(sentFrom).map((command) => [command?.operation, command?.position]), [["set_position", 100]]);
  // Answered on Last request, under an ID named for Home Assistant.
  const lastRequest = () => mqttOut(broker).filter(({topic}) => topic === "home/bedroom/cover/left/last-request").at(-1)?.payload as Record<string, unknown>;
  const opening = lastRequest();
  assert.deepEqual([String(opening.requestId).startsWith("ha-"), opening.outcome], [true, "accepted"]);
  // And a position from Home Assistant: the newest is shown, not the open it supersedes.
  sentFrom = node.sent.length;
  broker.deliver("home/bedroom/cover/left/position/set", "40");
  assert.ok(commandsSince(sentFrom).some((command) => command?.position === 40));
  assert.deepEqual([lastRequest().requestId === opening.requestId, lastRequest().outcome], [false, "accepted"]);
  // Anything else on its set topics is ignored, with a trace.
  sentFrom = node.sent.length;
  broker.deliver("home/bedroom/cover/left/set", "SIDEWAYS");
  assert.equal(node.sent.length, sentFrom);
  assert.equal(traces(node).at(-1)?.reason, "not-open-close-or-stop");
  from = broker.published.length;

  // Its own published topics, back through a wildcard subscription (#198): ignored, never requests.
  for (const [topic, payload] of [["home/bedroom/cover/left/state", "open"], ["home/bedroom/cover/left/position", "42"], ["home/bedroom/cover/left/availability", "online"]]) {
    assert.deepEqual(await receive(node, {topic, payload}), [], topic);
    assert.equal(traces(node).at(-1)?.reason, "not-a-set-topic", topic);
  }
  // Another cover's, through the same wildcard: ignored too.
  for (const [topic, payload] of [["home/bedroom/cover/curtain/state", "open"], ["home/bedroom/cover/curtain/position", "42"]]) {
    assert.deepEqual(await receive(node, {topic, payload}), [], topic);
    assert.equal(traces(node).at(-1)?.reason, "another-covers-topic", topic);
  }
  // A flow's request, with no topic, still works, and a cover group's, named by its member.
  const fromFlow = await receive<SendEnvelope>(node, {payload: 10});
  assert.ok(fromFlow.flatMap((envelope) => envelope[0] ?? []).some((message) => (message as {cover_command?: {position?: number}}).cover_command?.position === 10));
  const fromGroup = await receive<SendEnvelope>(node, {topic: "left", payload: 30});
  assert.ok(fromGroup.flatMap((envelope) => envelope[0] ?? []).some((message) => (message as {cover_command?: {position?: number}}).cover_command?.position === 30));
  // A caller's request it can't use: rejected, and shown as Last request.
  await receive(node, {payload: 140, coverRequestId: "night-2.3"});
  assert.deepEqual([lastRequest().requestId, lastRequest().outcome, lastRequest().reason], ["night-2.3", "rejected", "position-out-of-range"]);
});

// The adapter has no timers, so nothing to close.
test("shelly cover node: device messages become cover readings, and cover commands MQTT publications", async (t) => {
  const {config, broker} = withBroker({id: "s1", topicPrefix: "shellyplus2pm-test", channel: "0"});
  const node = new (runtime(registerShellyCover).Constructor)(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  broker.connect();
  let sentFrom = node.sent.length;
  broker.deliver("shellyplus2pm-test/status/cover:0", JSON.stringify({id: 0, state: "stopped", current_pos: 30, pos_control: true}));
  const status = node.sent.slice(sentFrom) as SendEnvelope[];
  const reading = status[0]?.[0] as Array<{cover?: {kind: string; position: number; motion: string}}> | undefined;
  assert.deepEqual(reading?.map(({cover}) => [cover?.kind, cover?.position, cover?.motion]), [["observed", 30, "stopped"]]);
  assert.equal((node.statuses.at(-1) as {text?: string}).text, "stopped · 30%");
  const from = broker.published.length;
  await receive<SendEnvelope>(node, {cover_command: {operation: "observe", requestId: "r", generation: 1, attempt: 1}});
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]),
    [["shellyplus2pm-test/command/cover:0", "status_update"]]);
  // An unrelated message, such as its own command echoed back, sends nothing.
  sentFrom = node.sent.length;
  broker.deliver("shellyplus2pm-test/command/cover:0", "stop");
  assert.equal(node.sent.length, sentFrom);
  // No device prefix: invalid configuration, not a guess.
  const unset = new (runtime(registerShellyCover).Constructor)(withBroker({id: "s2"}).config);
  assert.equal((unset.statuses.at(-1) as {text?: string}).text, "invalid configuration");
});

// The adapter has no timers, so nothing to close.
test("zigbee2mqtt cover node: state reports become cover readings, and cover commands set and get messages", async (t) => {
  const {config, broker} = withBroker({id: "z1", baseTopic: "z2m", friendlyName: "test-cover"});
  const node = new (runtime(registerZ2mCover).Constructor)(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  broker.connect();
  let sentFrom = node.sent.length;
  broker.deliver("z2m/test-cover", JSON.stringify({position: 30, state: "OPEN", motor_state: "closing"}));
  const reported = node.sent.slice(sentFrom) as SendEnvelope[];
  const reading = reported[0]?.[0] as Array<{cover?: {kind: string; position: number; motion: string}}> | undefined;
  assert.deepEqual(reading?.map(({cover}) => [cover?.kind, cover?.position, cover?.motion]), [["observed", 30, "closing"]]);
  assert.equal((node.statuses.at(-1) as {text?: string}).text, "closing · 30%");
  const from = broker.published.length;
  await receive<SendEnvelope>(node, {cover_command: {operation: "observe", requestId: "r", generation: 1, attempt: 1}});
  assert.deepEqual(broker.published.slice(from).map(({topic, payload}) => [topic, payload]),
    [["z2m/test-cover/get", "{\"position\":\"\"}"]]);
  broker.deliver("z2m/test-cover/availability", "{\"state\":\"offline\"}");
  assert.equal((node.statuses.at(-1) as {text?: string}).text, "offline");
  // Its own set echoed back sends nothing.
  sentFrom = node.sent.length;
  broker.deliver("z2m/test-cover/set", JSON.stringify({position: 3}));
  assert.equal(node.sent.length, sentFrom);
  // No friendly name: invalid configuration, not a guess.
  const unset = new (runtime(registerZ2mCover).Constructor)(withBroker({id: "z2"}).config);
  assert.equal((unset.statuses.at(-1) as {text?: string}).text, "invalid configuration");
});

test("set topics from the broker are the node's own requests: a scene started and a cover opened from Home Assistant", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-requests", broker);
  const scene = new (runtime(registerScene).Constructor)({id: "scene-ha", name: "Bath", area: "test", homeAssistant: "state", broker: "broker-requests",
    lights: "[{\"area\":\"test\",\"target\":\"main\",\"state\":\"ON\"}]"});
  t.after(() => close(scene));
  broker.connect();
  broker.deliver("home/test/scene/bath/set", "ON");
  assert.equal((scene.statuses.at(-1) as {text?: string}).text, "on · 4h 0m left");
  assert.ok(broker.published.some(({topic, payload}) => topic === "home/test/scene/bath/state" && payload === "ON"));
  // A retained set message, which the broker replays on every reconnect, is never a request.
  broker.deliver("home/test/scene/bath/set", "OFF", true);
  assert.equal((scene.statuses.at(-1) as {text?: string}).text, "on · 4h 0m left");

  const cover = new (runtime(registerCover).Constructor)({id: "cover-ha2", area: "test", topicName: "left", homeAssistant: "discovery", broker: "broker-requests"});
  t.after(() => close(cover));
  const before = cover.sent.length;
  broker.deliver("home/test/cover/left/set", "OPEN");
  const commands = (cover.sent.slice(before) as SendEnvelope[]).flatMap((envelope) => envelope[0] ?? [])
    .map((message) => (message as {cover_command?: {operation: string; position?: number}}).cover_command);
  assert.deepEqual(commands.map((command) => [command?.operation, command?.position]), [["set_position", 100]]);
});

test("cover comfort policy: a temperature's unit as the readings contract names it: fahrenheit converted, none is °C, an unknown unit refused (#371)", async (t) => {
  ukTime(t);
  const node = new (runtime(registerCoverComfort).Constructor)({id: "comfort-units", location: londonLocation("comfort-location-u"), facing: "90"});
  t.after(() => close(node));
  const room = () => (savedState(node).room as {celsius: number} | null)?.celsius;
  await receive(node, {source: "room-temperature", payload: 77, unit: "fahrenheit"});
  assert.equal(room(), 25);
  await receive(node, {source: "room-temperature", payload: 21.5});
  assert.equal(room(), 21.5, "no unit: °C, as before");
  await receive(node, {source: "room-temperature", payload: 20, unit: "celsius"});
  assert.equal(room(), 20);
  // The labels, taken before 7.8 as anything was: still taken, as their codes.
  await receive(node, {source: "room-temperature", payload: 19.5, unit: "°C"});
  assert.equal(room(), 19.5);
  await receive(node, {source: "room-temperature", payload: 68, unit: "°F"});
  assert.equal(room(), 20);
  await receive(node, {source: "outdoor-temperature", payload: 14, unit: "fahrenheit"});
  assert.equal((savedState(node).outdoor as {celsius: number}).celsius, -10);
  await receive(node, {source: "outdoor-temperature", payload: 290, unit: "kelvin"});
  assert.equal((savedState(node).outdoor as {celsius: number}).celsius, -10, "kelvin isn't taken");
  assert.equal(node.warnings.filter((warning) => /outdoor-temperature must be in celsius or fahrenheit/.test(String(warning))).length, 1);
  // Only those two labels: "C" is refused like any other unit.
  await receive(node, {source: "room-temperature", payload: 30, unit: "C"});
  assert.equal(room(), 20);
});
