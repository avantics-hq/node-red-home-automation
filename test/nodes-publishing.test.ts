"use strict";

// What every node shares: Broker publishing and Home Assistant discovery,
// availability, entity cleanup, settings checks, refusals said not dropped,
// messages by wire, and 7.0's renames.

import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {resolve} from "node:path";
import test from "node:test";
import type {Node, NodeDef, NodeInitializer} from "node-red";
import {onInput, runReducer} from "../nodes/adapter";
import {inputNotice} from "../nodes/input-notice";
import registerActivityLighting from "../nodes/activity-lighting-controller";
import registerBacklighting from "../nodes/backlighting-controller";
import registerTheatreActivity from "../nodes/theatre-activity-controller";
import registerTheatreStateContract from "../nodes/theatre-state-contract";
import registerAvr from "../nodes/avr-controller";
import registerCover from "../nodes/cover-controller";
import registerDisplay from "../nodes/display-mode-controller";
import registerMotion from "../nodes/motion-policy";
import registerSwitch from "../nodes/switch-policy";
import registerOccupancy from "../nodes/occupancy-fusion";
import registerRoom from "../nodes/room-controller";
import registerCircadian from "../nodes/circadian-policy";
import registerHouse from "../nodes/house-schedule";
import registerCoverComfort from "../nodes/cover-comfort-policy";
import registerZ2mLight from "../nodes/z2m-light";
import registerHouseMqtt from "../nodes/house-schedule-mqtt";
import registerShellyCover from "../nodes/shelly-cover";
import registerShellySwitch from "../nodes/shelly-switch";
import registerZ2mCover from "../nodes/z2m-cover";
import registerWled from "../nodes/wled";
import registerZ2mSensor from "../nodes/z2m-sensor";
import registerZ2mPower from "../nodes/z2m-power";
import registerAlertHub from "../nodes/alert-hub";
import registerApolloRPro1 from "../nodes/apollo-r-pro-1";
import registerEverythingPresenceOne from "../nodes/everything-presence-one";
import registerScene from "../nodes/scene";
import {refusal} from "../lib/bounded-trace";
import registerSonyBravia from "../nodes/sony-bravia";
import registerShellyPower from "../nodes/shelly-power";
import {fakeBroker} from "./helpers/fake-broker";
import registerSource from "../nodes/source-capability-controller";
import {transitionActivityLighting} from "../lib/activity-lighting-controller";
import {transitionAvr} from "../lib/avr-controller";
import {transitionBacklighting} from "../lib/backlighting-controller";
import {transitionDisplay} from "../lib/display-mode-controller";
import {transitionSource} from "../lib/source-capability-controller";
import {RuntimeNode, SendEnvelope, STORE, builtNodes, runtime, receive, close, withBroker, mqttOut, settle, stopped, traces, motionConfig, displayConfig, londonLocation} from "./helpers/node-runtime";
import {receiverReads, receiverText} from "./helpers/receiver";

test("a flow startup after the construction startup changes nothing but repeats discovery", () => {
  // Same clock for both, so a harmless second startup reproduces the first exactly.
  const now = new Date("2026-11-21T10:00:00Z");
  const later = new Date("2026-11-21T10:05:00Z");
  const twice = (
    name: string,
    transition: (saved: unknown, msg: Record<string, unknown>, config: unknown, at: Date) => {state: unknown; commands: unknown; events: unknown},
    key: string,
    config: unknown,
    intent: Record<string, unknown>
  ) => {
    const pending = transition(undefined, {[key]: {kind: "intent", requestId: name, generation: 1, ...intent}}, config, now).state;
    const first = transition(pending, {[key]: {kind: "startup"}}, config, later);
    const second = transition(first.state, {[key]: {kind: "startup"}}, config, later);
    assert.deepEqual(second.state, first.state, name);
    assert.deepEqual(second.commands, first.commands, name);
    assert.deepEqual(second.events, first.events, name);
  };
  type Loose = Parameters<typeof twice>[1];
  twice("activity", transitionActivityLighting as unknown as Loose, "activityLighting", {
    profiles: {tv: {targets: ["wall"], values: {brightnessPct: 25}}}, confirmationTimeoutMs: 15000, maxAttempts: 2
  }, {profile: "tv"});
  twice("backlighting", transitionBacklighting as unknown as Loose, "backlighting", {
    pollMs: 2000, confirmationTimeoutMs: 15000, maxAttempts: 2
  }, {power: "on"});
  twice("source", transitionSource as unknown as Loose, "sourceCapability", {
    sources: {streamer: {activation: "command", deactivation: "command", confirmation: "active"}},
    pollMs: 2000, confirmationTimeoutMs: 15000, maxAttempts: 2
  }, {sourceId: "streamer", action: "activate"});
  twice("avr", transitionAvr as unknown as Loose, "avr", {
    area: "lounge", sources: {shield: "SAT/CBL", playstation: "GAME"}, retryMs: 1000, maxAttempts: 3, minVolumeDb: -80, maxVolumeDb: -20
  }, {power: "on", source: "playstation"});
  twice("display", transitionDisplay as unknown as Loose, "display", {
    screenOpenPosition: 82, screenTolerance: 2, pollMs: 1000, queryTimeoutMs: 1000, tvTimeoutMs: 4000,
    screenTimeoutMs: 5000, projectorWarmupMs: 4000, projectorMinimumWarmupMs: 3000, projectorShutdownConfirmMs: 2000,
    projectorCooldownMs: 5000, maxAttempts: 2, projectorOnWatts: 20, projectorOffWatts: 10, projectorPowerFallback: false
  }, {mode: "projector"});
});

test("a source the motion policy doesn't take, such as global-enabled, is refused visibly: not acted on, a warning once, a note (D6)", async (t) => {
  const motionRuntime = runtime(registerMotion);
  const motion = new motionRuntime.Constructor({id: "motion-global", area: "", onTargets: "[\"main\"]", offTargets: "[\"main\"]"});
  t.after(() => close(motion));
  await receive(motion, {source: "area-enabled", payload: true});
  assert.deepEqual(motion.warnings, [], "area-enabled is fine");
  await receive(motion, {source: "global-enabled", payload: false});
  await receive(motion, {source: "global-enabled", payload: true});
  assert.equal(motion.warnings.length, 1, "once per deploy");
  assert.match(String(motion.warnings[0]), /^msg\.source "global-enabled" isn't one a motion lighting policy takes, so it isn't acted on: send occupancy, illuminance, area-enabled/);
  assert.match((motion.statuses.at(-1) as {text: string}).text, / · unsupported input not used$/);
  assert.equal((motion.context().get("state") as {areaEnabled: boolean}).areaEnabled, true, "nothing changed");
});

test("7.0: a device node with no Broker is an invalid configuration; a logic node set to publish without one keeps running, publishing nothing, and says so (E1)", async (t) => {
  // A device node, whose whole job is MQTT.
  const cover = new (runtime(registerZ2mCover).Constructor)({id: "cover-no-broker", baseTopic: "z2m", friendlyName: "test-cover"});
  assert.match(String(cover.errors[0]), /^invalid configuration: choose its MQTT broker: a node that talks MQTT needs one/);
  const notPublishing = (warning: unknown) => /Publish is on but this node has no Broker, so it publishes nothing/.test(String(warning));
  // A room set to publish, and no Broker.
  const room = new (runtime(registerRoom).Constructor)({id: "room-no-broker", area: "test", targets: "[{\"id\":\"main\"}]", homeAssistant: "state"});
  t.after(() => close(room));
  assert.deepEqual(room.errors, [], "still valid");
  assert.equal(room.warnings.filter(notPublishing).length, 1, "said once");
  // It still controls its lights.
  for (let i = 0; i < 2; i += 1) {
    const sent = await receive<SendEnvelope>(room, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "wall"}});
    const commands = sent.flatMap((envelope) => (envelope as unknown as Array<Array<{light?: {kind: string; target: string; state: string}}> | null>)[0] ?? []);
    assert.deepEqual(commands.map(({light}) => [light?.kind, light?.target, light?.state]), [["command", "main", "ON"]]);
    assert.ok(sent.every((envelope) => (envelope as unknown[]).length === 3), "no output 1 since 7.0 (renamed); its Answers last");
  }
  assert.equal(room.warnings.filter(notPublishing).length, 1, "once per deploy");
  assert.match((room.statuses.at(-1) as {text: string}).text, / · not publishing: choose a Broker$/);
  // A publishing logic node, the same.
  const motion = new (runtime(registerMotion).Constructor)({id: "motion-no-broker", ...motionConfig, homeAssistant: "state"});
  t.after(() => close(motion));
  assert.deepEqual(motion.errors, []);
  await receive(motion, {source: "area-enabled", payload: false});
  assert.equal((motion.context().get("state") as {areaEnabled: boolean}).areaEnabled, false, "it still acts on its input");
  assert.equal(motion.warnings.filter(notPublishing).length, 1);
  // Publish off: nothing said.
  const quiet = new (runtime(registerRoom).Constructor)({id: "room-quiet", area: "test", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  t.after(() => close(quiet));
  assert.deepEqual([quiet.errors, quiet.warnings.filter(notPublishing)], [[], []]);
});

