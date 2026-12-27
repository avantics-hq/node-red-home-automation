"use strict";

// The lighting nodes through the fake runtime: rooms, motion, switch,
// occupancy, circadian and scene, and the zigbee2mqtt light.

import assert from "node:assert/strict";
import {resolve} from "node:path";
import test from "node:test";
import type {Node} from "node-red";
import registerMotion from "../nodes/motion-policy";
import registerSwitch from "../nodes/switch-policy";
import registerOccupancy from "../nodes/occupancy-fusion";
import registerRoom from "../nodes/room-controller";
import registerCircadian from "../nodes/circadian-policy";
import registerHouse from "../nodes/house-schedule";
import registerZ2mLight from "../nodes/z2m-light";
import registerScene from "../nodes/scene";
import type {SharedSchedule} from "../lib/house-schedule";
import {RuntimeNode, WireMessage, SendEnvelope, STORE, runtime, receive, close, withBroker, mqttOut, settle, stopped, traces, wait, savedState, motionConfig} from "./helpers/node-runtime";

test("enable inputs: a value other than true or false is refused visibly, once in the log and on the status, never read as off", async (t) => {
  const motionRuntime = runtime(registerMotion);
  const motion = new motionRuntime.Constructor({area: "kitchen", onTargets: "[\"cooking\"]", offTargets: "[\"cooking\"]"});
  t.after(() => close(motion));
  await receive(motion, {source: "area-enabled", payload: "off"});
  await receive(motion, {source: "area-enabled", payload: "OFF"});
  assert.equal(motion.warnings.length, 1, "once per input per deploy");
  assert.match(String(motion.warnings[0]), /area-enabled takes only true or false: "off" was refused/);
  assert.deepEqual(motion.statuses.at(-1), {fill: "yellow", shape: "ring", text: "refused area-enabled \"OFF\": send true or false"});
  assert.equal((motion.context().get("state") as {areaEnabled: boolean}).areaEnabled, true, "still enabled");
  await receive(motion, {source: "pause", payload: "on", owner: "blind"});
  assert.equal(motion.warnings.length, 2, "a second input warns once too");
  await receive(motion, {source: "area-enabled", payload: false});
  assert.equal((motion.context().get("state") as {areaEnabled: boolean}).areaEnabled, false);
  assert.match(String((motion.statuses.at(-1) as {text: string}).text), /^disabled/);

  const targets = "[{\"id\":\"main\"}]";
  const room = new (runtime(registerRoom).Constructor)({targets, area: "", homeAssistant: "off"});
  t.after(() => close(room));
  // Circadian switches are the circadian lighting policy's since 6.0: a room ignores them, with one warning.
  await receive(room, {lighting: {kind: "circadian", enabled: false}});
  await receive(room, {lighting: {kind: "sleep", enabled: true}});
  assert.equal(room.warnings.length, 1);
  assert.match(String(room.warnings[0]), /circadian, sleep and schedule messages go to the circadian lighting policy/);
});

test("motion adapter emits intents and persists standard traces", async (t) => {
  const {Constructor} = runtime(registerMotion);
  const node = new Constructor({
    area: "kitchen",
    onTargets: "[\"cooking\",\"dining\"]",
    offTargets: "[\"cooking\",\"dining\",\"cabinets\"]",
    defaultDelaySeconds: 30,
    defaultIlluminanceCutoff: 150,
    switchWindowMs: 500
  });
  t.after(() => close(node));

  await receive<WireMessage>(node, {source: "illuminance", payload: 1});
  const sent = await receive<WireMessage>(
    node,
    {source: "occupancy", payload: {occupied: true, trigger: "motion"}}
  );
  assert.equal(sent.length, 1);
  // Lighting intents on output 1.
  assert.equal((sent[0] as unknown as [WireMessage, null])[0]?.lighting?.state, "ON");
  const trace = traces(node);
  assert.equal(trace.at(-1)?.component, "motion-policy");
  assert.equal(trace.at(-1)?.area, "kitchen");
  assert.equal(trace.at(-1)?.event, "occupancy");
  assert.equal(trace.at(-1)?.outcome, "emit-on");
  assert.equal(node.errors.length, 0);
});

test("the switch policy refuses a device's own report as an action visibly: not acted on, a warning once and a status note (D9)", async (t) => {
  const node = new (runtime(registerSwitch).Constructor)({id: "switch-device-report", area: "room", targets: "[\"main\"]", switchWindowMs: 500});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  // {action} alone, as the zigbee2mqtt button sends it: no warning.
  assert.equal((await receive<WireMessage>(node, {source: "switch-action", payload: {action: "single"}})).length, 1);
  assert.deepEqual(node.warnings, []);
  // A Zigbee2MQTT state wired in: not acted on, twice, and said once.
  for (let i = 0; i < 2; i += 1) {
    const sent = await receive<WireMessage>(node, {source: "switch-action", payload: {action: "single", battery: 90, linkquality: 120}});
    assert.deepEqual(sent, []);
  }
  assert.equal(node.warnings.filter((warning) => /^a switch-action payload is the action, or \{action\} alone; an object with other fields .* isn't acted on: wire a zigbee2mqtt button node/.test(String(warning))).length, 1);
  assert.match((node.statuses.at(-1) as {text: string}).text, / · device report not used: send \{action\}$/);
});

test("the switch policy says once that it doesn't use a long press, rather than ignoring it in silence (L6 B1)", async (t) => {
  const node = new (runtime(registerSwitch).Constructor)({id: "switch-long", area: "room", targets: "[\"main\"]", switchWindowMs: 500});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  for (let i = 0; i < 2; i += 1) {
    assert.deepEqual(await receive<WireMessage>(node, {source: "switch-action", payload: {action: "long"}}), []);
  }
  assert.equal(node.warnings.filter((warning) => /a long press isn't used by the switch policy/.test(String(warning))).length, 1);
  assert.match((node.statuses.at(-1) as {text: string}).text, / · unused presses ignored$/);
  // Single still acts.
  assert.equal((await receive<WireMessage>(node, {source: "switch-action", payload: {action: "single"}})).length, 1);
});

test("switch adapter emits gestures without motion state", async (t) => {
  const {Constructor} = runtime(registerSwitch);
  const node = new Constructor({
    area: "room",
    targets: "[\"main\"]",
    switchWindowMs: 500
  });
  t.after(() => close(node));

  assert.deepEqual(
    await receive<WireMessage>(node, {
      source: "switch-action",
      payload: {action: "double"},
      retain: true
    }),
    []
  );
  const sent = await receive<WireMessage>(node, {
    source: "switch-action",
    payload: {action: "double"}
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.lighting?.state, "ON");
  assert.deepEqual(sent[0]?.lighting?.values, {brightnessPct: 100});
  assert.equal(traces(node).at(-1)?.component, "switch-policy");
  assert.equal(node.errors.length, 0);
});

test("occupancy adapter emits normalised occupancy and standard traces", async () => {
  const {Constructor} = runtime(registerOccupancy);
  const node = new Constructor({
    area: "kitchen",
    presenceMode: "hold"
  });

  assert.deepEqual(
    await receive<WireMessage>(node, {source: "presence", payload: true}),
    []
  );
  // Occupancy events on its one output (its publication output was removed in 7.0).
  const sent = await receive<[WireMessage]>(node, {source: "motion", payload: true});
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.length, 1);
  assert.equal(sent[0]?.[0]?.source, "occupancy");
  const occupancy = sent[0]?.[0]?.payload as {occupied?: boolean} | undefined;
  assert.equal(occupancy?.occupied, true);
  const trace = traces(node);
  assert.equal(trace.at(-1)?.component, "occupancy-fusion");
  assert.equal(trace.at(-1)?.event, "motion");
  assert.equal(trace.at(-1)?.outcome, "triggered");
  assert.equal(node.errors.length, 0);
});

test("room adapter publishes startup messages and standard traces", async (t) => {
  const {Constructor} = runtime(registerRoom);
  const {config, broker} = withBroker({
    area: "kitchen",
    homeAssistant: "discovery",
    displayName: "Kitchen",
    targets: "[{\"id\":\"cooking\"}]",
    initialTransitionSeconds: 1
  });
  const node = new Constructor(config);
  t.after(() => close(node));

  // Its startup, as its Broker connects: its own entry first.
  broker.connect();
  const first = mqttOut(broker)[0];
  assert.equal(first?.topic, "homeassistant/sensor/kitchen_cooking_control/config");
  const commanded = await receive<SendEnvelope>(node, {
    lighting: {kind: "intent", targets: ["cooking"], state: "OFF", source: "test"}
  });
  // Output 2: the neutral command, for the light's adapter.
  const command = (commanded[0] as unknown as Array<Array<{light?: {kind: string; target: string; state: string}}> | null>)[0]?.[0]?.light;
  assert.deepEqual([command?.kind, command?.target, command?.state], ["command", "cooking", "OFF"]);
  assert.deepEqual(
    await receive<SendEnvelope>(node, {
      topic: "home/kitchen/light/group/cooking/set",
      payload: {state: "ON"},
      retain: true,
      lighting: {kind: "command-observed", target: "cooking"}
    }),
    []
  );
  const trace = traces(node);
  assert.equal(trace.at(-1)?.component, "room-controller");
  assert.equal(trace.at(-1)?.event, "intent");
  assert.equal(trace.at(-1)?.outcome, "commanded");
  assert.equal(node.errors.length, 0);
});

test("room adapter: a target with a light's topics is an invalid configuration, naming the light and what to do", () => {
  const oldTargets = "[{\"id\":\"main\",\"stateTopic\":\"z2m/main\",\"commandTopic\":\"z2m/main/set\"}]";
  const {Constructor} = runtime(registerRoom);
  // Not closed: an invalid node registers no close handler.
  const lights = new Constructor({area: "room", displayName: "Room", targets: oldTargets, homeAssistant: "off"});
  assert.equal((lights.statuses.at(-1) as {text?: string}).text, "invalid configuration");
  assert.match(String(lights.errors[0]), /Targets JSON gives topics \(stateTopic, commandTopic\) for main: a room reaches its lights through light adapters/);
  // Ids alone: it runs.
  const fine = new Constructor({area: "room", displayName: "Room", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  assert.deepEqual(fine.errors, []);
});

test("motion adapter re-arms a pending off-timer after a redeploy", async (t) => {
  const {Constructor} = runtime(registerMotion, {}, STORE);
  const before = new Constructor(motionConfig);
  await receive<WireMessage>(before, {source: "occupancy", payload: {occupied: false}});
  assert.equal(typeof savedState(before).offTimerDueAt, "number");
  await close(before);

  const after = new Constructor(motionConfig);
  t.after(() => close(after));
  assert.equal(after.sent.length, 0);
  await wait(400);
  assert.deepEqual((after.sent as Array<[WireMessage, null]>).map(([message]) => message.lighting?.state), ["OFF"]);
  assert.equal(savedState(after).offTimerDueAt, null);
});

test("motion node: a pause that runs out wakes the policy, which acts on a vacancy that came meanwhile (#193)", async (t) => {
  const node = new (runtime(registerMotion).Constructor)({...motionConfig, id: "motion-lapse", maxPauseSeconds: 1, defaultDelaySeconds: 0.2});
  t.after(() => close(node));
  await receive(node, {source: "occupancy", payload: {occupied: true}});
  await receive(node, {source: "pause", payload: true, owner: "scene:Bath"});
  await receive(node, {source: "occupancy", payload: {occupied: false}});
  node.sent.length = 0;
  // Nothing more is sent to it: the pause runs out after 1 s, then the 0.2 s vacancy delay.
  await wait(1600);
  assert.deepEqual((node.sent as Array<[{lighting?: {state: string}}, null]>).map(([message]) => message.lighting?.state), ["OFF"]);
});

test("motion node: a pause longer than setTimeout can wait is waited for in parts, never in a loop", async (t) => {
  // 40 days: longer than setTimeout's 2^31-1 ms, which would fire at once.
  const delays: number[] = [];
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((handler: () => void, ms?: number) => { delays.push(Number(ms)); return realSetTimeout(handler, Math.min(Number(ms) || 0, 1_000_000)); }) as typeof setTimeout;
  t.after(() => { globalThis.setTimeout = realSetTimeout; });
  const node = new (runtime(registerMotion).Constructor)({...motionConfig, id: "motion-long-pause", maxPauseSeconds: 40 * 86_400});
  t.after(() => close(node));
  await receive(node, {source: "pause", payload: true, owner: "scene:Bath"});
  await wait(30);
  assert.ok(delays.length > 0 && delays.every((ms) => ms <= 2 ** 31 - 1), JSON.stringify(delays));
  assert.equal(traces(node).filter(({event}) => event === "pause").length, 1, "no wake-up loop");
});

test("motion adapter started with nothing saved sends its off intent after the vacancy delay", async (t) => {
  const {Constructor} = runtime(registerMotion);
  const node = new Constructor({...motionConfig, id: "motion-cold"});
  t.after(() => close(node));
  assert.equal(node.sent.length, 0, "nothing sent at the start");
  await wait(400);
  assert.deepEqual((node.sent as Array<[WireMessage, null]>).map(([message]) => message.lighting?.state), ["OFF"]);

  // Occupancy before the delay cancels it.
  const occupied = new Constructor({...motionConfig, id: "motion-cold-occupied"});
  t.after(() => close(occupied));
  await receive(occupied, {source: "occupancy", payload: {occupied: true}});
  await wait(400);
  assert.ok(!(occupied.sent as Array<[WireMessage, null]>).some(([message]) => message.lighting?.state === "OFF"));
});

test("motion adapter fires an off-timer that fell due during the restart straight away", async (t) => {
  const {Constructor} = runtime(registerMotion);
  const before = new Constructor({...motionConfig, defaultDelaySeconds: 30});
  await receive<WireMessage>(before, {source: "occupancy", payload: {occupied: false}});
  await close(before);
  before.context().set("state", {...savedState(before), offTimerDueAt: Date.now() - 1000});

  const after = new Constructor({...motionConfig, defaultDelaySeconds: 30});
  t.after(() => close(after));
  await wait(50);
  assert.deepEqual((after.sent as Array<[WireMessage, null]>).map(([message]) => message.lighting?.state), ["OFF"]);
});

test("motion adapter arms nothing at startup without a pending off-timer", async (t) => {
  const {Constructor} = runtime(registerMotion, {}, STORE);
  const before = new Constructor(motionConfig);
  await receive<WireMessage>(before, {source: "occupancy", payload: {occupied: false}});
  await receive<WireMessage>(before, {source: "occupancy", payload: {occupied: true}});
  assert.equal(savedState(before).offTimerDueAt, null);
  await close(before);

  const after = new Constructor(motionConfig);
  t.after(() => close(after));
  await wait(400);
  assert.equal(after.sent.length, 0);
});

test("the circadian lighting policy rejects an unusable wake and bed schedule at deploy", () => {
  for (const [label, times, reason] of [
    ["not a time", {wakeTime: "7am", bedTime: "23:00"}, /HH:MM/],
    ["a blank wake time is an error", {wakeTime: "", bedTime: "07:00"}, /wake time is required/],
    ["the same time", {wakeTime: "07:00", bedTime: "07:00"}, /differ/]
  ] as const) {
    const {Constructor} = runtime(registerCircadian);
    const node = new Constructor({...times});
    const status = node.statuses.at(-1) as {fill?: string; text?: string} | undefined;
    assert.equal(status?.fill, "red", label);
    assert.equal(status?.text, "invalid configuration", label);
    assert.match(String(node.errors[0]), /^invalid configuration: /, label);
    assert.match(String(node.errors[0]), reason, label);
  }
});

test("the motion policy reads a light's msg.light reading; a device's own report on source light is refused, said once (L4)", async (t) => {
  const motionRuntime = runtime(registerMotion);
  const motion = new motionRuntime.Constructor({id: "motion-light", area: "", onTargets: "[\"main\"]", offTargets: "[\"main\"]"});
  t.after(() => close(motion));
  assert.deepEqual(motion.errors, []);
  await receive(motion, {source: "illuminance", payload: 10});
  await receive(motion, {source: "occupancy", payload: {occupied: true}});
  await receive(motion, {source: "occupancy", payload: {occupied: false}});
  assert.ok((motion.context().get("state") as {offTimerDueAt: number | null}).offTimerDueAt !== null);
  // The room's readings name every light: another's off changes nothing (M1).
  await receive(motion, {light: {kind: "observed", target: "corner", on: false, fields: [], showsLast: true, observedAt: new Date().toISOString()}});
  assert.ok((motion.context().get("state") as {offTimerDueAt: number | null}).offTimerDueAt !== null);
  await receive(motion, {light: {kind: "observed", target: "main", on: false, fields: [], showsLast: true, observedAt: new Date().toISOString()}});
  assert.equal((motion.context().get("state") as {offTimerDueAt: number | null}).offTimerDueAt, null);
  assert.deepEqual(motion.warnings, [], "the neutral reading: no warning");
  // A device's own report on source "light" (D7): refused visibly, and changes nothing.
  await receive(motion, {source: "occupancy", payload: {occupied: true}});
  await receive(motion, {source: "occupancy", payload: {occupied: false}});
  for (let i = 0; i < 2; i += 1) await receive(motion, {source: "light", payload: {state: "OFF"}});
  assert.ok((motion.context().get("state") as {offTimerDueAt: number | null}).offTimerDueAt !== null, "the timer stands");
  assert.equal(motion.warnings.filter((warning) => /^msg\.source "light" isn't one a motion lighting policy takes, so it isn't acted on: .*wire a light's msg\.light reading/.test(String(warning))).length, 1);
  assert.match((motion.statuses.at(-1) as {text: string}).text, / · unsupported input not used$/);
});

test("occupancy fusion refuses a payload that isn't true or false, such as a device's own report, visibly: not acted on, a warning once, a note (D8)", async (t) => {
  const fusion = new (runtime(registerOccupancy).Constructor)({id: "fusion-device", area: "", presenceMode: "none"});
  t.after(() => close(fusion));
  assert.deepEqual(fusion.errors, []);
  await receive(fusion, {source: "motion", payload: true});
  assert.deepEqual(fusion.warnings, [], "true or false: no warning");
  await receive(fusion, {source: "motion", payload: false});
  for (let i = 0; i < 2; i += 1) assert.deepEqual(await receive(fusion, {source: "motion", payload: {occupancy: true}}), [], "not acted on");
  assert.equal((fusion.context().get("state") as {occupied: boolean}).occupied, false);
  assert.equal(fusion.warnings.filter((warning) => /^a motion or presence msg\.payload must be true or false, so this one isn't acted on .*: send true or false/.test(String(warning))).length, 1);
  assert.match((fusion.statuses.at(-1) as {text: string}).text, / · payload not used: send true or false$/);
});

test("a room passes an activity's observe to its named lights, and says once when one isn't its own (#262, #272)", async (t) => {
  const node = new (runtime(registerRoom).Constructor)({id: "room-observe", area: "test", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]", homeAssistant: "off"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const sent = await receive<unknown[]>(node, {lighting: {kind: "observe", targets: ["main", "lamp"]}});
  // Output 2: the lights' commands.
  assert.deepEqual(sent.flatMap((envelope) => (envelope[0] ?? []) as Array<{light: unknown}>).map(({light}) => light),
    [{kind: "observe", target: "main", refresh: true}, {kind: "observe", target: "lamp", refresh: true}]);
  assert.deepEqual(node.warnings.filter((warning) => /observe/.test(String(warning))), []);
  for (let i = 0; i < 2; i += 1) await receive(node, {lighting: {kind: "observe", targets: ["main", "hall"]}});
  assert.equal(node.warnings.filter((warning) => /an observe named hall, which this room doesn't have/.test(String(warning))).length, 1);
  assert.match((node.statuses.at(-1) as {text: string}).text, / · unknown light observed$/);
});

test("a room answers a request on output 3: accepted, done when its light reports, failed by the deadline its own timer keeps", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: Date.parse("2026-11-27T20:00:00Z")});
  const node = new (runtime(registerRoom).Constructor)({id: "room-answers", area: "Lounge", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  type Envelope = Array<Array<{lighting?: {kind: string; area: string}; answer?: {requestId: string; outcome: string; reason: string | null}; light?: {id: string}}> | null>;
  const answers = (sent: unknown[]) => sent.flatMap((envelope) => (envelope as Envelope)[2] ?? [])
    .map(({lighting, answer}) => [lighting?.kind, lighting?.area, answer?.requestId, answer?.outcome, answer?.reason]);
  const asked = await receive<Envelope>(node, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "flow", requestId: "lounge-on"}});
  assert.deepEqual(answers(asked), [["answer", "Lounge", "lounge-on", "accepted", null]]);
  const id = (asked[0]![0]![0]!.light!).id;
  const confirmed = await receive<Envelope>(node, {light: {kind: "observed", target: "main", on: true, fields: [], showsLast: true, id,
    observedAt: new Date().toISOString()}});
  assert.deepEqual(answers(confirmed), [["answer", "Lounge", "lounge-on", "done", null]]);

  // Nothing reports: its timer fails it at the deadline.
  await receive(node, {lighting: {kind: "intent", targets: ["main"], state: "OFF", source: "flow", requestId: "lounge-off"}});
  const before = node.sent.length;
  t.mock.timers.tick(5_000);
  assert.deepEqual(answers(node.sent.slice(before)), [["answer", "Lounge", "lounge-off", "failed", "not-confirmed"]]);
  // Without an ID, nothing on output 3.
  const plain = await receive<Envelope>(node, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "flow"}});
  assert.deepEqual(answers(plain), []);
});

test("a room leaves out a light field the contract doesn't name, effects included, visibly: a warning once and a note (L3, D10)", async (t) => {
  const node = new (runtime(registerRoom).Constructor)({id: "room-extras", area: "test", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  for (const effect of ["blink", "okay"]) {
    const sent = await receive<SendEnvelope>(node, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "scene", values: {effect, brightnessPct: 30}}});
    const light = (sent.flatMap((envelope) => (envelope as unknown as Array<Array<{light?: Record<string, unknown>}> | null>)[0] ?? []))[0]?.light;
    assert.deepEqual([light?.state, light?.brightnessPct, Object.hasOwn(light ?? {}, "effect")], ["ON", 30, false], "the intent acted on, without the effect");
  }
  const warnings = node.warnings.filter((warning) => /doesn't name \(such as effect, .*\) are left out/.test(String(warning)));
  assert.equal(warnings.length, 1);
  assert.match(String(warnings[0]), /colour \{hue, saturation\} and transitionSeconds\. An effect has no named field yet$/);
  assert.match((node.statuses.at(-1) as {text: string}).text, / · unnamed light fields left out$/);
});

test("a room refuses an intent's colour with a colour temperature visibly: a warning once, and a note on its status (L3 C1)", async (t) => {
  const node = new (runtime(registerRoom).Constructor)({id: "room-colour", area: "test", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  for (let i = 0; i < 2; i += 1) {
    await receive(node, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "scene", values: {colour: {hue: 120, saturation: 80}, colorTempKelvin: 3000}}});
  }
  assert.equal(node.warnings.filter((warning) => /both colour and colorTempKelvin are left out/.test(String(warning))).length, 1);
  assert.match((node.statuses.at(-1) as {text: string}).text, / · colour and temperature refused$/);
});

const asEntry = (payload: unknown) => typeof payload === "object" && payload !== null ? "entry" : payload;

test("occupancy publishing: off unless switched on; then its state, availability and binary sensor", async (t) => {
  const occupancyRuntime = runtime(registerOccupancy, {}, STORE);
  const quiet = new occupancyRuntime.Constructor({id: "o1", area: "Den"});
  t.after(() => close(quiet));
  occupancyRuntime.events.emit("flows:started");
  const quietMotion = await receive<SendEnvelope>(quiet, {source: "motion", payload: true});
  assert.equal(quietMotion.length, 1, "only the occupancy event");
  assert.deepEqual(quiet.sent, [], "nothing at start either");

  const noArea = new occupancyRuntime.Constructor(withBroker({id: "o2", homeAssistant: "state"}).config);
  assert.deepEqual(noArea.errors.map(String), ["invalid configuration: area is required"]);

  const {config, broker} = withBroker({id: "o3", area: "Den", homeAssistant: "discovery"});
  const node = new occupancyRuntime.Constructor(config);
  t.after(() => close(node));
  broker.connect();
  const started = mqttOut(broker);
  assert.deepEqual(started.map(({topic}) => topic), [
    "homeassistant/binary_sensor/nrha_o3_occupancy/config",
    "home/den/occupancy/availability",
    "home/den/occupancy/state"
  ], "a node without a scheme set is named after the node");
  const entry = started[0]?.payload as Record<string, unknown>;
  assert.deepEqual([entry.device_class, entry.state_topic, entry.availability_topic, entry.default_entity_id],
    ["occupancy", "home/den/occupancy/state", "home/den/occupancy/availability", ["binary_sensor", "den_occupancy"].join(".")]);
  assert.deepEqual([entry.name, (entry.device as {name: string}).name], ["Occupancy", "Den Occupancy"], "the device carries the area");
  assert.deepEqual(started.slice(1).map(({payload}) => payload), ["online", "OFF"]);

  let from = broker.published.length;
  const occupied = await receive<SendEnvelope>(node, {source: "motion", payload: true});
  assert.equal((occupied[0]?.[0] as WireMessage | undefined)?.source, "occupancy");
  assert.equal(occupied[1], undefined, "its publication output quiet");
  assert.deepEqual(mqttOut(broker, from), [{topic: "home/den/occupancy/state", payload: "ON", retain: true}]);
  // A startup message announces the node again, with the current state.
  from = broker.published.length;
  await receive<SendEnvelope>(node, {source: "startup"});
  assert.deepEqual(mqttOut(broker, from).map(({payload}) => asEntry(payload)), ["entry", "online", "ON"]);

  // Discovery switched off and redeployed: the entry is cleared at the next start.
  await close(node);
  from = broker.published.length;
  const stateOnly = new occupancyRuntime.Constructor({...config, homeAssistant: "state"});
  t.after(() => close(stateOnly));
  await settle();
  assert.deepEqual(mqttOut(broker, from)[0], {topic: "homeassistant/binary_sensor/nrha_o3_occupancy/config", payload: "", retain: true});
});

test("occupancy publishing: deleting the node clears its entity; disabling it only goes offline", async () => {
  const occupancyRuntime = runtime(registerOccupancy);
  const {config, broker} = withBroker({id: "o9", area: "den", homeAssistant: "discovery"});
  broker.connect();
  const disabled = new occupancyRuntime.Constructor(config);
  assert.deepEqual(await stopped(disabled, broker, true), [{topic: "home/den/occupancy/availability", payload: "offline", retain: true}]);
  const deleted = new occupancyRuntime.Constructor(config);
  occupancyRuntime.flowNodeIds.delete("o9");
  assert.deepEqual(await stopped(deleted, broker, true), [
    {topic: "homeassistant/binary_sensor/nrha_o9_occupancy/config", payload: "", retain: true},
    {topic: "home/den/occupancy/availability", payload: "", retain: true},
    {topic: "home/den/occupancy/state", payload: "", retain: true}
  ]);
});

test("motion publishing: an enable switch and a vacancy delay, set from MQTT; off unless switched on", async (t) => {
  const motionRuntime = runtime(registerMotion);
  const quiet = new motionRuntime.Constructor({id: "m0", area: "den", onTargets: "[\"main\"]"});
  t.after(() => close(quiet));
  motionRuntime.events.emit("flows:started");
  assert.deepEqual(quiet.sent, [], "nothing published");

  const {config, broker} = withBroker({id: "m1", area: "den", onTargets: "[\"main\"]", defaultDelaySeconds: 120, homeAssistant: "discovery"});
  const node = new motionRuntime.Constructor(config);
  t.after(() => close(node));
  broker.connect();
  const started = mqttOut(broker);
  assert.deepEqual(started.map(({topic, payload}) => [topic, asEntry(payload)]), [
    ["homeassistant/switch/nrha_m1_motion_lighting/config", "entry"],
    ["homeassistant/number/nrha_m1_vacancy_delay/config", "entry"],
    ["home/den/motion/availability", "online"],
    ["home/den/motion/enabled/state", "ON"],
    ["home/den/motion/delay/state", "120"]
  ]);
  const number = started[1]?.payload as Record<string, unknown>;
  assert.deepEqual(started.slice(0, 2).map(({payload}) => (payload as {name: string}).name), ["Motion lighting", "Vacancy delay"]);
  assert.deepEqual([number.min, number.max, number.step, number.unit_of_measurement, number.device_class, number.entity_category, number.command_topic],
    [0, 86400, 1, "s", "duration", "config", "home/den/motion/delay/set"]);

  // Its set topics, from Home Assistant through its Broker.
  let from = broker.published.length;
  broker.deliver("home/den/motion/enabled/set", "off");
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]),
    [["home/den/motion/enabled/state", "OFF"], ["home/den/motion/delay/state", "120"]]);
  from = broker.published.length;
  broker.deliver("home/den/motion/delay/set", "300.0");
  assert.deepEqual(mqttOut(broker, from).map(({payload}) => payload), ["OFF", "300"]);
  for (const [payload, retain, reason] of [["-5", false, "not-a-delay"], ["99999", false, "not-a-delay"], ["60", true, "retained-message"]] as const) {
    from = broker.published.length;
    broker.deliver("home/den/motion/delay/set", payload, retain);
    assert.deepEqual(mqttOut(broker, from), [], reason);
    assert.equal(traces(node).at(-1)?.reason, reason);
  }
  broker.deliver("home/den/motion/enabled/set", "maybe");
  assert.equal(traces(node).at(-1)?.reason, "not-on-or-off");
  assert.equal((node.context().get("state") as {areaEnabled: boolean}).areaEnabled, false, "junk doesn't change it");

  // Deleted: everything it published is cleared.
  const deleted = new motionRuntime.Constructor({...config, id: "m2"});
  motionRuntime.flowNodeIds.delete("m2");
  assert.deepEqual((await stopped(deleted, broker, true)).map(({payload}) => payload), ["", "", "", "", ""]);
});

test("motion publishing: after a redeploy with a new vacancy setting, the delay in use is published", async (t) => {
  const motionRuntime = runtime(registerMotion, {}, STORE);
  const {config: base, broker} = withBroker({id: "m5", area: "hall", onTargets: "[\"main\"]", homeAssistant: "discovery"});
  const delays = (from: number) => mqttOut(broker, from).filter(({topic}) => topic === "home/hall/motion/delay/state").map(({payload}) => payload);
  const first = new motionRuntime.Constructor({...base, defaultDelaySeconds: 120});
  broker.connect();
  assert.deepEqual(delays(0), ["120"]);
  let from = broker.published.length;
  broker.deliver("home/hall/motion/delay/set", "300");
  assert.deepEqual(delays(from), ["300"]);
  await close(first);

  // Same setting: Home Assistant's 300 still stands.
  from = broker.published.length;
  const same = new motionRuntime.Constructor({...base, defaultDelaySeconds: 120});
  await settle();
  assert.deepEqual(delays(from), ["300"]);
  await close(same);

  // A new setting replaces it, and that is what is published.
  from = broker.published.length;
  const changed = new motionRuntime.Constructor({...base, defaultDelaySeconds: 600});
  t.after(() => close(changed));
  await settle();
  assert.deepEqual(delays(from), ["600"]);
  // Nothing more to publish when nothing changes.
  from = broker.published.length;
  assert.deepEqual(await receive(changed, {source: "illuminance", payload: 5}), []);
  assert.deepEqual(mqttOut(broker, from), []);
});

test("motion node: a pause names its owner and shows as paused", async (t) => {
  const node = new (runtime(registerMotion).Constructor)({onTargets: "[\"main\"]"});
  t.after(() => close(node));
  await receive(node, {source: "pause", payload: true, owner: "blind"});
  assert.deepEqual((node.context().get("state") as {pausedBy: Array<{owner: string}>}).pausedBy.map(({owner}) => owner), ["blind"]);
  assert.match(String((node.statuses.at(-1) as {text: string}).text), /^paused/);
  await receive(node, {source: "pause", payload: false, owner: "blind"});
  assert.match(String((node.statuses.at(-1) as {text: string}).text), /^enabled/);
});

test("room node: lighting values in Zigbee2MQTT's units (removed in 6.0) are left out, with one warning", async (t) => {
  const targets = "[{\"id\":\"main\"}]";
  const node = new (runtime(registerRoom).Constructor)({id: "removed-units", targets, area: "", homeAssistant: "off"});
  t.after(() => close(node));
  // The neutral command on output 2, for the light's adapter.
  const send = async (values: Record<string, unknown>) => (((await receive<SendEnvelope>(node, {lighting: {kind: "intent", state: "ON", manual: true, values}}))[0] as unknown as
    Array<Array<{light: Record<string, unknown>}> | null>)[0] ?? []).map(({light}) => {
    const {kind: _kind, target: _target, source: _source, id: _id, ...rest} = light;
    return rest;
  });
  // The package's own units, as they are: the light's adapter converts them.
  assert.deepEqual(await send({brightnessPct: 50, colorTempKelvin: 2500}), [{state: "ON", brightnessPct: 50, colorTempKelvin: 2500, transitionSeconds: 1}]);
  assert.deepEqual(node.warnings, []);
  // Zigbee2MQTT's own units never reach the light: fields the contract doesn't name, one warning however often.
  assert.deepEqual(await send({brightness: 64, color_temp: 400}), [{state: "ON", transitionSeconds: 1}]);
  await send({brightness: 64});
  assert.equal(node.warnings.length, 1);
  assert.match(String(node.warnings[0]), /doesn't name .*brightness.* use brightnessPct, colorTempKelvin/);
  // Beside the new fields: the new ones apply, the old ones are left out.
  assert.deepEqual(await send({brightness: 10, brightnessPct: 50}), [{state: "ON", brightnessPct: 50, transitionSeconds: 1}]);
  // An unusable new value is left out with its own warning.
  await send({colorTempKelvin: 0});
  assert.equal(node.warnings.length, 2);
  assert.match(String(node.warnings[1]), /left out/);
});

test("circadian node: deleted, it tells rooms to stop styling at once; following a house, it takes the house's times", async (t) => {
  const circadianRuntime = runtime(registerCircadian);
  const gone = new circadianRuntime.Constructor({id: "c2"});
  circadianRuntime.flowNodeIds.delete("c2");
  // Node-RED waits for every close handler, so everything sent as it closes counts.
  const before = gone.sent.length;
  gone.emit("close", true, () => {});
  const sent = gone.sent.slice(before) as Array<Array<{lighting?: {kind: string; values: unknown}} | null>>;
  assert.deepEqual(sent.filter((out) => out[0]).map((out) => [out[0]?.lighting?.kind, out[0]?.lighting?.values]), [["style", null]]);

  const house = new (runtime(registerHouse).Constructor)({id: "house9", name: "house", wakeTime: "07:00", bedTime: "23:00"}) as RuntimeNode & SharedSchedule;
  const housesRuntime = runtime(registerCircadian);
  const follower = new housesRuntime.Constructor({id: "c3", houseSchedule: "house9", wakeTime: "05:00", bedTime: "20:00"});
  t.after(() => close(follower));
  housesRuntime.events.emit("flows:started");
  assert.deepEqual((follower.context().get("state") as {schedule: unknown}).schedule, {wakeTime: "07:00", bedTime: "23:00"});
  house.change({kind: "schedule", bedTime: "22:15"});
  assert.deepEqual((follower.context().get("state") as {schedule: unknown}).schedule, {wakeTime: "07:00", bedTime: "22:15"});
});

test("a room and a zigbee2mqtt light node, wired as in the examples: commands, readings, availability shown, readings passed on", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  // One Broker for both, as in the examples.
  const {config: shared, broker} = withBroker({});
  const room = new (runtime(registerRoom).Constructor)({...shared, id: "room-l", targets: "[{\"id\":\"main\"}]", area: "hall", homeAssistant: "state"});
  const light = new (runtime(registerZ2mLight).Constructor)({...shared, id: "light-l", target: "main", baseTopic: "z2m", friendlyName: "hall-main"});
  t.after(() => close(room));
  t.after(() => close(light));
  assert.deepEqual([room.errors, light.errors], [[], []]);
  const port = (sent: unknown[], index: number) => sent.flatMap((envelope) => {
    const out = (envelope as Envelope)[index];
    return out === null || out === undefined ? [] : Array.isArray(out) ? out : [out];
  });
  // The light's MQTT, since `from`, as published.
  const lightOut = (from: number) => mqttOut(broker, from).filter(({topic}) => topic.startsWith("z2m/"));

  // The room starts as its Broker connects, and asks its lights to report.
  broker.connect();
  let from = broker.published.length;
  await receive<Envelope>(light, port(room.sent, 0)[0]!);
  assert.deepEqual(lightOut(from), [{topic: "z2m/hall-main/get", payload: {state: ""}, retain: false}], "asked to report");

  const on = await receive<Envelope>(room, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 25}}});
  from = broker.published.length;
  await receive<Envelope>(light, port(on, 0)[0]!);
  assert.deepEqual(lightOut(from), [{topic: "z2m/hall-main/set", payload: {state: "ON", brightness: 64, transition: 1}, retain: false}]);

  // The light reports: the room gets the reading, and passes it on, with the light's control state, for activity lighting.
  let sentFrom = light.sent.length;
  broker.deliver("z2m/hall-main", JSON.stringify({state: "ON", brightness: 64}));
  const roomAnswer = await receive<Envelope>(room, port(light.sent.slice(sentFrom), 0)[0]!);
  const passed = port(roomAnswer, 1)[0] as {light: Record<string, unknown>};
  assert.deepEqual([passed.light.kind, passed.light.target, passed.light.on, passed.light.showsLast, passed.light.control, passed.light.manual],
    ["observed", "main", true, true, "manual", true]);

  // Offline: shown on the control state and the status; nothing else changes.
  sentFrom = light.sent.length;
  broker.deliver("z2m/hall-main/availability", JSON.stringify({state: "offline"}));
  from = broker.published.length;
  const shown = await receive<Envelope>(room, port(light.sent.slice(sentFrom), 0)[0]!);
  assert.deepEqual(mqttOut(broker, from), [{topic: "home/hall/lighting/main/control", payload: {state: "manual", owner: null, available: false}, retain: true}]);
  assert.deepEqual(port(shown, 0), [], "no command");
  assert.match(String((room.statuses.at(-1) as {text: string}).text), /· 1 offline$/);
  assert.equal((room.context().get("state") as {control: Record<string, {state: string}>}).control.main?.state, "manual");
});

test("two zigbee2mqtt light nodes fed one room's light output: each acts on its own light and ignores the other's silently", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const {config: shared, broker} = withBroker({});
  const room = new (runtime(registerRoom).Constructor)({id: "room-2", targets: "[{\"id\":\"main\"},{\"id\":\"side\"}]", area: "hall", homeAssistant: "off"});
  const main = new (runtime(registerZ2mLight).Constructor)({...shared, id: "light-main", target: "main", baseTopic: "z2m", friendlyName: "hall-main"});
  const side = new (runtime(registerZ2mLight).Constructor)({...shared, id: "light-side", target: "side", baseTopic: "z2m", friendlyName: "hall-side"});
  for (const node of [room, main, side]) t.after(() => close(node));
  broker.connect();
  const port = (sent: unknown[], index: number) => sent.flatMap((envelope) => {
    const out = (envelope as Envelope)[index];
    return out === null || out === undefined ? [] : Array.isArray(out) ? out : [out];
  });

  const on = await receive<Envelope>(room, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 25}}});
  const command = port(on, 0)[0]!;
  const from = broker.published.length;
  assert.deepEqual(await receive<Envelope>(side, command), [], "nothing from the other light");
  await receive<Envelope>(main, command);
  assert.deepEqual(mqttOut(broker, from), [{topic: "z2m/hall-main/set", payload: {state: "ON", brightness: 64, transition: 1}, retain: false}]);
  assert.deepEqual([main.errors, side.errors], [[], []]);
  // The other light still works afterwards.
  const sentFrom = side.sent.length;
  broker.deliver("z2m/hall-side", JSON.stringify({state: "OFF"}));
  assert.deepEqual(port(side.sent.slice(sentFrom), 0).map((entry) => (entry.light as {kind: string}).kind), ["observed"]);
});