test("7.0: a Status node's message is never a node's startup: refused visibly, with a Broker or without (D14)", async (t) => {
  const connected = {status: {fill: "green", shape: "dot", text: "node-red:common.status.connected", source: {id: "mqtt-out", type: "mqtt out", name: ""}}};
  const refusedWarning = (warning: unknown) => /a Status node's message isn't used: a node runs its startup as its Broker connects/.test(String(warning));
  const quiet = new (runtime(registerRoom).Constructor)({id: "room-status-quiet", area: "test", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  const motion = new (runtime(registerMotion).Constructor)({id: "motion-status-quiet", ...motionConfig, homeAssistant: "off"});
  for (const node of [quiet, motion]) {
    t.after(() => close(node));
    assert.deepEqual(node.errors, []);
    for (let i = 0; i < 2; i += 1) assert.deepEqual(await receive(node, connected), []);
    assert.equal(node.warnings.filter(refusedWarning).length, 1, "said once per deploy");
    assert.match((node.statuses.at(-1) as {text: string}).text, /Status node not used$/);
  }
});

test("every adapter shows the same badge for a configuration it cannot use, and logs why", () => {
  // One badge text lets people, and the Node-RED smoke, spot any broken node;
  // the reason goes to node.error.
  const broken: Array<[string, NodeInitializer, Record<string, unknown>, RegExp]> = [
    ["activity lighting", registerActivityLighting, {area: "room", profiles: "{not json"}, /JSON/],
    ["source capability", registerSource, {area: "room", sources: "{not json"}, /JSON/],
    ["theatre activity", registerTheatreActivity, {area: "room", activityProfiles: "{not json"}, /JSON/],
    ["theatre state contract", registerTheatreStateContract, {area: "room", activities: "{not json"}, /./],
    ["display", registerDisplay, {area: "room", pollMs: "often"}, /poll interval must be a number/],
    ["sony bravia", registerSonyBravia, {host: ""}, /host/],
    ["motion", registerMotion, {area: "room", onTargets: "[1]"}, /targets/],
    ["switch", registerSwitch, {area: "room", targets: "{not json"}, /JSON|targets/]
  ];
  for (const [name, register, config, reason] of broken) {
    const node = new (runtime(register).Constructor)(config);
    assert.deepEqual(node.statuses.at(-1), {fill: "red", shape: "ring", text: "invalid configuration"}, name);
    assert.equal(node.errors.length, 1, name);
    assert.match(String(node.errors[0]), /^invalid configuration: /, name);
    assert.match(String(node.errors[0]), reason, name);
  }
});

test("an emptied or non-numeric number setting is an invalid configuration that names the setting", () => {
  // One node per family; the setting is otherwise valid config for that node.
  const cases: Array<[string, NodeInitializer, Record<string, unknown>, string]> = [
    ["receiver", registerAvr, {area: "a", sources: "{}", retryMs: ""}, "retry interval"],
    ["display", registerDisplay, {area: "a", tvTimeoutMs: "  "}, "TV timeout"],
    ["source", registerSource, {area: "a", sources: "{\"streamer\":{\"activation\":\"command\",\"deactivation\":\"command\",\"confirmation\":\"active\"}}", pollMs: "abc"}, "poll interval"],
    ["backlighting", registerBacklighting, {area: "a", target: "backlight", maxAttempts: ""}, "max attempts"],
    ["activity lighting", registerActivityLighting, {area: "a", profiles: "{\"off\":{\"targets\":[],\"values\":{}}}", confirmationTimeoutMs: ""}, "confirmation timeout"],
    ["room", registerRoom, {area: "a", targets: "[]", initialTransitionSeconds: "", homeAssistant: "off"}, "initial transition"],
    ["circadian", registerCircadian, {refreshSeconds: ""}, "restyle interval"],
    ["motion", registerMotion, {area: "a", onTargets: "[\"main\"]", defaultDelaySeconds: "abc"}, "vacancy delay"],
    ["switch", registerSwitch, {area: "a", targets: "[\"main\"]", switchWindowMs: ""}, "switch window"],
    ["theatre activity", registerTheatreActivity, {area: "a", freshnessMs: "", activityProfiles: JSON.stringify({
      off: {display: {mode: "off"}, avr: {power: "standby"}, source: {action: "deactivate", readiness: "optional"}, lighting: {profile: "off"}, backlighting: {power: "off"}}
    })}, "freshness"],
    ["theatre state contract", registerTheatreStateContract, {area: "a", activities: "[\"off\"]", sloWindowSize: ""}, "SLO window"]
  ];
  for (const [name, register, config, label] of cases) {
    const node = new (runtime(register, {tvPsk: "key"}).Constructor)(config);
    assert.deepEqual(node.statuses.at(-1), {fill: "red", shape: "ring", text: "invalid configuration"}, name);
    assert.deepEqual(node.errors.map(String), [`invalid configuration: ${label} must be a number`], name);
  }
});

test("a number setting absent from an older saved flow takes its default; a typed 0 is kept", async (t) => {
  const node = new (runtime(registerMotion).Constructor)({area: "hall", onTargets: "[\"main\"]", defaultIlluminanceCutoff: "0"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  await receive(node, {source: "motion", payload: true});
  const state = node.context().get("state") as {delaySeconds: number; illuminanceCutoff: number};
  assert.equal(state.delaySeconds, 120, "absent: the default");
  assert.equal(state.illuminanceCutoff, 0, "typed 0 is kept");
});

test("every other node runs with no area, and reports none instead of a made-up one", async (t) => {
  const backlighting = new (runtime(registerBacklighting).Constructor)({target: "backlight"});
  t.after(() => close(backlighting));
  assert.deepEqual(backlighting.errors, []);
  await receive(backlighting, {backlighting: {kind: "intent", requestId: "r1", generation: 1, power: "on"}});
  assert.equal(traces(backlighting).at(-1)?.area, "");

  const receiver = new (runtime(registerAvr).Constructor)({sources: "{\"shield\":\"SAT/CBL\"}"});
  t.after(() => close(receiver));
  assert.deepEqual(receiver.errors, []);
  const sent = await receive<SendEnvelope>(receiver, {avr: {kind: "intent", requestId: "r1", generation: 1, power: "on"}});
  const events = sent.flatMap((envelope) => envelope[1] ?? []);
  assert.ok(events.length > 0);
  for (const event of events as Array<{avr?: {area?: string}}>) if (event.avr) assert.equal(event.avr.area, "");

  const theatre = new (runtime(registerTheatreActivity).Constructor)({activityProfiles: JSON.stringify({
    off: {display: {mode: "off"}, avr: {power: "standby"}, source: {action: "deactivate", readiness: "optional"}, lighting: {profile: "off"}, backlighting: {power: "off"}}
  })});
  t.after(() => close(theatre));
  assert.deepEqual(theatre.errors, []);
  const state = await receive<SendEnvelope>(theatre, {theatre: {kind: "intent", requestId: "r1", generation: 1, activity: "off"}});
  const snapshot = state.flatMap((envelope) => envelope[1] ?? []).find((message) => message.theatre?.kind === "state");
  assert.equal(snapshot?.theatre?.area, "");

  // The rest may reject {} for other settings, but never for the area. A node
  // that rejected its configuration started nothing, so only started ones close.
  for (const register of [registerActivityLighting, registerDisplay, registerMotion, registerSwitch, registerOccupancy, registerSource]) {
    const node = new (runtime(register).Constructor)({});
    // Occupancy keeps no timers and registers no close handler.
    if (node.errors.length === 0 && register !== registerOccupancy) t.after(() => close(node));
    assert.equal(node.errors.some((error) => /area/.test(String(error))), false);
  }
});

test("a room controller with publishing off and no area still commands its lights, and publishes nothing else", async (t) => {
  const node = new (runtime(registerRoom).Constructor)({
    homeAssistant: "off",
    discovery: false,
    targets: "[{\"id\":\"main\"}]"
  });
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const startup = await receive<Array<Array<{topic?: string}>>>(node, {lighting: {kind: "startup"}});
  const on = await receive<Array<Array<{topic?: string; payload?: Record<string, unknown>}>>>(node, {
    lighting: {kind: "intent", targets: ["main"], state: "ON", source: "motion"}
  });
  const circadian = await receive<Array<Array<{topic?: string}>>>(node, {lighting: {kind: "circadian", enabled: false}});
  // No publications output since 7.0; its light's command and reading request on output 1, for its adapter.
  const outputs = (sent: unknown[], port: number) => sent.flatMap((envelope) => (envelope as Array<unknown[] | null>)[port] ?? []);
  assert.ok([...startup, ...on, ...circadian].every((envelope) => (envelope as unknown[]).length === 3), "three outputs");
  assert.deepEqual(outputs(startup, 0), [{payload: undefined, light: {kind: "observe", target: "main"}}]);
  assert.deepEqual((outputs(on, 0) as Array<{light: {kind: string; target: string; state: string}}>).map(({light}) => [light.kind, light.target, light.state]),
    [["command", "main", "ON"]]);
});

test("publish settings: the area is required only when something named after it is published", async (t) => {
  const room = runtime(registerRoom).Constructor;
  const targets = "[{\"id\":\"main\"}]";
  for (const settings of [{homeAssistant: "state"}, {homeAssistant: "discovery"}]) {
    const node = new room({targets, ...settings});
    assert.deepEqual(node.errors.map(String), ["invalid configuration: area is required"], JSON.stringify(settings));
  }
  // Off, or not set (which is off): no area needed.
  for (const settings of [{homeAssistant: "off"}, {}]) {
    const quiet = new room({targets, ...settings});
    t.after(() => close(quiet));
    assert.deepEqual(quiet.errors, [], JSON.stringify(settings));
  }

  const contract = runtime(registerTheatreStateContract).Constructor;
  const base = {activities: "[\"off\"]"};
  for (const settings of [{}, {discovery: true, baseTopic: "media/theatre"}, {discovery: false}]) {
    const node = new contract({...base, ...settings});
    assert.deepEqual(node.errors.map(String), ["invalid configuration: area is required"], JSON.stringify(settings));
  }
  const topicOnly = new contract(withBroker({...base, discovery: false, baseTopic: "media/theatre"}).config);
  t.after(() => close(topicOnly));
  assert.deepEqual(topicOnly.errors, []);
  const clearing = withBroker({...base, area: "hall", discovery: "false"});
  const clearingNode = new contract(clearing.config);
  t.after(() => close(clearingNode));
  clearing.broker.connect();
  const discoveryMessages = mqttOut(clearing.broker).filter((message) => message.topic.startsWith("homeassistant/"));
  assert.ok(discoveryMessages.length > 0 && discoveryMessages.every((message) => message.payload === ""), "discovery off clears its entries");
});

test("publish settings: not set is off; an old publishState or discovery switched on, with no Publish, is an invalid configuration naming what to do", async (t) => {
  const room = runtime(registerRoom).Constructor;
  const targets = "[{\"id\":\"main\"}]";
  const discoveryOf = async (settings: Record<string, unknown>) => {
    const {config, broker} = withBroker({targets, area: "hall", ...settings});
    const node = new room(config);
    t.after(() => close(node));
    assert.deepEqual(node.errors, []);
    broker.connect();
    const entry = mqttOut(broker).find((message) => message.topic === "homeassistant/sensor/hall_main_control/config");
    return entry ? (typeof entry.payload === "object" ? "published" : "cleared") : "none";
  };
  assert.equal(await discoveryOf({homeAssistant: "discovery"}), "published");
  assert.equal(await discoveryOf({homeAssistant: "state"}), "cleared");
  assert.equal(await discoveryOf({}), "none", "not set: off");
  // Both old settings off mean off, as not set does.
  assert.equal(await discoveryOf({publishState: false, discovery: false}), "none");
  for (const old of [{publishState: true, discovery: true}, {publishState: true}, {discovery: true}, {publishState: "true"}]) {
    const node = new room(withBroker({targets, area: "hall", ...old}).config);
    assert.match(String(node.errors[0]), /^invalid configuration: re-save this node: it has the older publishState and discovery settings in place of Publish/, JSON.stringify(old));
  }
});

test("an emptied JSON or text setting is an invalid configuration that names the setting", () => {
  const cases: Array<[string, NodeInitializer, Record<string, unknown>, string]> = [
    ["receiver", registerAvr, {sources: ""}, "sources must be valid JSON"],
    ["source", registerSource, {sources: "{broken"}, "sources must be valid JSON"],
    ["activity lighting", registerActivityLighting, {profiles: "{\"off\":{\"targets\":[],\"values\":{}}}", owner: ""}, "owner is required"],
    ["room", registerRoom, {targets: "", homeAssistant: "off"}, "targets must be valid JSON"],
    ["motion", registerMotion, {onTargets: "[\"main\"]", offTargets: ""}, "off targets must be valid JSON"],
    ["switch", registerSwitch, {targets: ""}, "targets must be valid JSON"],
    ["occupancy", registerOccupancy, {presenceMode: "always"}, "presence sensor must be none or hold"],
    ["theatre activity", registerTheatreActivity, {activityProfiles: ""}, "activity profiles must be valid JSON"],
    ["theatre state contract", registerTheatreStateContract, {area: "a", activities: "[\"off\"]", discoveryPrefix: ""}, "discovery prefix is required"]
  ];
  for (const [name, register, config, reason] of cases) {
    const node = new (runtime(register, {tvPsk: "key"}).Constructor)(config);
    assert.deepEqual(node.statuses.at(-1), {fill: "red", shape: "ring", text: "invalid configuration"}, name);
    assert.deepEqual(node.errors.map(String), [`invalid configuration: ${reason}`], name);
  }
});

test("discovery basics: the room checks a publishing area and uses its discovery prefix", async (t) => {
  const room = runtime(registerRoom).Constructor;
  const targets = "[{\"id\":\"main\"}]";
  for (const settings of [{homeAssistant: "state"}, {homeAssistant: "discovery"}]) {
    const node = new room({targets, area: "!!!", ...settings});
    assert.deepEqual(node.errors.map(String), ["invalid configuration: area must contain a letter or digit"], JSON.stringify(settings));
  }
  const contract = new (runtime(registerTheatreStateContract).Constructor)({area: "!!!", activities: "[\"off\"]"});
  assert.deepEqual(contract.errors.map(String), ["invalid configuration: area must contain a letter or digit"]);
  const emptiedPrefix = new room(withBroker({targets, area: "hall", discoveryPrefix: " ", homeAssistant: "discovery"}).config);
  assert.deepEqual(emptiedPrefix.errors.map(String), ["invalid configuration: discovery prefix is required"]);

  // A room that publishes nothing may use any label.
  const quiet = new room({targets, area: "Living Room", homeAssistant: "off"});
  t.after(() => close(quiet));
  assert.deepEqual(quiet.errors, []);

  const {config, broker} = withBroker({targets, area: "hall", discoveryPrefix: "ha", homeAssistant: "discovery"});
  const prefixed = new room(config);
  t.after(() => close(prefixed));
  broker.connect();
  const entry = mqttOut(broker).find((message) => message.topic === "ha/sensor/hall_main_control/config");
  assert.equal(((entry?.payload as Record<string, unknown> | undefined)?.origin as {name?: string} | undefined)?.name, "@avantics/node-red-home-automation");
});

test("availability: publishing nodes publish a retained offline as they stop", async () => {
  const targets = "[{\"id\":\"main\"}]";
  const publishedOnClose = async (register: NodeInitializer, settings: Record<string, unknown>) => {
    const {config, broker} = withBroker(settings);
    const node = new (runtime(register).Constructor)(config);
    assert.deepEqual(node.errors, []);
    broker.connect();
    const before = broker.published.length;
    const sentBefore = node.sent.length;
    await close(node);
    assert.deepEqual(node.sent.slice(sentBefore), [], "nothing on its outputs");
    return mqttOut(broker, before);
  };
  assert.deepEqual(await publishedOnClose(registerRoom, {targets, area: "hall", homeAssistant: "discovery"}),
    [{topic: "home/hall/lighting/availability", payload: "offline", retain: true}]);
  assert.deepEqual(await publishedOnClose(registerTheatreStateContract, {area: "den", activities: "[\"off\"]", discovery: false}),
    [{topic: "home/den/theatre/availability", payload: "offline", retain: true}]);
  const quiet = new (runtime(registerRoom).Constructor)({targets, area: "hall", homeAssistant: "off"});
  const sentBefore = quiet.sent.length;
  await close(quiet);
  assert.deepEqual(quiet.sent.slice(sentBefore), [], "a room that publishes nothing sends nothing");
});

test("availability: a node redeployed on its own is available again without a startup message", async (t) => {
  const online = (broker: ReturnType<typeof fakeBroker>, from: number) =>
    mqttOut(broker, from).filter(({topic, payload}) => topic.endsWith("/availability") && payload === "online");
  const targets = "[{\"id\":\"main\"}]";
  for (const [register, settings, topic] of [
    [registerRoom, {targets, area: "hall", homeAssistant: "discovery"}, "home/hall/lighting/availability"],
    [registerTheatreStateContract, {area: "lounge", activities: "[\"off\"]"}, "home/lounge/theatre/availability"]
  ] as const) {
    const nodeRuntime = runtime(register);
    const {config, broker} = withBroker(settings as Record<string, unknown>);
    const before = new nodeRuntime.Constructor(config);
    broker.connect();
    await close(before);
    assert.equal(mqttOut(broker).at(-1)?.payload, "offline");
    // Node-RED reconstructs the node, its Broker still connected.
    const from = broker.published.length;
    const after = new nodeRuntime.Constructor(config);
    t.after(() => close(after));
    await settle();
    nodeRuntime.events.emit("flows:started");
    assert.deepEqual(online(broker, from).map((message) => message.topic), [topic]);
    nodeRuntime.events.emit("flows:started");
    assert.equal(online(broker, from).length, 1, "once per construction");
    assert.deepEqual(after.sent.filter((envelope) => JSON.stringify(envelope).includes("availability")), [], "nothing on its outputs");
  }

  // A node closed before its Broker connects announces nothing.
  const {config, broker} = withBroker({area: "den", activities: "[\"off\"]"});
  const closedEarly = new (runtime(registerTheatreStateContract).Constructor)(config);
  await close(closedEarly);
  broker.connect();
  assert.deepEqual(online(broker, 0), []);
});

test("ID schemes: a saved node keeps its area-named entities; a new node names them after itself", async (t) => {
  const targets = "[{\"id\":\"main\"}]";
  const room = runtime(registerRoom).Constructor;
  const discoveryOf = async (settings: Record<string, unknown>) => {
    const {config, broker} = withBroker({targets, area: "hall", homeAssistant: "discovery", ...settings});
    const node = new room(config);
    t.after(() => close(node));
    assert.deepEqual(node.errors, []);
    broker.connect();
    // The first entry it announces (its old circadian entries come first, cleared).
    const entry = mqttOut(broker).find((message) => message.topic.endsWith("/config") && message.payload !== "");
    const payload = entry?.payload as {unique_id: string; default_entity_id: string; device: {identifiers: string[]}};
    return [entry?.topic, payload.unique_id, payload.default_entity_id, payload.device.identifiers[0]];
  };
  const entityId = ["sensor", "hall_main_control"].join(".");
  assert.deepEqual(await discoveryOf({id: "saved1"}),
    ["homeassistant/sensor/hall_main_control/config", "hall_main_control", entityId, "nodered_hall_lighting"],
    "no idScheme: as every room published before");
  assert.deepEqual(await discoveryOf({id: "saved2", idScheme: null}),
    ["homeassistant/sensor/hall_main_control/config", "hall_main_control", entityId, "nodered_hall_lighting"]);
  assert.deepEqual(await discoveryOf({id: "new1", idScheme: "node"}),
    ["homeassistant/sensor/nrha_new1_main_control/config", "nrha_new1_main_control", entityId, "nrha_new1"],
    "a new node: named after the node, with the same entity ID");
  const junk = new room(withBroker({targets, area: "hall", idScheme: "random"}).config);
  assert.deepEqual(junk.errors.map(String), ["invalid configuration: ID scheme must be area or node"]);

  const contract = runtime(registerTheatreStateContract).Constructor;
  const {config, broker} = withBroker({id: "c9", idScheme: "node", area: "lounge", activities: "[\"off\"]"});
  const theatre = new contract(config);
  t.after(() => close(theatre));
  broker.connect();
  const topics = mqttOut(broker).map((message) => message.topic);
  assert.ok(topics.includes("homeassistant/select/nrha_c9_theatre_activity/config"), topics.join());
});

// The circadian entries a room published before 6.0, and its light entities
// while its Home Assistant lights are off, cleared at its every start: not a
// test of what it clears after a change.
const CLEARED_AT_EVERY_START = /(circadian_lighting|_sleep|_wake_time|_bed_time)\/config$|\/light\/[^/]+\/config$/;

test("ID schemes: after an area change, a node clears the retained topics it no longer publishes", async (t) => {
  const targets = "[{\"id\":\"main\"}]";
  const topicsCleared = async (idScheme: string | null) => {
    const room = runtime(registerRoom, {}, STORE).Constructor;
    const {config, broker} = withBroker({id: "r1", targets, homeAssistant: "discovery", idScheme});
    const cleared = (from: number) => mqttOut(broker, from)
      .filter(({topic, payload}) => payload === "" && !CLEARED_AT_EVERY_START.test(topic)).map(({topic, payload}) => [topic, payload]);
    const first = new room({...config, area: "hall"});
    broker.connect();
    await close(first);
    // Each built with its Broker connected: it starts at once.
    let from = broker.published.length;
    const unchanged = new room({...config, area: "hall"});
    await settle();
    assert.deepEqual(cleared(from), [], "nothing changed: no clears");
    await close(unchanged);
    from = broker.published.length;
    const renamed = new room({...config, area: "den"});
    t.after(() => close(renamed));
    await settle();
    return cleared(from);
  };
  // A new node keeps its discovery topic, which now points at home/den.
  assert.deepEqual(await topicsCleared("node"), [
    ["home/hall/lighting/availability", ""],
    ["home/hall/lighting/main/control", ""]
  ]);
  // A saved node's discovery topic is named after the area, so it moves too
  // and the old entry is cleared, rather than left behind as before.
  assert.deepEqual(await topicsCleared(null), [
    ["homeassistant/sensor/hall_main_control/config", ""],
    ["home/hall/lighting/availability", ""],
    ["home/hall/lighting/main/control", ""]
  ]);
});

test("discovery: a room announces its Home Assistant entries as its Broker connects, without a startup message, and again after a modified deploy", async (t) => {
  const targets = "[{\"id\":\"main\"}]";
  const roomRuntime = runtime(registerRoom);
  const entries = (broker: ReturnType<typeof fakeBroker>, from = 0) => mqttOut(broker, from)
    .filter(({topic, payload}) => topic.endsWith("/config") && typeof payload === "object" && payload !== null)
    .map(({topic}) => topic);
  // Its control sensor; its circadian entities are the circadian lighting policy's since 6.0.
  const announced = ["homeassistant/sensor/hall_main_control/config"];
  const {config, broker} = withBroker({targets, area: "hall", homeAssistant: "discovery"});
  const first = new roomRuntime.Constructor(config);
  broker.connect();
  assert.deepEqual(entries(broker), announced);
  const online = mqttOut(broker).findIndex(({topic, payload}) => topic === "home/hall/lighting/availability" && payload === "online");
  assert.ok(online > mqttOut(broker).findIndex(({topic}) => topic === announced[0]), "the entries come before the room shows as available");
  // A modified deploy reconstructs the node, which announces again.
  await close(first);
  let from = broker.published.length;
  const modified = new roomRuntime.Constructor({...config, targets: targets.replace("main", "lamp")});
  t.after(() => close(modified));
  await settle();
  assert.deepEqual(entries(broker, from), ["homeassistant/sensor/hall_lamp_control/config"]);

  // The startup message still announces them, as before.
  from = broker.published.length;
  await receive(modified, {lighting: {kind: "startup"}});
  assert.deepEqual(entries(broker, from), ["homeassistant/sensor/hall_lamp_control/config"]);

  // Discovery off: no entries announced.
  const quiet = withBroker({id: "off", targets, area: "hall", homeAssistant: "state"});
  const off = new roomRuntime.Constructor(quiet.config);
  t.after(() => close(off));
  quiet.broker.connect();
  assert.deepEqual(entries(quiet.broker), []);
});

test("discovery: a theatre state contract announces its Home Assistant entries as its Broker connects, without a startup message, and again after a modified deploy", async (t) => {
  const contractRuntime = runtime(registerTheatreStateContract);
  const entries = (broker: ReturnType<typeof fakeBroker>, from = 0) => mqttOut(broker, from)
    .filter(({topic, payload}) => topic.endsWith("/config") && payload !== "").map(({topic}) => topic);
  const {config, broker} = withBroker({id: "t1", idScheme: "node", area: "lounge", activities: "[\"off\",\"tv\"]", discovery: true});
  const first = new contractRuntime.Constructor(config);
  broker.connect();
  const announced = entries(broker);
  assert.ok(announced.includes("homeassistant/select/nrha_t1_theatre_activity/config"), announced.join());
  assert.equal(mqttOut(broker).filter(({payload}) => payload !== "").at(-1)?.topic, "home/lounge/theatre/availability",
    "the entries come before it shows as available");
  // A modified deploy reconstructs the node, which announces again.
  await close(first);
  let from = broker.published.length;
  const modified = new contractRuntime.Constructor({...config, activities: "[\"off\",\"tv\",\"projector\"]"});
  t.after(() => close(modified));
  await settle();
  assert.deepEqual(entries(broker, from), announced);
  const select = mqttOut(broker, from).find(({topic}) => topic === "homeassistant/select/nrha_t1_theatre_activity/config");
  assert.deepEqual((select?.payload as {options?: string[]}).options, ["off", "tv", "projector"], "with the new settings");

  // The startup message still announces the same entries, as before.
  from = broker.published.length;
  await receive(modified, {theatreStateContract: {kind: "startup"}});
  assert.deepEqual(entries(broker, from), announced);

  // Discovery off: no entries announced.
  const quiet = withBroker({...config, id: "t2", discovery: false});
  const off = new contractRuntime.Constructor(quiet.config);
  t.after(() => close(off));
  quiet.broker.connect();
  assert.deepEqual(entries(quiet.broker), []);
});

test("ID schemes: after a redeploy that changes the area, the old topics are cleared as it starts", async (t) => {
  const targets = "[{\"id\":\"main\"}]";
  const roomRuntime = runtime(registerRoom, {}, STORE);
  const {config, broker} = withBroker({id: "r5", idScheme: "node", targets, homeAssistant: "discovery"});
  const first = new roomRuntime.Constructor({...config, area: "hall"});
  broker.connect();
  await close(first);
  let from = broker.published.length;
  // No startup message: its Broker's connect is enough.
  const renamed = new roomRuntime.Constructor({...config, area: "den"});
  t.after(() => close(renamed));
  await settle();
  const started = mqttOut(broker, from);
  assert.deepEqual(started.map(({topic, payload}) => [topic, typeof payload === "object" ? "entry" : payload]), [
    ["home/hall/lighting/availability", ""],
    ["home/hall/lighting/main/control", ""],
    ["homeassistant/sensor/nrha_r5_main_control/config", "entry"],
    ["homeassistant/light/nrha_r5_main_light/config", ""],
    ["homeassistant/light/nrha_r5_lights/config", ""],
    ["home/den/lighting/availability", "online"],
    ["home/den/lighting/main/control", "entry"]
  ]);
  // A startup message then clears nothing more.
  from = broker.published.length;
  await receive(renamed, {lighting: {kind: "startup"}});
  assert.deepEqual(mqttOut(broker, from).filter(({topic, payload}) => payload === "" && !CLEARED_AT_EVERY_START.test(topic)), [], "settled: no clears");

  const contractRuntime = runtime(registerTheatreStateContract, {}, STORE);
  const contractBroker = withBroker({id: "c5", area: "lounge", activities: "[\"off\"]"});
  const before = new contractRuntime.Constructor(contractBroker.config);
  contractBroker.broker.connect();
  await close(before);
  from = contractBroker.broker.published.length;
  const moved = new contractRuntime.Constructor({...contractBroker.config, baseTopic: "media/theatre"});
  t.after(() => close(moved));
  await settle();
  const topics = mqttOut(contractBroker.broker, from).map((message) => [message.topic, message.payload]);
  assert.ok(topics.some(([topic, payload]) => topic === "home/lounge/theatre/current" && payload === ""), JSON.stringify(topics));
  assert.deepEqual(topics.at(-1), ["media/theatre/availability", "online"]);
});

test("entity cleanup: a deleted node clears what it published; a disabled or redeployed one doesn't", async () => {
  const targets = "[{\"id\":\"main\"}]";
  const roomRuntime = runtime(registerRoom);
  const {config: roomConfig, broker} = withBroker({id: "r1", idScheme: "node", targets, area: "hall", homeAssistant: "discovery"});
  broker.connect();
  const offline = [{topic: "home/hall/lighting/availability", payload: "offline", retain: true}];

  const redeployed = new roomRuntime.Constructor(roomConfig);
  assert.deepEqual(await stopped(redeployed, broker, false), offline, "redeployed: only offline");
  // Disabled: Node-RED says removed, but the node is still in the flows.
  const disabled = new roomRuntime.Constructor(roomConfig);
  assert.deepEqual(await stopped(disabled, broker, true), offline, "disabled: entities kept");
  // Deleted: removed, and gone from the flows.
  const deleted = new roomRuntime.Constructor(roomConfig);
  roomRuntime.flowNodeIds.delete("r1");
  assert.deepEqual((await stopped(deleted, broker, true)).map(({topic, payload, retain}) => [topic, payload, retain]), [
    ["homeassistant/sensor/nrha_r1_main_control/config", "", true],
    ["homeassistant/light/nrha_r1_main_light/config", "", true],
    ["homeassistant/light/nrha_r1_lights/config", "", true],
    ["home/hall/lighting/availability", "", true],
    ["home/hall/lighting/main/control", "", true]
  ]);

  const contractRuntime = runtime(registerTheatreStateContract);
  const {config: contractConfig, broker: contractBroker} = withBroker({id: "c1", idScheme: "node", area: "lounge", activities: "[\"off\"]"});
  contractBroker.connect();
  const contract = new contractRuntime.Constructor(contractConfig);
  assert.deepEqual(await stopped(contract, contractBroker, true), [{topic: "home/lounge/theatre/availability", payload: "offline", retain: true}], "disabled");
  const gone = new contractRuntime.Constructor(contractConfig);
  contractRuntime.flowNodeIds.delete("c1");
  const goneTopics = (await stopped(gone, contractBroker, true)).map(({topic, payload}) => (payload === "" ? topic : "not cleared"));
  assert.ok(goneTopics.includes("homeassistant/select/nrha_c1_theatre_activity/config"), goneTopics.join());
  assert.ok(goneTopics.includes("home/lounge/theatre/current") && !goneTopics.includes("not cleared"), goneTopics.join());
});

test("entity cleanup: switching Publish state off leaves the room's state topics for Home Assistant to drop", async (t) => {
  // Since 7.0 a room that doesn't publish talks no MQTT at all, so it can't
  // clear them: switching it off goes offline as it stops, then nothing.
  const targets = "[{\"id\":\"main\"}]";
  const room = runtime(registerRoom, {}, STORE).Constructor;
  const {config, broker} = withBroker({id: "r2", targets, area: "hall", homeAssistant: "state"});
  const publishing = new room(config);
  broker.connect();
  await close(publishing);
  assert.deepEqual(mqttOut(broker).at(-1), {topic: "home/hall/lighting/availability", payload: "offline", retain: true});
  const from = broker.published.length;
  const quiet = new room({...config, homeAssistant: "off"});
  t.after(() => close(quiet));
  await receive(quiet, {lighting: {kind: "startup"}});
  assert.deepEqual(mqttOut(broker, from), []);
  assert.deepEqual(quiet.sent, []);
});

test("a publishing node clears the discovery entries it no longer publishes, with no record of them", async (t) => {
  // No record, as after a redeploy or restart without a context store: the
  // node publishes state with discovery switched off.
  const {config, broker} = withBroker({id: "m9", area: "den", onTargets: "[\"main\"]", homeAssistant: "state"});
  const node = new (runtime(registerMotion).Constructor)(config);
  t.after(() => close(node));
  assert.equal(node.context().get("retainedTopics"), undefined);
  broker.connect();
  const started = mqttOut(broker);
  assert.deepEqual(started.filter(({payload}) => payload === "").map(({topic}) => topic), [
    "homeassistant/switch/nrha_m9_motion_lighting/config",
    "homeassistant/number/nrha_m9_vacancy_delay/config"
  ]);
  assert.ok(started.some(({topic, payload}) => topic === "home/den/motion/enabled/state" && payload === "ON"), "and still publishes its state");
});

test("clearing without a record never touches another node's entities: none under the area scheme", async (t) => {
  // Two motion nodes in the same area, named after the area: A publishes
  // discovery; B publishes state with discovery off.
  const motionRuntime = runtime(registerMotion);
  const {config, broker} = withBroker({area: "den", onTargets: "[\"main\"]", homeAssistant: "state", idScheme: "area"});
  broker.connect();
  const a = new motionRuntime.Constructor({...config, id: "ma", homeAssistant: "discovery"});
  t.after(() => close(a));
  await settle();
  const entriesOfA = mqttOut(broker).map(({topic}) => topic).filter((topic) => topic.endsWith("/config"));
  assert.equal(entriesOfA.length, 2);

  const cleared = (published: ReturnType<typeof mqttOut>) => published.filter(({payload}) => payload === "").map(({topic}) => topic)
    .filter((topic) => entriesOfA.includes(topic));
  let from = broker.published.length;
  const b = new motionRuntime.Constructor({...config, id: "mb", discovery: false});
  await settle();
  assert.deepEqual(cleared(mqttOut(broker, from)), [], "B's start");
  from = broker.published.length;
  await receive<SendEnvelope>(b, {source: "startup"});
  assert.deepEqual(cleared(mqttOut(broker, from)), [], "B's startup message");
  motionRuntime.flowNodeIds.delete("mb");
  assert.deepEqual(cleared(await stopped(b, broker, true)), [], "B's delete");
});

test("a new theatre contract with discovery needs only a base topic and a display name", async (t) => {
  const contract = runtime(registerTheatreStateContract).Constructor;
  const node = new contract(withBroker({id: "c8", idScheme: "node", displayName: "Media Room", baseTopic: "media/theatre", activities: "[\"off\"]", discovery: true}).config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const saved = new contract({id: "c9", displayName: "Media Room", baseTopic: "media/theatre", activities: "[\"off\"]", discovery: true});
  assert.deepEqual(saved.errors.map(String), ["invalid configuration: area is required"], "a contract saved before node IDs still needs one");
});

test("circadian node: a style once the flows start and every interval, with its discovery, in one batch", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "setInterval", "Date"], now: new Date("2026-06-21T12:00:00").getTime()});
  type Out = Array<{lighting?: Record<string, unknown>} | Array<{topic: string; payload: string}> | null>;
  // Two rooms in the flows, one with this area: the policy's entities are its own, whatever rooms there are.
  const circadianRuntime = runtime(registerCircadian, {}, {flows: [
    {id: "room-den", type: "home-room-lighting-controller", area: "Den", idScheme: "node", wakeTime: "07:00"},
    {id: "room-hall", type: "home-room-lighting-controller", area: "hall", idScheme: "node"}
  ]});
  const {config: settings, broker} = withBroker({id: "c1", area: "den", homeAssistant: "discovery", refreshSeconds: 60});
  const node = new circadianRuntime.Constructor(settings);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const styles = () => (node.sent as Out[]).map((out) => (out[0] as {lighting?: Record<string, unknown>} | null)?.lighting).filter(Boolean) as Array<Record<string, unknown>>;
  const published = (from = 0) => broker.published.slice(from);

  circadianRuntime.events.emit("flows:started");
  assert.equal(styles().length, 1);
  // Its Broker's connect only announces: no second style (#287).
  broker.connect();
  assert.equal(styles().length, 1);
  assert.deepEqual(Object.keys(styles()[0]!.values as object), ["brightnessPct", "colorTempKelvin"]);
  assert.ok(published().some(({topic, payload}) => topic === "home/den/circadian/availability" && payload === "online"));
  const config = published().filter(({topic}) => topic.endsWith("/config"));
  // Its own five entities only (with its Last request): no room's entries cleared.
  assert.ok(config.every(({payload}) => payload !== ""));
  assert.equal(config.length, 5);
  assert.ok(config.slice(8).every(({topic, payload}) => topic.includes("nrha_c1_") && payload !== ""));
  t.mock.timers.tick(60_000);
  assert.equal(styles().length, 2, "one per interval");

  // The startup message announces at once.
  let from = broker.published.length;
  const startup = await receive<Out>(node, {lighting: {kind: "startup"}});
  assert.ok(published(from).some(({topic}) => topic === "homeassistant/switch/nrha_c1_circadian_lighting/config"));
  assert.ok(startup.some((out) => (out[0] as {lighting?: {kind: string}} | null)?.lighting?.kind === "style"));

  // Home Assistant switches it off: rooms are told at once, and the state is published.
  from = broker.published.length;
  const sentFrom = node.sent.length;
  broker.deliver("home/den/circadian/set", "OFF");
  const off = node.sent.slice(sentFrom) as Out[];
  // Answered on output 2 and as Last request, under an ID named for Home Assistant.
  const offAnswer = (off[0]?.[1] as {lighting?: {kind: string}; answer?: {requestId: string; outcome: string}} | null);
  assert.deepEqual([offAnswer?.lighting?.kind, offAnswer?.answer?.requestId.startsWith("ha-"), offAnswer?.answer?.outcome], ["answer", true, "done"]);
  const lastRequest = published(from).find(({topic}) => topic === "home/den/circadian/last-request");
  assert.equal((JSON.parse(lastRequest!.payload) as {requestId: string}).requestId, offAnswer?.answer?.requestId);
  // Its daytime style, at its default 100 % and 6500 K (#242).
  const daytime = off.map((out) => (out[0] as {lighting?: {values: {brightnessPct: number; colorTempKelvin: number}}} | null)?.lighting?.values).filter((v) => v !== undefined);
  assert.deepEqual(daytime.map((values) => [values!.brightnessPct, Math.round(values!.colorTempKelvin)]), [[100, 6500]]);
  assert.ok(published(from).some(({topic, payload}) => topic === "home/den/circadian/state" && payload === "OFF"));
  assert.deepEqual(node.statuses.at(-1), {fill: "grey", shape: "dot", text: "off"});

  // A flow's "on" is refused, visibly.
  await receive(node, {lighting: {kind: "circadian", enabled: "on"}});
  assert.match(String(node.warnings.at(-1)), /circadian's enabled takes only true or false: "on" was refused/);
  assert.deepEqual(node.statuses.at(-1), {fill: "yellow", shape: "ring", text: "refused circadian \"on\": send true or false"});

  // On again: rooms take back what a person set. A flow's request without an ID isn't answered.
  const on = await receive<Out>(node, {lighting: {kind: "circadian", enabled: true}});
  assert.equal((on[0]![0] as {lighting: {takeBack?: boolean}}).lighting.takeBack, true);
  assert.equal(on[0]![1], null);
  // With one, it is, on output 2 and as Last request.
  from = broker.published.length;
  const asked = await receive<Out>(node, {lighting: {kind: "sleep", enabled: true, requestId: "good-night-1"}});
  assert.deepEqual((asked[0]![1] as {answer?: Record<string, unknown>}).answer, {requestId: "good-night-1", outcome: "done", reason: null, generation: null,
    at: new Date().toISOString()});
  assert.ok(published(from).some(({topic, payload}) => topic === "home/den/circadian/last-request" && payload.includes("good-night-1")));
});

test("scene node: answers on output 3 and as Last request, Home Assistant's under an ID named for it; a start without one isn't answered", async (t) => {
  type Out = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const {config: settings, broker} = withBroker({id: "scene-answers", name: "Bath", area: "test", homeAssistant: "discovery", safetyHours: 0,
    lights: "[{\"area\":\"test\",\"target\":\"main\",\"state\":\"ON\",\"brightnessPct\":30}]"});
  const node = new (runtime(registerScene).Constructor)(settings);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  broker.connect();
  const published = (from: number) => broker.published.slice(from);
  assert.ok(published(0).some(({topic, payload}) => topic === "homeassistant/sensor/nrha_scene-answers_scene_bath_last_request/config" && payload !== ""),
    "its Last request sensor announced");

  // Home Assistant's switch: answered on output 3 and as Last request.
  let from = broker.published.length;
  const sentFrom = node.sent.length;
  broker.deliver("home/test/scene/bath/set", "ON");
  const on = node.sent.slice(sentFrom) as Out[];
  const answer = on[0]?.[2] as {scene?: {kind: string}; answer?: {requestId: string; outcome: string}} | null;
  assert.deepEqual([answer?.scene, answer?.answer?.requestId.startsWith("ha-"), answer?.answer?.outcome], [{kind: "answer", name: "Bath", area: "test"}, true, "done"]);
  const lastRequest = published(from).find(({topic}) => topic === "home/test/scene/bath/last-request");
  assert.equal((JSON.parse(lastRequest!.payload) as {requestId: string}).requestId, answer?.answer?.requestId);

  // A flow's start while on, without an ID: its intents again, and no answer.
  const again = await receive<Out>(node, {scene: {kind: "start"}});
  assert.equal((again[0]![0] as Array<{lighting: {kind: string}}>)[0]!.lighting.kind, "intent");
  assert.equal(again[0]![2], null);

  // An end with an ID: answered and shown; an ID it can't use is said, and nothing ends.
  from = broker.published.length;
  await receive(node, {scene: {kind: "end", requestId: "bad id"}});
  assert.match(String(node.warnings.at(-1)), /requestId "bad id" isn't one/);
  assert.match(String((node.statuses.at(-1) as {text?: string}).text), /^on · request ID not valid$/);
  const ended = await receive<Out>(node, {scene: {kind: "end", requestId: "bath-done-1"}});
  assert.deepEqual((ended[0]![2] as {answer?: Record<string, unknown>}).answer, {requestId: "bath-done-1", outcome: "done", reason: null, generation: null,
    at: (ended[0]![2] as {answer: {at: string}}).answer.at});
  assert.deepEqual(published(from).filter(({topic}) => topic === "home/test/scene/bath/last-request")
    .map(({payload}) => (JSON.parse(payload) as {requestId: string; outcome: string})).map(({requestId, outcome}) => [requestId, outcome]),
  [["bad id", "rejected"], ["bath-done-1", "done"]]);
});

// Each node that announces itself as its Broker connects, with publishing on,
// and its own startup message.
const ANNOUNCING: Array<[string, NodeInitializer, Record<string, unknown>, Record<string, unknown>]> = [
  ["room lighting controller", registerRoom, {targets: "[{\"id\":\"main\"}]"}, {lighting: {kind: "startup"}}],
  ["circadian lighting policy", registerCircadian, {}, {lighting: {kind: "startup"}}],
  ["house schedule MQTT", registerHouseMqtt, {schedule: "announcing-house"}, {lighting: {kind: "startup"}}],
  ["motion policy", registerMotion, {}, {source: "startup"}],
  ["occupancy fusion", registerOccupancy, {}, {source: "startup"}],
  ["cover controller", registerCover, {topicName: "left"}, {cover: {kind: "startup"}}],
  ["AVR controller", registerAvr, {}, {avr: {kind: "startup"}}],
  ["theatre state contract", registerTheatreStateContract, {activities: "[\"off\",\"tv\"]"}, {theatreStateContract: {kind: "startup"}}],
  ["scene", registerScene, {name: "Exercise mode", lights: "[{\"area\":\"test\",\"target\":\"main\",\"state\":\"OFF\"}]"}, {scene: {kind: "startup"}}],
  // It publishes no retained state, but asks the device for its configuration as the flows start.
  ["shelly switch", registerShellySwitch, {topicPrefix: "shellyplus1-test", channel: "0"}, {shellySwitch: {kind: "startup"}}]
];

test("a reducer's refusal is always shown, whatever the node does with the result: a warning once per deploy and a note on its status (#331)", async (t) => {
  // A node that only runs its reducer and does nothing with the result.
  const quiet: NodeInitializer = (RED) => {
    RED.nodes.registerType("test-quiet-refuser", function (this: Node, config: NodeDef) {
      RED.nodes.createNode(this, config);
      const node = this;
      node.status({fill: "green", shape: "dot", text: "ready"});
      onInput(node, () => {
        runReducer(node, {area: "", component: "test"}, (state: unknown) => ({state, traces: [refusal("input", "not-mine", {warning: "not mine to act on", note: "refused"})]}));
      });
    });
  };
  const node = new (runtime(quiet).Constructor)({id: "quiet-refuser"});
  t.after(() => close(node));
  for (let i = 0; i < 3; i += 1) await receive(node, {payload: i});
  assert.deepEqual(node.warnings, ["not mine to act on"]);
  // Its notice came after its first status: the note alone, until its next status.
  assert.deepEqual(node.statuses.at(-1), {fill: "yellow", shape: "ring", text: "Refused"});
  assert.equal(traces(node).filter(({reason}) => reason === "not-mine").length, 3, "each one traced");
  // A node whose notice is in place before its status (inputNotice first): the note joins it.
  const early: NodeInitializer = (RED) => {
    RED.nodes.registerType("test-early-refuser", function (this: Node, config: NodeDef) {
      RED.nodes.createNode(this, config);
      const node = this;
      inputNotice(node, {area: "", component: "test"});
      node.status({fill: "green", shape: "dot", text: "ready"});
      onInput(node, () => {
        runReducer(node, {area: "", component: "test"}, (state: unknown) => ({state, traces: [refusal("input", "not-mine", {warning: "not mine to act on", note: "refused"})]}));
      });
    });
  };
  const second = new (runtime(early).Constructor)({id: "early-refuser"});
  t.after(() => close(second));
  await receive(second, {payload: 1});
  assert.deepEqual(second.statuses.at(-1), {fill: "green", shape: "dot", text: "ready · refused"});
});

test("Home Assistant sets a node can't use are said, not dropped: cover comfort, scene, alert hub, house schedule MQTT, cover controller (#331)", async (t) => {
  const house = new (runtime(registerHouse).Constructor)({id: "house-331", name: "house331", wakeTime: "07:00", bedTime: "23:00"});
  t.after(() => close(house));
  assert.deepEqual(house.errors, []);
  const cases: Array<[string, RuntimeNode, ReturnType<typeof fakeBroker>, string, string, RegExp]> = [];
  const add = (name: string, register: NodeInitializer, settings: Record<string, unknown>, topic: string, payload: string, warning: RegExp) => {
    const {config, broker} = withBroker({id: `ha-${name}`, homeAssistant: "state", ...settings});
    const node = new (runtime(register).Constructor)(config);
    t.after(() => close(node));
    assert.deepEqual(node.errors, [], name);
    cases.push([name, node, broker, topic, payload, warning]);
  };
  add("comfort", registerCoverComfort, {location: londonLocation("location-331"), facing: "180", area: "Bedroom", coverName: "Blind"},
    "home/bedroom/cover-comfort/blind/enabled/set", "MAYBE", /enabled\/set takes ON or OFF, not "MAYBE"/);
  add("scene", registerScene, {name: "Bath", area: "Bathroom", lights: "[]", safetyHours: 0}, "home/bathroom/scene/bath/set", "SOON", /scene\/bath\/set takes ON or OFF, not "SOON"/);
  add("hub", registerAlertHub, {area: "House"}, "home/house/alerts/acknowledge/set", " ", /takes "all" or an alert's id, not an empty message/);
  add("house", registerHouseMqtt, {schedule: "house-331"}, "home/house331/schedule/wake-time/set", "breakfast", /wake-time\/set takes a time/);
  add("cover", registerCover, {area: "Lounge", topicName: "Blind"}, "home/lounge/cover/blind/set", "WIGGLE", /cover\/blind\/set takes OPEN, CLOSE or STOP, not "WIGGLE"/);
  for (const [name, node, broker, topic, payload, warning] of cases) {
    broker.connect();
    await settle();
    assert.ok(broker.subscriptions.has(topic), `${name} subscribes to ${topic}`);
    for (let i = 0; i < 2; i += 1) broker.deliver(topic, payload);
    await settle();
    assert.equal(node.warnings.filter((text) => warning.test(String(text))).length, 1, `${name}: said once`);
    assert.match((node.statuses.at(-1) as {text: string}).text, /set not|empty acknowledge|position set/i, `${name}: noted on its status`);
  }
});

test("room with a broker: publishes itself, announcing on every connect; no publications output; a Status node left wired changes nothing", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const broker = fakeBroker();
  builtNodes.set("broker-room", broker);
  const roomRuntime = runtime(registerRoom);
  const node = new roomRuntime.Constructor({id: "room-broker", targets: "[{\"id\":\"main\"}]", area: "hall", idScheme: "node",
    homeAssistant: "discovery", broker: "broker-room"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  roomRuntime.events.emit("flows:started");
  assert.deepEqual(node.sent, [], "nothing on output 1 as the flows start");
  broker.connect();
  // As at the startup message: its own entities (its light entities cleared,
  // as Home Assistant lights are off), then every control state.
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload === "" ? "" : "set"]), [
    ["homeassistant/sensor/nrha_room-broker_main_control/config", "set"],
    ["homeassistant/light/nrha_room-broker_main_light/config", ""],
    ["homeassistant/light/nrha_room-broker_lights/config", ""],
    ["home/hall/lighting/availability", "set"],
    ["home/hall/lighting/main/control", "set"]
  ]);
  assert.ok(!node.statuses.some((status) => String((status as {text?: string}).text).includes("connected")), "the broker never sets the room's status");
  assert.deepEqual([...broker.subscriptions.keys()], ["homeassistant/status"]);

  // A person's change: the control state goes to the broker; the light's command on output 1.
  broker.published.length = 0;
  const changed = await receive<Envelope>(node, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 30}}});
  assert.deepEqual(changed.map((envelope) => (envelope as Envelope).length), [3], "no publications output since 7.0; its Answers last");
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]),
    [["home/hall/lighting/main/control", "{\"state\":\"manual\",\"owner\":null}"]]);

  // Home Assistant restarted: everything again, with the current state.
  broker.published.length = 0;
  broker.deliver("homeassistant/status", "online");
  assert.deepEqual(broker.published.at(-1)?.payload, "{\"state\":\"manual\",\"owner\":null}");

  // A Status node from before, still wired: not acted on, and said.
  assert.deepEqual(await receive(node, {status: {fill: "green", shape: "dot", text: "node-red:common.status.connected", source: {id: "o", type: "mqtt out", name: ""}}}), []);
  assert.equal(traces(node).at(-1)?.reason, "status-node");
  assert.match(String(node.warnings.at(-1)), /a Status node's message isn't used: a node runs its startup as its Broker connects/);

  // Stopping: offline, then the link deregisters.
  broker.published.length = 0;
  await new Promise<void>((resolve) => node.emit("close", false, resolve));
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]), [["home/hall/lighting/availability", "offline"]]);
  assert.deepEqual(broker.deregistered.map(({id}) => id), ["room-broker-home-automation"]);
});