test("scene node: on and off from a flow and from Home Assistant, its switch, its status, and a deleted scene lets go", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const sceneRuntime = runtime(registerScene, {}, STORE);
  const {config, broker} = withBroker({id: "scene-ex", name: "Exercise mode", area: "lounge", safetyHours: 4, homeAssistant: "discovery", idScheme: "node",
    lights: JSON.stringify([{area: "lounge", target: "main", state: "OFF"}, {area: "lounge", target: "tv", state: "ON"}])});
  const node = new sceneRuntime.Constructor(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const port = (sent: unknown[], index: number) => sent.flatMap((envelope) => {
    const out = (envelope as Envelope)[index];
    return out === null || out === undefined ? [] : Array.isArray(out) ? out : [out];
  });

  sceneRuntime.events.emit("flows:started");
  broker.connect();
  const announced = mqttOut(broker).map(({topic, payload}) => [topic, typeof payload === "object" ? "config" : payload]);
  assert.deepEqual(announced, [
    ["homeassistant/switch/nrha_scene-ex_scene_exercise_mode/config", "config"],
    ["homeassistant/sensor/nrha_scene-ex_scene_exercise_mode_last_request/config", "config"],
    ["home/lounge/scene/exercise_mode/availability", "online"],
    ["home/lounge/scene/exercise_mode/state", "OFF"]
  ]);

  // From Home Assistant, through its Broker.
  let from = broker.published.length;
  const sentFrom = node.sent.length;
  broker.deliver("home/lounge/scene/exercise_mode/set", "ON");
  const on = node.sent.slice(sentFrom);
  assert.deepEqual(port(on, 0).map(({lighting}) => lighting), [
    {kind: "intent", area: "lounge", targets: ["main"], state: "OFF", owner: "scene:Exercise mode", source: "scene"},
    {kind: "intent", area: "lounge", targets: ["tv"], state: "ON", owner: "scene:Exercise mode", source: "scene"}
  ]);
  assert.deepEqual(port(on, 1), [{source: "pause", payload: true, owner: "scene:Exercise mode"}]);
  // On, for flows, on output 4; its answer names it on output 3.
  const state = (active: boolean, by?: string) => ({topic: "Exercise mode", payload: active,
    scene: {kind: "state", name: "Exercise mode", area: "lounge", active, ...(by ? {by} : {})}});
  assert.deepEqual(port(on, 3), [state(true)]);
  assert.deepEqual(port(on, 2).map(({scene}) => scene), [{kind: "answer", name: "Exercise mode", area: "lounge"}]);
  // A start while on: no state.
  assert.deepEqual(port(await receive(node, {scene: {kind: "start"}}), 3), []);
  // Its state, then its answer to Home Assistant's request as Last request.
  assert.deepEqual(mqttOut(broker, from)[0], {topic: "home/lounge/scene/exercise_mode/state", payload: "ON", retain: true});
  assert.deepEqual(mqttOut(broker, from).map(({topic, retain}) => [topic, retain]).slice(1), [["home/lounge/scene/exercise_mode/last-request", true]]);
  assert.equal((node.statuses.at(-1) as {text: string}).text, "on · 4h 0m left");

  // A redeploy with a context store: still on, its pause renewed, its lights not asked again.
  await close(node);
  from = broker.published.length;
  const after = new sceneRuntime.Constructor(config);
  sceneRuntime.events.emit("flows:started");
  await settle();
  assert.deepEqual(port(after.sent, 0), []);
  // Renewed as the flows start, once: its Broker's connect only announces (#287).
  assert.deepEqual(port(after.sent, 1), [{source: "pause", payload: true, owner: "scene:Exercise mode"}]);
  // Its state, once, as the flows start.
  assert.deepEqual(port(after.sent, 3), [state(true)]);
  assert.ok(mqttOut(broker, from).some(({topic, payload}) => topic === "home/lounge/scene/exercise_mode/state" && payload === "ON"));

  // Deleted while on: it lets go.
  const before = after.sent.length;
  sceneRuntime.flowNodeIds.delete("scene-ex");
  await new Promise<void>((resolve) => after.emit("close", true, resolve));
  const gone = after.sent.slice(before);
  assert.deepEqual(port(gone, 0).map(({lighting}) => lighting), [{kind: "release", area: "lounge", owner: "scene:Exercise mode", targets: ["main", "tv"], source: "scene"}]);
  assert.deepEqual(port(gone, 3), [state(false, "deleted")]);
  assert.deepEqual(port(gone, 1), [{source: "pause", payload: false, owner: "scene:Exercise mode"}]);
});

test("scene node: an end trigger from the flow names what ended it; anything else is refused, traced and said (#331)", async (t) => {
  const node = new (runtime(registerScene).Constructor)({id: "scene-bath", name: "Bath", safetyHours: 0, lights: "[{\"area\":\"bathroom\",\"target\":\"main\",\"state\":\"ON\",\"brightnessPct\":30}]"});
  t.after(() => close(node));
  await receive(node, {scene: {kind: "start"}});
  assert.equal((node.statuses.at(-1) as {text: string}).text, "on");
  assert.deepEqual(await receive(node, {payload: "ON"}), [], "not a scene message");
  assert.equal(traces(node).at(-1)?.reason, "not-a-scene-message");
  await receive(node, {payload: "ON"});
  assert.equal(node.warnings.filter((warning) => /a scene takes msg\.scene/.test(String(warning))).length, 1, "said once per deploy");
  const ended = await receive<Array<unknown[]>>(node, {scene: {kind: "end", by: "lights switched off"}});
  assert.equal((node.statuses.at(-1) as {text: string}).text, "off · ended by lights switched off · input not understood");
  // With no area, its state names it alone, and what ended it.
  assert.deepEqual(ended[0]?.[3], {topic: "Bath", payload: false, scene: {kind: "state", name: "Bath", active: false, by: "lights switched off"}});
});

test("scene node: settings it can't use are an invalid configuration naming them", () => {
  const Scene = runtime(registerScene).Constructor;
  for (const [settings, message] of [
    [{name: ""}, /name is required/],
    [{name: "Bath", lights: "[{\"area\":\"bathroom\",\"target\":\"main\"}]"}, /state must be ON or OFF/],
    [{name: "Bath", lights: "[{\"target\":\"main\",\"state\":\"ON\"}]"}, /needs an area/],
    [{name: "Bath", safetyHours: -2}, /safety timer/],
    [{name: "Bath", homeAssistant: "state"}, /area/]
  ] as const) {
    const node = new Scene({id: "bad-scene", ...settings});
    assert.match(String(node.errors[0]), message, JSON.stringify(settings));
  }
});