test("room: a broker that isn't in the flows is an invalid configuration; with Publish set to Don't publish, no broker is needed", () => {
  const room = runtime(registerRoom).Constructor;
  const missing = new room({id: "room-nobroker", targets: "[{\"id\":\"main\"}]", area: "hall", homeAssistant: "state", broker: "gone"});
  assert.match(String(missing.errors[0]), /MQTT broker node isn't in the flows/);
  const off = new room({id: "room-off", targets: "[{\"id\":\"main\"}]", homeAssistant: "off", broker: ""});
  assert.deepEqual(off.errors, []);
});

// Step 2's nodes, with a broker, and how many outputs each has since its
// publication output was removed in 7.0.
const WITH_BROKER: Array<[string, number]> = [
  ["circadian lighting policy", 1], ["house schedule MQTT", 0], ["motion policy", 1], ["occupancy fusion", 1],
  ["cover controller", 3], ["AVR controller", 2], ["theatre state contract", 1], ["scene", 4]
];

test("each publishing node with a broker publishes itself: announced on connect, its set topics from the broker, no publication output, offline on close", async (t) => {
  new (runtime(registerHouse).Constructor)({id: "announcing-house", name: "test", wakeTime: "07:00", bedTime: "23:00"});
  for (const [label, outputs] of WITH_BROKER) {
    const [, register, settings] = ANNOUNCING.find(([name]) => name === label)!;
    const broker = fakeBroker();
    const brokerId = "broker-" + label.replace(/\W+/g, "-");
    builtNodes.set(brokerId, broker);
    const nodeRuntime = runtime(register);
    const node = new nodeRuntime.Constructor({id: "b-" + brokerId, area: "test", name: "", ...settings, homeAssistant: "discovery", broker: brokerId});
    t.after(() => close(node));
    assert.deepEqual(node.errors, [], label);
    nodeRuntime.events.emit("flows:started");
    // Nothing sent past its outputs.
    const beyond = () => node.sent.some((envelope) => (envelope as unknown[]).slice(outputs).some((out) => out !== null && out !== undefined));
    broker.connect();
    assert.equal(beyond(), false, `${label}: no publication output`);
    assert.ok(broker.published.some(({payload, retain}) => payload === "online" && retain), `${label}: announced on connect`);
    // Home Assistant's status, and exactly its own set topics.
    const topics = [...broker.subscriptions.keys()];
    assert.ok(topics.includes("homeassistant/status"), label);
    assert.ok(topics.every((topic) => topic === "homeassistant/status" || /\/(set|request)$/.test(topic)), `${label}: ${topics.join(", ")}`);
    // A set topic, retained or not, or a Status node, wired in: not acted on, and said.
    const setTopic = topics.find((topic) => topic !== "homeassistant/status");
    const before = node.sent.length;
    if (setTopic) {
      assert.deepEqual(await receive(node, {topic: setTopic, payload: "ON", retain: true}), [], `${label}: retained ${setTopic}`);
      assert.equal(traces(node).at(-1)?.reason, "topic-by-wire", label);
      assert.match(String(node.warnings.at(-1)), /sent by wire isn't acted on/, label);
    }
    const connected = {status: {fill: "green", shape: "dot", text: "node-red:common.status.connected", source: {id: "out-1", type: "mqtt out", name: ""}}};
    assert.deepEqual(await receive(node, connected), [], label);
    assert.equal(traces(node).at(-1)?.reason, "status-node", label);
    assert.match(String(node.warnings.at(-1)), /a Status node's message isn't used: a node runs its startup/, label);
    assert.match((node.statuses.at(-1) as {text: string}).text, /Status node not used$/, label);
    assert.equal(node.sent.length, before, label);
    // Offline as it stops.
    broker.published.length = 0;
    await new Promise<void>((resolve) => node.emit("close", false, resolve));
    assert.ok(broker.published.some(({payload}) => payload === "offline"), `${label}: offline on close`);
  }
});

test("7.0: a set topic sent by wire is refused visibly, naming the message to send: not acted on, a warning once, a note (#244)", async (t) => {
  new (runtime(registerHouse).Constructor)({id: "wired-house", name: "test", wakeTime: "07:00", bedTime: "23:00"});
  for (const [label] of WITH_BROKER) {
    const [, register, settings] = ANNOUNCING.find(([name]) => name === label)!;
    const {config, broker} = withBroker({id: "w-" + label.replace(/\W+/g, "-"), area: "test", name: "", ...settings, homeAssistant: "discovery"});
    const nodeRuntime = runtime(register);
    const node = new nodeRuntime.Constructor(config);
    t.after(() => close(node));
    // Its start: as the flows start for circadian and the scene (#287), on connect for the rest.
    nodeRuntime.events.emit("flows:started");
    broker.connect();
    const setTopics = [...broker.subscriptions.keys()].filter((name) => name !== "homeassistant/status");
    for (const topic of setTopics) {
      const payload = topic.endsWith("/request") ? "{\"requestId\":\"wired-1\",\"activity\":\"tv\"}" : "ON";
      const state = JSON.stringify(node.context().get("state"));
      const from = broker.published.length;
      assert.deepEqual(await receive(node, {topic, payload}), [], `${label}: ${topic}`);
      assert.equal(JSON.stringify(node.context().get("state")), state, `${label}: ${topic} changed nothing`);
      assert.deepEqual(mqttOut(broker, from), [], `${label}: ${topic} published nothing`);
      assert.equal(traces(node).at(-1)?.reason, "topic-by-wire", label);
      assert.match((node.statuses.at(-1) as {text: string}).text, / · topic by wire not used$/, `${label}: ${topic}`);
    }
    // Warned once per deploy, naming the message to send.
    const warnings = node.warnings.filter((warning) => /sent by wire isn't acted on: send .+ instead, or let its Broker read the topic/.test(String(warning)));
    assert.equal(warnings.length, setTopics.length ? 1 : 0, label);
  }
});

test("a theatre request: its own message is acted on with no warning; its topic by wire is refused visibly (#244)", async (t) => {
  const {config, broker} = withBroker({id: "contract-wired", area: "test", activities: "[\"off\",\"tv\"]", homeAssistant: "discovery"});
  const contract = new (runtime(registerTheatreStateContract).Constructor)(config);
  t.after(() => close(contract));
  broker.connect();
  const topic = [...broker.subscriptions.keys()].find((name) => name.endsWith("/request"))!;
  const intents = (sent: unknown[]) => (sent as SendEnvelope[]).flatMap((envelope) => envelope[0] ?? [])
    .map((message) => (message as {theatre?: {kind: string; requestId: string; activity: string}}).theatre).filter((theatre) => theatre?.kind === "intent");
  let sent = await receive(contract, {theatre: {kind: "request", requestId: "flow-1", activity: "tv"}});
  assert.deepEqual(intents(sent).map((intent) => [intent!.requestId, intent!.activity]), [["flow-1", "tv"]]);
  assert.deepEqual(contract.warnings, [], "the native message: no warning");
  // The same again is a duplicate, as by topic.
  await receive(contract, {theatre: {kind: "request", requestId: "flow-1", activity: "tv"}});
  assert.equal(traces(contract).at(-1)?.outcome, "duplicate");
  // By topic, by wire: refused, naming the message to send.
  sent = await receive(contract, {topic, payload: JSON.stringify({requestId: "flow-2", activity: "off"})});
  assert.deepEqual(intents(sent), []);
  assert.match(String(contract.warnings.at(-1)), /sent by wire isn't acted on: send msg\.theatre = \{kind: "request", requestId, activity\} instead/);
  assert.match((contract.statuses.at(-1) as {text: string}).text, /^.+ · topic by wire not used$/);
  // From Home Assistant, through the broker: acted on, no warning.
  const warned = contract.warnings.length;
  broker.deliver(topic, JSON.stringify({requestId: "ha-1", activity: "tv"}));
  assert.deepEqual(intents(contract.sent).map((intent) => intent!.requestId).at(-1), "ha-1");
  assert.equal(contract.warnings.length, warned);
});

test("by wire, each publishing node's own message is acted on with no warning, with a Broker set", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-native", broker);
  const scene = new (runtime(registerScene).Constructor)({id: "scene-native", name: "Bath", area: "test", homeAssistant: "state", broker: "broker-native",
    lights: "[{\"area\":\"test\",\"target\":\"main\",\"state\":\"ON\"}]"});
  const cover = new (runtime(registerCover).Constructor)({id: "cover-native", area: "test", topicName: "left", homeAssistant: "discovery", broker: "broker-native"});
  const motion = new (runtime(registerMotion).Constructor)({id: "motion-native", area: "test", onTargets: "[\"main\"]", offTargets: "[\"main\"]",
    homeAssistant: "state", broker: "broker-native"});
  for (const node of [scene, cover, motion]) t.after(() => close(node));
  broker.connect();
  await receive(scene, {scene: {kind: "start"}});
  assert.equal((scene.statuses.at(-1) as {text?: string}).text, "on · 4h 0m left");
  const sent = await receive<SendEnvelope>(cover, {payload: "open"});
  const commands = sent.flatMap((envelope) => envelope[0] ?? []).map((message) => (message as {cover_command?: {operation: string; position?: number}}).cover_command);
  assert.deepEqual(commands.map((command) => [command?.operation, command?.position]), [["set_position", 100]]);
  await receive(motion, {source: "area-enabled", payload: false});
  assert.equal((motion.context().get("state") as {areaEnabled: boolean}).areaEnabled, false);
  for (const node of [scene, cover, motion]) assert.deepEqual(node.warnings, []);
});

test("a broker reconnect keeps a receiver's volume change in flight, and republishes its state (#248)", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-avr-reconnect", broker);
  const node = new (runtime(registerAvr).Constructor)({id: "avr-reconnect", area: "den", receiverCommands: "neutral", sources: JSON.stringify({shield: "SAT/CBL"}),
    minVolumeDb: -70, maxVolumeDb: -30, homeAssistant: "discovery", broker: "broker-avr-reconnect"});
  t.after(() => close(node));
  broker.connect();
  await receive(node, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
  const requested = await receive<SendEnvelope>(node, {avr: {kind: "volume", requestId: "vol-1", mode: "absolute", valueDb: -45}});
  const commands = requested.flatMap((envelope) => envelope[0] ?? []).map(receiverText);
  assert.deepEqual(commands, ["MV35\r"]);
  // The broker drops and comes back: only Home Assistant's side reconnected.
  broker.disconnect();
  broker.published.length = 0;
  const sentBefore = node.sent.length;
  broker.connect();
  const after = (node.sent.slice(sentBefore) as SendEnvelope[]).flatMap((envelope) => [...(envelope[0] ?? []), ...(envelope[1] ?? [])]);
  assert.ok(!after.some((message) => (message as {avr?: {kind: string}}).avr?.kind === "volume_failed"), JSON.stringify(after));
  assert.equal((node.context().get("state") as {volumeRequest: {requestId: string} | null}).volumeRequest?.requestId, "vol-1", "still in flight");
  assert.ok(broker.published.some(({topic}) => topic === "home/den/receiver/volume/state"), "its state republished");
  assert.equal(traces(node).at(-1)?.reason, "announced");
  // And it completes as before.
  const confirmed = await receive<SendEnvelope>(node, receiverReads("MV35\r"));
  assert.ok(confirmed.flatMap((envelope) => envelope[1] ?? []).some((message) => (message as {avr?: {kind: string; requestId?: string}}).avr?.kind === "volume_ready"));
});

test("a broker reconnect keeps a cover's move in flight, and republishes its state (#248)", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-cover-reconnect", broker);
  const cover = new (runtime(registerCover).Constructor)({id: "cover-reconnect", area: "test", topicName: "left", homeAssistant: "discovery", broker: "broker-cover-reconnect"});
  t.after(() => close(cover));
  broker.connect();
  await receive(cover, {cover: {kind: "observed", position: 0, observedAt: new Date().toISOString()}});
  const moving = await receive<SendEnvelope>(cover, {payload: "open"});
  assert.deepEqual(moving.flatMap((envelope) => envelope[0] ?? []).map((message) => (message as {cover_command?: {operation: string}}).cover_command?.operation), ["set_position"]);
  broker.disconnect();
  broker.published.length = 0;
  const sentBefore = cover.sent.length;
  broker.connect();
  const commands = (cover.sent.slice(sentBefore) as SendEnvelope[]).flatMap((envelope) => envelope[0] ?? [])
    .map((message) => (message as {cover_command?: {operation: string}}).cover_command?.operation);
  assert.deepEqual(commands, [], "no re-observe replacing the move");
  assert.equal((cover.context().get("state") as {pending: {operation: string} | null}).pending?.operation, "set_position", "still moving");
  assert.ok(broker.published.some(({topic}) => topic.startsWith("home/test/cover/left")), "its state republished");
  // A real start (a new deploy of the node) still starts afresh: its first connect runs its startup.
  const fresh = fakeBroker();
  builtNodes.set("broker-cover-fresh", fresh);
  const restarted = new (runtime(registerCover).Constructor)({id: "cover-fresh", area: "test", topicName: "right", homeAssistant: "discovery", broker: "broker-cover-fresh"});
  t.after(() => close(restarted));
  fresh.connect();
  assert.equal(traces(restarted).some(({event}) => event === "startup"), true);
});

test("with a broker, each connect runs a node's own startup, not just its announcement (#202), except where the flows start runs it (#287)", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const port = (sent: unknown[], index: number) => sent.flatMap((envelope) => {
    const out = (envelope as Envelope)[index];
    return out === null || out === undefined ? [] : Array.isArray(out) ? out : [out];
  });
  const broker = fakeBroker();
  builtNodes.set("broker-startup", broker);
  const settings = {area: "test", homeAssistant: "discovery", broker: "broker-startup", idScheme: "node"};
  const room = new (runtime(registerRoom).Constructor)({id: "room-startup", targets: "[{\"id\":\"main\"}]", ...settings});
  const cover = new (runtime(registerCover).Constructor)({id: "cover-startup", topicName: "left", ...settings});
  const circadian = new (runtime(registerCircadian).Constructor)({id: "circadian-startup", ...settings});
  circadian.sent.length = 0;
  const contract = new (runtime(registerTheatreStateContract).Constructor)({id: "contract-startup", activities: "[\"off\",\"tv\"]", ...settings});
  for (const node of [room, cover, circadian, contract]) t.after(() => close(node));
  assert.deepEqual([room.errors, cover.errors, circadian.errors, contract.errors], [[], [], [], []]);
  // A cover it has a target for, to read again (one with none stays idle).
  await receive(cover, {payload: 40});
  cover.sent.length = 0;
  broker.connect();
  // The room asks each light for a reading.
  assert.deepEqual(port(room.sent, 0).map(({light}) => light), [{kind: "observe", target: "main"}]);
  // The cover controller reads its cover.
  assert.ok(port(cover.sent, 0).some((message) => (message.cover_command as {operation?: string} | undefined)?.operation === "observe"),
    JSON.stringify(cover.sent));
  // The circadian policy styles its rooms as the flows start, never on a connect (#287).
  assert.deepEqual(port(circadian.sent, 0), [], "no style on connect");
  assert.ok(broker.published.some(({topic, payload}) => topic === "home/test/circadian/availability" && payload === "online"), "announced");
  // The theatre contract's startup republishes its entities and availability, through the broker (its state topics
  // are retained and published with each snapshot, as before).
  assert.ok(broker.published.some(({topic}) => topic === "homeassistant/select/nrha_contract-startup_theatre_activity/config"));
  assert.ok(broker.published.some(({topic, payload}) => topic === "home/test/theatre/availability" && payload === "online"));
  assert.equal(traces(contract).some(({event, outcome}) => event === "startup" && outcome === "discovery"), true, "its startup ran");
  // And everything announced, as before.
  assert.ok(broker.published.some(({topic, payload}) => topic === "home/test/lighting/availability" && payload === "online"));
});

test("device adapters with a broker: their device's topics from the broker, commands to it, no device output, echoes still their own", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const port = (sent: unknown[], index: number) => sent.flatMap((envelope) => {
    const out = (envelope as Envelope)[index];
    return out === null || out === undefined ? [] : Array.isArray(out) ? out : [out];
  });
  const broker = fakeBroker();
  builtNodes.set("broker-adapters", broker);
  const light = new (runtime(registerZ2mLight).Constructor)({id: "light-broker", target: "main", baseTopic: "z2m", friendlyName: "hall-main", broker: "broker-adapters"});
  const z2mCover = new (runtime(registerZ2mCover).Constructor)({id: "z2mcover-broker", baseTopic: "z2m", friendlyName: "blind", broker: "broker-adapters"});
  const shellyCover = new (runtime(registerShellyCover).Constructor)({id: "shellycover-broker", topicPrefix: "shellyplus2pm-test", channel: "0", broker: "broker-adapters"});
  const switchRuntime = runtime(registerShellySwitch);
  const shellySwitch = new switchRuntime.Constructor({id: "switch-broker", topicPrefix: "shellyplus1-test", channel: "0", mode: "detached", target: "hall", broker: "broker-adapters"});
  for (const node of [light, z2mCover, shellyCover, shellySwitch]) t.after(() => close(node));
  assert.deepEqual([light.errors, z2mCover.errors, shellyCover.errors, shellySwitch.errors], [[], [], [], []]);
  // A Shelly prefix is one device: all of it. A Zigbee2MQTT friendly name can contain "/": exactly its own topics.
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["shellyplus1-test/#", "shellyplus2pm-test/#", "z2m/blind", "z2m/blind/availability",
    "z2m/hall-main", "z2m/hall-main/availability", "z2m/hall-main/set"]);
  // Each reads its device once connected, not before: the light and covers through their observe (nothing
  // reported them while Node-RED was away), the Shelly switch its configuration.
  switchRuntime.events.emit("flows:started");
  assert.equal(broker.published.length, 0);
  broker.connect();
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]).slice(0, 3), [
    ["z2m/hall-main/get", "{\"state\":\"\"}"], ["z2m/blind/get", "{\"position\":\"\"}"], ["shellyplus2pm-test/command/cover:0", "status_update"]]);
  assert.deepEqual(broker.published.slice(3).map(({topic}) => topic), ["shellyplus1-test/rpc", "shellyplus1-test/command"]);
  // Its own read answers no command of the controller's.
  assert.equal(port(shellyCover.sent, 0).length, 0);
  broker.published.length = 0;

  // The room's command: published on the light's /set, nothing on output 1.
  const sent = await receive<Envelope>(light, {light: {kind: "command", target: "main", state: "ON", brightnessPct: 25, transitionSeconds: 1, source: "wall", id: "1"}});
  assert.ok(sent.every((envelope) => (envelope as unknown[]).length === 1), "its one output since 7.0: no device output");
  assert.deepEqual(broker.published, [{topic: "z2m/hall-main/set", payload: "{\"state\":\"ON\",\"brightness\":64,\"transition\":1}", retain: false}]);
  // Its own command back through its subscription is its own; someone else's is external; the report is a reading.
  light.sent.length = 0;
  broker.deliver("z2m/hall-main/set", "{\"state\":\"ON\",\"brightness\":64,\"transition\":1}");
  assert.deepEqual(port(light.sent, 0), [], "its own echo");
  broker.deliver("z2m/hall-main/set", "{\"state\":\"OFF\"}");
  assert.deepEqual(port(light.sent, 0).map(({light: reading}) => (reading as {kind: string}).kind), ["external"]);
  light.sent.length = 0;
  broker.deliver("z2m/hall-main", "{\"state\":\"OFF\",\"brightness\":64}");
  assert.deepEqual(port(light.sent, 0).map(({light: reading}) => (reading as {kind: string; on: boolean}).kind), ["observed"]);
  // Another device named under it ("hall-main/spots") never reaches it.
  const traced = traces(light).length;
  broker.deliver("z2m/hall-main/spots", "{\"state\":\"ON\"}");
  assert.equal(traces(light).length, traced);
  // An MQTT in still wired in: its device's topic isn't read by wire with a
  // Broker (a device message isn't always idempotent), and that's said.
  assert.deepEqual(await receive(light, {topic: "z2m/hall-main", payload: {state: "ON"}}), []);
  assert.equal(traces(light).at(-1)?.reason, "device-topic-by-wire");
  assert.match(String(light.warnings.at(-1)), /With a Broker set, this node reads z2m\/hall-main\/\.\.\. itself: z2m\/hall-main by wire was ignored\. Remove the MQTT in node/);
  // The node's own status stays, with a note after it.
  assert.match((light.statuses.at(-1) as {text: string}).text, /^.+ · wired device topic ignored$/);
  const statusesBefore = light.statuses.length;
  await receive(light, {topic: "z2m/hall-main", payload: {state: "OFF"}});
  assert.equal(light.statuses.length, statusesBefore, "said once: no flicker on each wired report");

  // The covers: their device's reports from the broker become readings.
  z2mCover.sent.length = 0;
  broker.deliver("z2m/blind", "{\"position\":40,\"state\":\"STOP\"}");
  assert.ok(port(z2mCover.sent, 0).length > 0, "a zigbee2mqtt cover reading");
  shellyCover.sent.length = 0;
  broker.deliver("shellyplus2pm-test/status/cover:0", "{\"id\":0,\"state\":\"stopped\",\"current_pos\":30,\"pos_control\":true}");
  assert.deepEqual(port(shellyCover.sent, 0).map(({cover}) => [(cover as {position: number}).position]), [[30]]);
  // A cover command: to the broker.
  broker.published.length = 0;
  const observe = await receive<Envelope>(shellyCover, {cover_command: {operation: "observe", requestId: "r", generation: 1, attempt: 1}});
  assert.deepEqual(observe, [], "nothing on its output: the command goes to the broker");
  assert.deepEqual(broker.published, [{topic: "shellyplus2pm-test/command/cover:0", payload: "status_update", retain: false}]);
});

// S2 parity (missions/v7-design/inventory.md section 2): each Home Assistant
// set or request topic, through the Broker, and the node's own wired message
// give the same reducer outcome; since 7.0 the topic sent by wire is refused
// visibly, changing nothing. Three nodes of the same settings, each with its
// own broker; the same input three ways; their saved state (traces aside,
// times normalised) and their workflow outputs compared.
type ParityRow = {
  label: string;
  register: NodeInitializer;
  settings: Record<string, unknown>;
  // A function for a node whose topic is named per run (the house schedule's).
  topic: string | ((suffix: string) => string);
  payload: string;
  native: Record<string, unknown>;
  // Outputs that are the node's workflow (not its MQTT publications).
  outputs: number[];
  // Settle time after the input, for a node that waits (the receiver's volume).
  settleMs?: number;
  // A config node the node needs, built per run (a house schedule).
  before?: (suffix: string) => Record<string, unknown>;
  // The node whose state the input changes, when not the node itself (the
  // house schedule a house schedule MQTT node sets).
  stateOf?: (suffix: string) => string;
};

async function parity(t: {after(fn: () => unknown): void; mock: {timers: {enable(options: {apis: Array<"setTimeout" | "Date">; now: number}): void; tick(ms: number): void; reset(): void}}}, row: ParityRow) {
  const now = Date.parse("2026-12-01T10:00:00Z");
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now});
  const clock = t.mock.timers as unknown as {setTime(ms: number): void; tick(ms: number): void};
  t.after(() => t.mock.timers.reset());
  const timeless = (value: unknown) => JSON.parse(JSON.stringify(value ?? null).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<time>"));
  const run = async (way: "native" | "wire" | "broker") => {
    const suffix = `${row.label.replace(/\W+/g, "-")}-${way}`;
    // Each way from the same moment.
    clock.setTime(now);
    const topic = typeof row.topic === "function" ? row.topic(suffix) : row.topic;
    const broker = fakeBroker();
    builtNodes.set(`parity-broker-${suffix}`, broker);
    const extra = row.before ? row.before(suffix) : {};
    const nodeRuntime = runtime(row.register);
    const node = new nodeRuntime.Constructor({id: `parity-${suffix}`, area: "test", name: "", ...row.settings, ...extra,
      homeAssistant: "state", broker: `parity-broker-${suffix}`});
    t.after(() => close(node));
    assert.deepEqual(node.errors, [], `${row.label} ${way}`);
    // Its start: as the flows start for circadian and the scene (#287), on connect for the rest.
    nodeRuntime.events.emit("flows:started");
    broker.connect();
    assert.ok(broker.subscriptions.has(topic), `${row.label}: subscribes to ${topic}: ${[...broker.subscriptions.keys()].join(", ")}`);
    node.sent.length = 0;
    const holder = row.stateOf ? builtNodes.get(row.stateOf(suffix)) as RuntimeNode : node;
    const before = timeless(holder.context().get("state"));
    let sent: unknown[] = [];
    // The topic settles before it is acted on: the native message waits as long.
    if (way === "native") {
      if (row.settleMs) clock.tick(row.settleMs);
      sent = await receive(node, structuredClone(row.native));
    } else {
      if (way === "wire") sent = await receive(node, {topic, payload: row.payload});
      else broker.deliver(topic, row.payload);
      if (row.settleMs) clock.tick(row.settleMs);
    }
    await new Promise((resolve) => setImmediate(resolve));
    const envelopes = [...sent, ...node.sent] as unknown[][];
    const workflow = row.outputs.map((index) => envelopes.map((envelope) => (Array.isArray(envelope) ? envelope[index] : index === 0 ? envelope : null))
      .filter((out) => out !== null && out !== undefined));
    return {before, state: timeless(holder.context().get("state")), outputs: timeless(workflow), errors: node.errors, node};
  };
  const native = await run("native");
  assert.deepEqual(native.errors, [], `${row.label}: native`);
  assert.notDeepEqual(native.state, null, `${row.label}: the native message changed its state`);
  const broker = await run("broker");
  assert.deepEqual(broker.errors, [], `${row.label}: broker`);
  assert.deepEqual(broker.state, native.state, `${row.label}: state, broker topic vs native`);
  assert.deepEqual(broker.outputs, native.outputs, `${row.label}: outputs, broker topic vs native`);
  // By wire: refused visibly, and nothing changed.
  const wire = await run("wire");
  assert.deepEqual(wire.errors, [], `${row.label}: wire`);
  assert.deepEqual(wire.state, wire.before, `${row.label}: the topic by wire changed nothing`);
  assert.ok(wire.outputs.every((out: unknown[]) => out.length === 0), `${row.label}: the topic by wire sent nothing`);
  assert.equal(wire.node.warnings.filter((warning) => /sent by wire isn't acted on/.test(String(warning))).length, 1, `${row.label}: warned`);
  assert.match((wire.node.statuses.at(-1) as {text: string}).text, / · topic by wire not used$/, `${row.label}: noted`);
}

const houseFor = (suffix: string) => {
  const house = new (runtime(registerHouse).Constructor)({id: `parity-house-${suffix}`, name: `parity-${suffix}`.toLowerCase(), wakeTime: "07:00", bedTime: "23:00"});
  assert.deepEqual(house.errors, [], `the house schedule for ${suffix}`);
  return {schedule: `parity-house-${suffix}`};
};

const PARITY: ParityRow[] = [
  {label: "motion enabled", register: registerMotion, settings: {}, topic: "home/test/motion/enabled/set", payload: "OFF",
    native: {source: "area-enabled", payload: false}, outputs: [0]},
  {label: "motion delay", register: registerMotion, settings: {}, topic: "home/test/motion/delay/set", payload: "300",
    native: {source: "delay", payload: 300}, outputs: [0]},
  {label: "circadian", register: registerCircadian, settings: {}, topic: "home/test/circadian/set", payload: "OFF",
    native: {lighting: {kind: "circadian", enabled: false}}, outputs: [0]},
  {label: "sleep", register: registerCircadian, settings: {}, topic: "home/test/sleep/set", payload: "ON",
    native: {lighting: {kind: "sleep", enabled: true}}, outputs: [0]},
  {label: "circadian wake time", register: registerCircadian, settings: {}, topic: "home/test/wake-time/set", payload: "06:30",
    native: {lighting: {kind: "schedule", wakeTime: "06:30"}}, outputs: [0]},
  {label: "house schedule wake time", register: registerHouseMqtt, settings: {},
    topic: (suffix) => `home/parity-${suffix}/schedule/wake-time/set`.toLowerCase(), payload: "06:30",
    native: {lighting: {kind: "schedule", wakeTime: "06:30"}}, outputs: [], before: houseFor, stateOf: (suffix) => `parity-house-${suffix}`},
  {label: "cover open", register: registerCover, settings: {topicName: "left"}, topic: "home/test/cover/left/set", payload: "OPEN",
    native: {payload: "open", source: "home-assistant"}, outputs: [0, 1, 2]},
  {label: "cover position", register: registerCover, settings: {topicName: "left"}, topic: "home/test/cover/left/position/set", payload: "40",
    native: {payload: 40, source: "home-assistant"}, outputs: [0, 1, 2]},
  {label: "receiver volume", register: registerAvr, settings: {}, topic: "home/test/receiver/volume/set", payload: "-35",
    native: {avr: {kind: "volume", requestId: `mqtt-volume-${Date.parse("2026-12-01T10:00:00Z") + 300}-1`, mode: "absolute", valueDb: -35}},
    outputs: [0, 1], settleMs: 300},
  {label: "scene", register: registerScene, settings: {name: "Exercise mode", lights: "[{\"area\":\"test\",\"target\":\"main\",\"state\":\"OFF\"}]"},
    topic: "home/test/scene/exercise_mode/set", payload: "ON", native: {scene: {kind: "start"}}, outputs: [0, 1]},
  {label: "theatre request", register: registerTheatreStateContract, settings: {activities: "[\"off\",\"tv\"]"}, topic: "home/test/theatre/request",
    payload: "{\"requestId\":\"parity-1\",\"activity\":\"tv\"}", native: {theatre: {kind: "request", requestId: "parity-1", activity: "tv"}}, outputs: [0]}
];

for (const row of PARITY) {
  test(`S2 parity: ${row.label}, its set topic through the Broker and its own wired message give the same outcome; by wire it is refused`, async (t) => {
    if (row.register === registerHouseMqtt) {
      // Its topic is named after its house schedule: one per run, so read it there.
      const probe = fakeBroker();
      builtNodes.set("parity-house-probe-broker", probe);
      const extra = houseFor("probe");
      const node = new (runtime(registerHouseMqtt).Constructor)({id: "parity-house-mqtt-probe", area: "", name: "", ...extra, homeAssistant: "state", broker: "parity-house-probe-broker"});
      t.after(() => close(node));
      probe.connect();
      assert.ok([...probe.subscriptions.keys()].some((topic) => topic.endsWith("/schedule/wake-time/set")), `${JSON.stringify(node.errors)} ${[...probe.subscriptions.keys()].join(", ")}`);
    }
    await parity(t, row);
  });
}

test("circadian and scene with a broker: their work runs once as the flows start, never waiting on MQTT; each connect only announces (#287)", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const port = (sent: unknown[], index: number) => sent.flatMap((envelope) => {
    const out = (envelope as Envelope)[index];
    return out === null || out === undefined ? [] : Array.isArray(out) ? out : [out];
  });
  const broker = fakeBroker();
  builtNodes.set("broker-287", broker);
  const settings = {area: "test", homeAssistant: "state", broker: "broker-287", idScheme: "node"};
  const circadianRuntime = runtime(registerCircadian);
  const circadian = new circadianRuntime.Constructor({id: "circadian-287", ...settings});
  const sceneRuntime = runtime(registerScene, {}, STORE);
  const sceneConfig = {id: "scene-287", name: "Bath", safetyHours: 4, lights: "[{\"area\":\"test\",\"target\":\"main\",\"state\":\"ON\"}]", ...settings};
  const before = new sceneRuntime.Constructor(sceneConfig);
  await receive(before, {scene: {kind: "start"}});
  await close(before);
  // Redeployed while on, with its broker not (yet) connected.
  const scene = new sceneRuntime.Constructor(sceneConfig);
  for (const node of [circadian, scene]) t.after(() => close(node));
  assert.deepEqual([circadian.errors, scene.errors], [[], []]);
  const styles = () => port(circadian.sent, 0).filter((message) => (message.lighting as {kind?: string} | undefined)?.kind === "style").length;
  const pauses = () => port(scene.sent, 1).filter((message) => message.source === "pause" && message.payload === true).length;

  circadianRuntime.events.emit("flows:started");
  sceneRuntime.events.emit("flows:started");
  assert.equal(styles(), 1, "styled as the flows start, the broker down");
  assert.equal(pauses(), 1, "the scene's pause renewed as the flows start, the broker down");

  broker.connect();
  assert.equal(styles(), 1, "no second style on connect");
  assert.equal(pauses(), 1, "no second renewal on connect");
  assert.ok(broker.published.some(({topic, payload}) => topic === "home/test/circadian/availability" && payload === "online"), "circadian announced");
  assert.ok(broker.published.some(({topic, payload}) => topic === "home/test/scene/bath/state" && payload === "ON"), "the scene's state announced");

  broker.disconnect();
  broker.published.length = 0;
  broker.connect();
  assert.deepEqual([styles(), pauses()], [1, 1], "a reconnect only announces");
  assert.ok(broker.published.some(({topic, payload}) => topic === "home/test/scene/bath/state" && payload === "ON"));
});

test("7.0 (C2): two topic roots in one process don't leak: each runtime's nodes publish under their own", async (t) => {
  const run = async (root: string | undefined, id: string) => {
    const {config, broker} = withBroker({id, area: "Living Room", onTargets: "[\"main\"]", homeAssistant: "state"});
    const node = new (runtime(registerMotion, {}, {settings: root === undefined ? {} : {homeAutomation: {topicRoot: root}}}).Constructor)(config);
    t.after(() => close(node));
    assert.deepEqual(node.errors, []);
    return {node, broker};
  };
  // Built in turn, then connected and driven interleaved.
  const site = await run("site-a/house", "motion-root-site");
  const home = await run(undefined, "motion-root-home");
  const other = await run("site-b", "motion-root-other");
  for (const {broker} of [site, home, other]) broker.connect();
  for (const {node} of [home, site, other]) await receive(node, {source: "delay", payload: 300});
  // Its own topics (discovery's are under Home Assistant's prefix, apart from the root).
  const roots = (broker: ReturnType<typeof fakeBroker>) => [...new Set(broker.published.filter(({topic}) => !topic.startsWith("homeassistant/"))
    .map(({topic}) => topic.split("/living_room/")[0]))];
  assert.deepEqual([roots(site.broker), roots(home.broker), roots(other.broker)], [["site-a/house"], ["home"], ["site-b"]]);
  assert.ok(site.broker.subscriptions.has("site-a/house/living_room/motion/delay/set"));
  assert.ok(home.broker.subscriptions.has("home/living_room/motion/delay/set"));
});

// Each module's type, and its name before 7.0, which 8.0 no longer registers.
const RENAMES: Array<[NodeInitializer, string, string]> = [
  [registerZ2mLight, "home-device-z2m-light", "home-z2m-light"], [registerZ2mCover, "home-device-z2m-cover", "home-z2m-cover"],
  [registerZ2mSensor, "home-device-z2m-sensor", "home-z2m-sensor"], [registerZ2mPower, "home-device-z2m-power", "home-z2m-power"],
  [registerShellySwitch, "home-device-shelly-switch", "home-shelly-switch"], [registerShellyCover, "home-device-shelly-cover", "home-shelly-cover"],
  [registerShellyPower, "home-device-shelly-power", "home-shelly-power"], [registerWled, "home-device-wled", "home-wled"],
  [registerSonyBravia, "home-device-sony-bravia", "home-sony-bravia"],
  [registerEverythingPresenceOne, "home-device-everything-presence-one", "home-everything-presence-one"],
  [registerApolloRPro1, "home-device-apollo-r-pro-1", "home-apollo-r-pro-1"],
  [registerRoom, "home-lighting-room-controller", "home-room-lighting-controller"], [registerOccupancy, "home-lighting-occupancy", "home-occupancy-fusion"],
  [registerMotion, "home-lighting-motion-policy", "home-motion-lighting-policy"], [registerSwitch, "home-lighting-switch-policy", "home-switch-lighting-policy"],
  [registerCircadian, "home-lighting-circadian-policy", "home-circadian-lighting-policy"], [registerScene, "home-lighting-scene", "home-scene"],
  [registerDisplay, "home-theatre-display-controller", "home-display-mode-controller"], [registerAvr, "home-theatre-avr-controller", "home-avr-controller"],
  [registerSource, "home-theatre-source-controller", "home-source-capability-controller"],
  [registerBacklighting, "home-theatre-backlighting-controller", "home-backlighting-controller"],
  [registerActivityLighting, "home-theatre-lighting-controller", "home-activity-lighting-controller"]
];

test("8.0: the 22 types renamed in 7.0 register their new name only; the old name is gone", () => {
  assert.equal(RENAMES.length, 22);
  for (const [register, newType, oldType] of RENAMES) {
    const registered: string[] = [];
    register({nodes: {registerType: (name: string) => registered.push(name)},
      settings: {}, log: {error() {}}, events: new EventEmitter()} as unknown as Parameters<NodeInitializer>[0]);
    assert.deepEqual(registered, [newType], `${newType}, never ${oldType}`);
  }
});

test("8.0 keeps the lasting defaults: a node saved without a numeric setting it has now still loads, on that setting's default", () => {
  // Each with only what it needs, as a flow saved before those settings were added has it.
  const nodes: Array<[string, NodeInitializer, Record<string, unknown>]> = [
    ["receiver", registerAvr, {area: "a", sources: "{}"}],
    ["backlighting", registerBacklighting, {area: "a", target: "backlight"}],
    ["room", registerRoom, {targets: "[]"}],
    ["scene", registerScene, {name: "Evening", area: "a", targets: "[]"}]
  ];
  for (const [label, register, config] of nodes) {
    const node = new (runtime(register).Constructor)(config);
    assert.deepEqual(node.errors, [], label);
    void close(node);
  }
});

// What a broker keeps retained, from what it was given: an empty payload clears.
function kept(broker: ReturnType<typeof withBroker>["broker"]): Map<string, string> {
  const topics = new Map<string, string>();
  for (const {topic, payload, retain} of broker.published) {
    if (!retain) continue;
    if (payload === "") topics.delete(topic);
    else topics.set(topic, payload);
  }
  return topics;
}

test("Home Assistant lights on a room: its entities announced, a tap a person's request answered with an ha- ID, its state followed; off, nothing but empty clears", async (t) => {
  const targets = "[{\"id\":\"cooking\"},{\"id\":\"dining\"}]";
  const roomRuntime = runtime(registerRoom);
  const {config, broker} = withBroker({id: "rl1", idScheme: "node", targets, area: "kitchen", homeAssistant: "discovery", homeAssistantLights: true});
  const room = new roomRuntime.Constructor(config);
  t.after(() => close(room));
  assert.deepEqual(room.errors, []);
  broker.connect();
  await settle();
  const entries = mqttOut(broker).filter(({topic, payload}) => topic.startsWith("homeassistant/light/") && payload !== "");
  assert.deepEqual(entries.map(({topic, retain}) => [topic, retain]), [
    ["homeassistant/light/nrha_rl1_cooking_light/config", true], ["homeassistant/light/nrha_rl1_dining_light/config", true],
    ["homeassistant/light/nrha_rl1_lights/config", true]]);
  for (const topic of ["home/kitchen/lighting/cooking/set", "home/kitchen/lighting/dining/set", "home/kitchen/lighting/set"]) {
    assert.ok(broker.subscriptions.has(topic), topic);
  }
  const answers = () => (room.sent as Array<Array<unknown>>).flatMap((outputs) => [outputs[2]].flat().filter(Boolean))
    .map((message) => (message as {answer: {requestId: string; outcome: string}}).answer);
  // Its light commands, not the readings it asks for at its startup.
  const commands = () => (room.sent as Array<Array<unknown>>).flatMap((outputs) => [outputs[0]].flat().filter(Boolean))
    .map((message) => (message as {light: {kind: string; target: string; state: string; source: string}}).light)
    .filter(({kind}) => kind === "command");

  // A tap on a light: a person's command for that light, from Home Assistant, answered.
  broker.deliver("home/kitchen/lighting/cooking/set", "ON");
  assert.deepEqual(commands().map(({target, state, source}) => [target, state, source]), [["cooking", "ON", "home-assistant"]]);
  assert.match(answers()[0]!.requestId, /^ha-\d+-1$/);
  assert.equal(answers()[0]!.outcome, "accepted");
  // Its light reports ON, showing that command: done, and the light and the room show ON.
  let from = broker.published.length;
  const replies = await receive<Array<unknown>>(room, {light: {kind: "observed", target: "cooking", on: true, fields: ["state"], showsLast: true,
    id: (commands()[0] as unknown as {id: string}).id, observedAt: new Date().toISOString()}});
  const done = replies.flatMap((outputs) => [outputs[2]].flat().filter(Boolean)).map((message) => (message as {answer: {requestId: string; outcome: string}}).answer);
  assert.deepEqual(done.map(({requestId, outcome}) => [requestId, outcome]), [[answers()[0]!.requestId, "done"]]);
  assert.deepEqual(mqttOut(broker, from).filter(({topic}) => topic.endsWith("/state")).map(({topic, payload, retain}) => [topic, payload, retain]),
    [["home/kitchen/lighting/cooking/state", "ON", true], ["home/kitchen/lighting/state", "ON", true]]);
  // A tap on the room's light, OFF: both lights, its own request ID.
  broker.deliver("home/kitchen/lighting/set", "OFF");
  assert.deepEqual(commands().slice(1).map(({target, state}) => [target, state]), [["cooking", "OFF"], ["dining", "OFF"]]);
  assert.match(answers().at(-1)!.requestId, /^ha-\d+-2$/);
  // A retained set (replayed on a reconnect) is never a tap.
  const sent = room.sent.length;
  broker.deliver("home/kitchen/lighting/set", "ON", true);
  assert.equal(room.sent.length, sent);

  // Off (not set), with discovery: its light entries only as empty clears, nothing retained, no set topics.
  const {config: offConfig, broker: offBroker} = withBroker({id: "rl2", idScheme: "node", targets, area: "pantry", homeAssistant: "discovery"});
  const off = new roomRuntime.Constructor(offConfig);
  t.after(() => close(off));
  offBroker.connect();
  await settle();
  const lights = mqttOut(offBroker).filter(({topic}) => topic.startsWith("homeassistant/light/") || /\/lighting\/(\w+\/)?(state|set)$/.test(topic));
  assert.ok(lights.length > 0 && lights.every(({topic, payload, retain}) => topic.startsWith("homeassistant/light/") && payload === "" && retain), JSON.stringify(lights));
  assert.ok(![...offBroker.subscriptions.keys()].some((topic) => topic.endsWith("/set")));
  assert.deepEqual([...kept(offBroker).keys()].filter((topic) => topic.startsWith("homeassistant/light/") || /\/(state|set)$/.test(topic)), [], "nothing kept");
});

test("Home Assistant lights switched off: a redeploy without a context store removes them; a deleted room clears its light entities and states", async () => {
  const targets = "[{\"id\":\"main\"}]";
  const roomRuntime = runtime(registerRoom);
  const {config, broker} = withBroker({id: "rl3", targets, area: "hall", homeAssistant: "discovery", homeAssistantLights: true});
  broker.connect();
  const on = new roomRuntime.Constructor(config);
  await settle();
  await receive(on, {light: {kind: "observed", target: "main", on: true, fields: ["state"], observedAt: new Date().toISOString()}});
  assert.ok(kept(broker).has("homeassistant/light/hall_main_light/config"));
  assert.equal(kept(broker).get("home/hall/lighting/state"), "ON");
  // Redeployed with the option off, and no context store: its record is gone, and still the entities go.
  await close(on);
  const off = new roomRuntime.Constructor({...config, homeAssistantLights: false});
  broker.connect();
  await settle();
  assert.equal(kept(broker).get("homeassistant/light/hall_main_light/config"), undefined);
  assert.equal(kept(broker).get("homeassistant/light/hall_lights/config"), undefined);
  await close(off);
  // With a context store, a target removed takes its light and state with it.
  const storedRuntime = runtime(registerRoom, {}, STORE);
  const stored = withBroker({id: "rl4", idScheme: "node", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]", area: "den", homeAssistant: "discovery", homeAssistantLights: true});
  stored.broker.connect();
  const both = new storedRuntime.Constructor(stored.config);
  await settle();
  await receive(both, {light: {kind: "observed", target: "lamp", on: true, fields: ["state"], observedAt: new Date().toISOString()}});
  assert.equal(kept(stored.broker).get("home/den/lighting/lamp/state"), "ON");
  await close(both);
  const one = new storedRuntime.Constructor({...stored.config, targets: "[{\"id\":\"main\"}]"});
  await settle();
  assert.ok(!kept(stored.broker).has("homeassistant/light/nrha_rl4_lamp_light/config"));
  assert.ok(!kept(stored.broker).has("home/den/lighting/lamp/state"));
  assert.ok(kept(stored.broker).has("homeassistant/light/nrha_rl4_main_light/config"));
  await close(one);
  // Deleted with them on: every entry and state cleared.
  const again = new roomRuntime.Constructor(config);
  broker.connect();
  await settle();
  await receive(again, {light: {kind: "observed", target: "main", on: true, fields: ["state"], observedAt: new Date().toISOString()}});
  roomRuntime.flowNodeIds.delete("rl3");
  const cleared = (await stopped(again, broker, true)).filter(({payload}) => payload === "").map(({topic}) => topic);
  for (const topic of ["homeassistant/light/hall_main_light/config", "homeassistant/light/hall_lights/config", "home/hall/lighting/main/state", "home/hall/lighting/state"]) {
    assert.ok(cleared.includes(topic), topic);
  }
});
