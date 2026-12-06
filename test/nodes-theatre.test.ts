"use strict";

// The home theatre nodes through the fake runtime: the activity and state
// contract, display, AVR, source, backlighting and activity lighting
// controllers, and their device nodes.

import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";
import type {Node, NodeInitializer} from "node-red";
import registerActivityLighting from "../nodes/activity-lighting-controller";
import registerBacklighting from "../nodes/backlighting-controller";
import registerTheatreActivity from "../nodes/theatre-activity-controller";
import registerTheatreStateContract from "../nodes/theatre-state-contract";
import registerAvr from "../nodes/avr-controller";
import registerDisplay from "../nodes/display-mode-controller";
import registerRoom from "../nodes/room-controller";
import registerZ2mLight from "../nodes/z2m-light";
import registerWled from "../nodes/wled";
import registerZ2mPower from "../nodes/z2m-power";
import registerDenonAvr from "../nodes/denon-avr";
import {denonCommand, denonReading, normaliseDenonAvrConfig, type NeutralAvrCommand} from "../lib/denon-avr";
import {socketFactories, type LineSocket} from "../lib/denon-connection";
import registerSonyBravia from "../nodes/sony-bravia";
import registerBroadlinkIr from "../nodes/broadlink-ir";
import {broadlinkTransports} from "../lib/broadlink-udp";
import {fakeBroadlink, irCodeOf} from "./helpers/fake-broadlink";
import registerShellyPower from "../nodes/shelly-power";
import {fakeBroker} from "./helpers/fake-broker";
import registerSource from "../nodes/source-capability-controller";
import {normaliseConfig as normaliseDisplayConfig, type DisplayCommand} from "../lib/display-mode-controller";
import {RuntimeNode, SendEnvelope, STORE, builtNodes, runtime, receive, close, withBroker, mqttOut, settle, stopped, traces, wait, savedState, displayConfig} from "./helpers/node-runtime";
import {receiverReads, receiverText} from "./helpers/receiver";

// The example's receiver, as its denon avr node has it.
const exampleReceiver = normaliseDenonAvrConfig({host: "avr.example", sources: JSON.stringify({shield: "SAT/CBL", playstation: "GAME"})});

test("AVR adapter emits neutral commands and bounded traces", async (t) => {
  const {Constructor} = runtime(registerAvr);
  const node = new Constructor({
    area: "lounge",
    receiverCommands: "neutral",
    sources: "{\"shield\":\"SAT/CBL\",\"playstation\":\"GAME\"}",
    retryMs: 2000,
    maxAttempts: 3
  });
  t.after(() => close(node));

  await receive<SendEnvelope>(
    node,
    receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r")
  );
  const sent = await receive<SendEnvelope>(node, {
    avr: {
      kind: "intent",
      requestId: "adapter-test",
      generation: 1,
      power: "on",
      source: "playstation"
    }
  });
  const command = sent[0]?.[0]?.[0];
  assert.equal(command?.payload, undefined, "no Denon text since 7.0");
  assert.equal(receiverText(command), "SIGAME\r", "its device node's text");
  assert.equal(command?.avr_command?.operation, "source");
  const trace = traces(node);
  assert.equal(trace.at(-1)?.component, "avr-controller");
  const accepted = trace.find((entry) => entry.event === "intent");
  assert.equal(accepted?.outcome, "accepted");
  assert.equal(trace.at(-1)?.event, "command");
  assert.equal(node.errors.length, 0);
});

test("source adapter emits semantic commands and target-state evidence", async (t) => {
  const {Constructor} = runtime(registerSource);
  const node = new Constructor({
    area: "lounge",
    sources: JSON.stringify({
      streamer: {activation: "command", deactivation: "command", confirmation: "active"}
    }),
    pollMs: 2000,
    confirmationTimeoutMs: 15000,
    maxAttempts: 2
  });
  t.after(() => close(node));

  const intent = await receive<SendEnvelope>(node, {
    sourceCapability: {
      kind: "intent",
      requestId: "source-adapter-test",
      generation: 1,
      sourceId: "streamer",
      action: "activate"
    }
  });
  assert.equal(intent[0]?.[0]?.[0]?.sourceCommand?.operation, "activate");
  assert.equal(intent[1]?.[1]?.[0]?.theatre?.status, "transitioning");

  const observedAt = new Date().toISOString();
  const observed = await receive<SendEnvelope>(node, {
    sourceCapability: {
      kind: "observed",
      sourceId: "streamer",
      generation: 1,
      status: "active",
      observedAt
    }
  });
  assert.equal(observed[0]?.[1]?.[0]?.theatre?.status, "ready");
  const trace = traces(node);
  assert.equal(trace.at(-1)?.component, "source-capability-controller");
  assert.equal(trace.at(-1)?.outcome, "ready");
  assert.equal(node.errors.length, 0);
});

test("activity lighting adapter preserves ownership and emits target evidence", async (t) => {
  const {Constructor} = runtime(registerActivityLighting);
  const node = new Constructor({
    area: "lounge",
    profiles: JSON.stringify({
      tv: {targets: ["wall", "lamp"], values: {brightnessPct: 25}}
    }),
    confirmationTimeoutMs: 15000,
    maxAttempts: 2
  });
  t.after(() => close(node));

  const intent = await receive<SendEnvelope>(node, {
    activityLighting: {
      kind: "intent",
      requestId: "lighting-adapter-test",
      generation: 1,
      profile: "tv"
    }
  });
  assert.equal(intent[0]?.[0]?.[0]?.lighting?.preserveManual, true);
  assert.equal(intent[0]?.[0]?.[0]?.lighting?.updateOnOnly, true);
  assert.equal(intent[1]?.[1]?.[0]?.theatre?.status, "transitioning");

  const observedAt = new Date().toISOString();
  await receive<SendEnvelope>(node, {
    activityLighting: {
      kind: "observed",
      generation: 1,
      target: "wall",
      on: true,
      manual: true,
      fields: ["brightness"], showsLast: false,
      observedAt
    }
  });
  const observed = await receive<SendEnvelope>(node, {
    activityLighting: {
      kind: "observed",
      generation: 1,
      target: "lamp",
      on: false,
      fields: [], showsLast: false,
      observedAt
    }
  });
  assert.equal(observed[0]?.[1]?.[0]?.theatre?.status, "ready");
  assert.equal(traces(node).at(-1)?.component, "activity-lighting-controller");
  assert.equal(node.errors.length, 0);
});

test("backlighting adapter waits for the light's observed power before ready", async (t) => {
  const {Constructor} = runtime(registerBacklighting);
  const node = new Constructor({area: "lounge", drives: "light", target: "backlight", pollMs: 2000, confirmationTimeoutMs: 15000, maxAttempts: 2});
  t.after(() => close(node));

  const intent = await receive<SendEnvelope>(node, {
    backlighting: {kind: "intent", requestId: "backlighting-adapter-test", generation: 1, power: "on"}
  });
  const command = (intent[0]?.[0]?.[0] as {light?: {kind: string; target: string; state: string; id: string}} | undefined)?.light;
  assert.deepEqual([command?.kind, command?.target, command?.state], ["command", "backlight", "ON"]);
  assert.equal(intent[1]?.[1]?.[0]?.theatre?.status, "transitioning");

  const result = await receive<SendEnvelope>(node, {light: {kind: "command_result", target: "backlight", id: command!.id, ok: true}});
  assert.notEqual(result[0]?.[1]?.[0]?.theatre?.status, "ready");

  const observed = await receive<SendEnvelope>(node, {
    light: {kind: "observed", target: "backlight", on: true, fields: [], showsLast: true, id: command!.id, observedAt: new Date().toISOString()}
  });
  assert.equal(observed[0]?.[1]?.[0]?.theatre?.status, "ready");
  assert.equal(traces(node).at(-1)?.component, "backlighting-controller");
  assert.equal(node.errors.length, 0);
});

test("7.0: a backlighting controller saved on its device messages sends the backlight nothing until switched, says so, and refuses their readings (D16)", async (t) => {
  for (const drives of [{}, {drives: "backlighting"}]) {
    const node = new (runtime(registerBacklighting).Constructor)({area: "lounge", pollMs: 2000, confirmationTimeoutMs: 15000, maxAttempts: 2, ...drives});
    t.after(() => close(node));
    assert.deepEqual(node.errors, [], "still valid");
    assert.equal(node.warnings.filter((warning) => /^driving the backlight through backlighting device messages was removed in 7\.0, so this node sends the backlight nothing/.test(String(warning))).length, 1);
    const intent = await receive<SendEnvelope>(node, {backlighting: {kind: "intent", requestId: "saved-1", generation: 1, power: "on"}});
    assert.deepEqual(intent.flatMap((envelope) => envelope[0] ?? []), [], "nothing for the backlight");
    assert.equal(intent.flatMap((envelope) => envelope[1] ?? [])[0]?.theatre?.status, "transitioning", "its theatre side runs");
    // Its device's readings on the removed contract: not read, said once.
    for (let i = 0; i < 2; i += 1) {
      assert.deepEqual(await receive(node, {backlighting: {kind: "observed", generation: 1, power: "on", observedAt: new Date().toISOString()}}), []);
    }
    assert.equal(node.warnings.filter((warning) => /^backlighting device readings .* were removed in 7\.0 and aren't read/.test(String(warning))).length, 1);
    assert.match((node.statuses.at(-1) as {text: string}).text, / · backlight: wire a light to output 1, then set Drives to a light · backlighting readings not used: wire the light back$/);
  }
});

test("theatre activity adapter emits semantic target plans and complete state", async (t) => {
  const {Constructor} = runtime(registerTheatreActivity);
  const profile = {
    display: {mode: "tv"},
    avr: {power: "on", source: "streamer"},
    source: {action: "activate", sourceId: "streamer", readiness: "required"},
    lighting: {profile: "tv"},
    backlighting: {power: "on"}
  };
  const node = new Constructor({
    area: "lounge",
    freshnessMs: 30000,
    activityProfiles: JSON.stringify({tv_streamer: profile})
  });
  t.after(() => close(node));

  const sent = await receive<SendEnvelope>(node, {
    theatre: {
      kind: "intent",
      requestId: "activity-adapter-test",
      generation: 1,
      activity: "tv_streamer",
      requestedAt: "2026-11-21T17:00:00.000Z"
    }
  });
  assert.equal(sent[0]?.[0]?.length, 5);
  assert.equal(sent[0]?.[0]?.[0]?.theatreCommand?.target, "display");
  const state = sent[1]?.[1]?.find((entry) => entry.theatre?.kind === "state");
  assert.equal(state?.theatre?.desiredActivity, "tv_streamer");
  assert.equal(state?.theatre?.requestedAt, "2026-11-21T17:00:00.000Z");
  assert.equal(traces(node).at(-1)?.component, "theatre-activity-controller");
  assert.equal(node.errors.length, 0);
});

test("theatre state adapter bridges non-retained requests and retained HA truth", async (t) => {
  const {Constructor} = runtime(registerTheatreStateContract);
  const {config, broker} = withBroker({
    area: "lounge",
    displayName: "Lounge",
    baseTopic: "home/lounge/theatre",
    discoveryPrefix: "homeassistant",
    activities: "[\"off\",\"tv_streamer\"]"
  });
  const node = new Constructor(config);
  t.after(() => close(node));

  // Its startup, as its Broker connects: all retained.
  broker.connect();
  const startup = mqttOut(broker);
  assert.equal(startup.length, 14);
  assert.equal(startup.every((entry) => entry.retain === true), true);

  // A request from Home Assistant, through the Broker.
  broker.deliver("home/lounge/theatre/request", JSON.stringify({requestId: "mqtt-adapter-test", activity: "tv_streamer"}));
  const requested = node.sent.at(-1) as SendEnvelope;
  assert.equal(requested?.[0]?.[0]?.theatre?.kind, "intent");
  assert.equal(requested?.[0]?.[0]?.theatre?.generation, 1);

  const before = broker.published.length;
  await receive<SendEnvelope>(node, {
    theatre: {
      kind: "state",
      area: "lounge",
      requestId: "mqtt-adapter-test",
      generation: 1,
      desiredActivity: "tv_streamer",
      requestedAt: new Date().toISOString(),
      currentActivity: "unknown",
      phase: "transitioning",
      availability: "unknown",
      transitionStartedAt: new Date().toISOString(),
      transitionCompletedAt: null,
      targets: {},
      failure: null,
      degraded: []
    }
  });
  const phase = mqttOut(broker, before).find((entry) => entry.topic === "home/lounge/theatre/phase");
  assert.equal(phase?.payload, "transitioning");
  assert.equal(phase?.retain, true);
  assert.equal(traces(node).at(-1)?.component, "theatre-state-contract");
  assert.equal(node.errors.length, 0);
});

test("activity lighting adapter re-observes a deadline that passed during a redeploy", async (t) => {
  const {Constructor} = runtime(registerActivityLighting, {}, STORE);
  const lightingConfig = {
    area: "lounge",
    profiles: JSON.stringify({tv: {targets: ["wall"], values: {brightnessPct: 25}}}),
    confirmationTimeoutMs: 15000,
    maxAttempts: 1
  };
  const before = new Constructor(lightingConfig);
  await receive<SendEnvelope>(before, {
    activityLighting: {kind: "intent", requestId: "lighting-redeploy", generation: 1, profile: "tv"}
  });
  await close(before);
  const state = savedState(before);
  const pending = state.pending as Record<string, unknown>;
  before.context().set("state", {...state, pending: {...pending, deadlineAt: Date.now() - 1000}});

  const after = new Constructor(lightingConfig);
  t.after(() => close(after));
  assert.equal(after.sent.length, 0);
  await wait(50);
  const envelopes = after.sent as SendEnvelope[];
  assert.deepEqual(envelopes.flatMap((envelope) => envelope[0] ?? []).map((message) => message.activityLightingCommand?.operation), ["observe"]);
  assert.deepEqual(envelopes.map((envelope) => envelope[1]?.[0]?.theatre?.status).filter(Boolean), ["confirming"]);
  assert.equal(traces(after).at(-1)?.event, "startup");
});

test("backlighting adapter re-observes a pending command after a redeploy", async (t) => {
  const {Constructor} = runtime(registerBacklighting, {}, STORE);
  const backlightingConfig = {area: "lounge", drives: "light", target: "backlight", pollMs: 2000, confirmationTimeoutMs: 15000, maxAttempts: 2};
  const before = new Constructor(backlightingConfig);
  await receive<SendEnvelope>(before, {
    backlighting: {kind: "intent", requestId: "backlighting-redeploy", generation: 1, power: "on"}
  });
  await close(before);
  const state = savedState(before);
  const pending = state.pending as Record<string, unknown>;
  before.context().set("state", {...state, pending: {...pending, nextAt: Date.now() + 100}});

  const after = new Constructor(backlightingConfig);
  t.after(() => close(after));
  assert.equal(after.sent.length, 0);
  await wait(50);
  const kinds = (after.sent as SendEnvelope[]).flatMap((envelope) => envelope[0] ?? [])
    .map((message) => (message as {light?: {kind?: string}}).light?.kind);
  assert.deepEqual(kinds, ["observe"]);
  assert.equal((savedState(after).pending as Record<string, unknown>).operation, "observe");
});

// Fake TV, screen and projector meter: TV in standby, screen open, projector at `watts`.
function fakeDisplayDevices(t: {after(fn: () => void): void}) {
  const realFetch = globalThis.fetch;
  const devices = {watts: 2};
  globalThis.fetch = (async (url: string | URL | Request) => {
    const key = String(url instanceof Request ? url.url : url);
    const body = key.includes("sony")
      ? {result: [{status: "standby"}], id: 50}
      : key.includes("Cover.GetStatus")
        ? {current_pos: 100, state: "stopped"}
        : {apower: devices.watts};
    return new Response(JSON.stringify(body), {status: 200});
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  return devices;
}

// One of the example's display device nodes (by its type) answering a
// message from the display's output 3, from the devices' values: the reply
// that goes back into the display, or null when the message isn't its own.
// Each change it makes is named in `changes`.
const DISPLAY_DEVICE_TYPES = ["home-device-sony-bravia", "home-device-shelly-cover", "home-device-shelly-power", "home-device-broadlink-ir"];

function displayDeviceAnswer(type: string, msg: Record<string, unknown>, devices: {tv: string; screen: number; projectorWatts: number},
  changes: string[] = []): Record<string, unknown> | null {
  const display = msg.display_command as (DisplayCommand & {power?: string}) | undefined;
  const cover = msg.cover_command as {operation: string; position?: number} | undefined;
  const observedAt = new Date().toISOString();
  if (type === "home-device-shelly-cover" && cover) {
    if (cover.operation !== "observe") {
      changes.push("screen move");
      devices.screen = cover.operation === "close" ? 0 : cover.operation === "open" ? 100 : cover.position ?? devices.screen;
    }
    return {cover: {kind: "observed", position: devices.screen, motion: "stopped", observedAt}};
  }
  if (type === "home-device-sony-bravia" && display?.device === "tv") {
    if (display.operation === "set_power") {
      changes.push("tv set power");
      devices.tv = display.power!;
    }
    return {display: {kind: "observed", device: "tv", power: devices.tv, source: "device", generation: display.generation, observedAt}};
  }
  if (type === "home-device-shelly-power" && display?.device === "projector" && display.operation === "query_power") {
    return {power: {kind: "observed", watts: devices.projectorWatts, observedAt}};
  }
  // The projector's IR node presses; its output isn't wired back.
  if (type === "home-device-broadlink-ir" && display?.device === "projector" && display.operation === "set_power") changes.push("projector set power");
  return null;
}

// The projector's power commands, on the display's device output (output 2 since 7.0).
function projectorPowerCommands(node: RuntimeNode): number {
  return (node.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
    .filter((msg) => {
      const command = (msg as {display_command?: DisplayCommand}).display_command;
      return command?.device === "projector" && command.operation === "set_power";
    }).length;
}

// The display's device nodes (sony bravia, shelly cover, shelly power, and
// broadlink ir, which answers nothing), answering what it has sent on its device output since `from`, from
// these devices' values. Returns how far it has served.
async function serveDisplay(node: RuntimeNode, devices: {tv: "on" | "standby"; screen: number; watts: number}, from = 0): Promise<number> {
  const sent = node.sent.length;
  const commands = (node.sent as SendEnvelope[]).slice(from, sent).flatMap((envelope) => envelope[1] ?? []) as Array<Record<string, unknown>>;
  const observedAt = new Date().toISOString();
  for (const msg of commands) {
    const display = msg.display_command as (DisplayCommand & {power?: string}) | undefined;
    const cover = msg.cover_command as {operation: string; position?: number} | undefined;
    if (cover) {
      if (cover.operation === "set_position") devices.screen = cover.position ?? devices.screen;
      else if (cover.operation === "open") devices.screen = 100;
      else if (cover.operation === "close") devices.screen = 0;
      await receive(node, {cover: {kind: "observed", position: devices.screen, motion: "stopped", observedAt}});
    } else if (display?.device === "tv") {
      if (display.operation === "set_power") devices.tv = display.power as "on" | "standby";
      await receive(node, {display: {kind: "observed", device: "tv", power: devices.tv, source: "device", generation: display.generation, observedAt}});
    } else if (display?.device === "projector" && display.operation === "query_power") {
      await receive(node, {power: {kind: "observed", watts: devices.watts, observedAt}});
    }
    // The projector's set_power goes to its broadlink ir node, which presses: nothing comes back but its meter's reading.
  }
  return sent;
}

test("display node: the TV's commands go out on its device output to a sony bravia node, whose readings it reads", async (t) => {
  const devices = fakeDisplayDevices(t);
  const asked: string[] = [];
  const bravia = globalThis.fetch;
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    asked.push(String(url instanceof Request ? url.url : url));
    return bravia(url, init);
  }) as typeof fetch;
  const node = new (runtime(registerDisplay).Constructor)(displayConfig);
  const tv = new (runtime(registerSonyBravia, {psk: "synthetic"}).Constructor)({host: "tv.invalid"});
  t.after(() => close(node));
  t.after(() => close(tv));
  assert.deepEqual([node.errors, node.warnings], [[], []]);
  await receive(node, {display: {kind: "startup"}});
  await wait(50);
  const commands = (node.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
    .filter((msg) => (msg as {display_command?: DisplayCommand}).display_command?.device === "tv");
  assert.deepEqual(commands.map((msg) => msg.payload), ["query"]);
  assert.equal(asked.length, 0, "the controller itself connects to nothing");
  // Wired on: the bravia node reads the TV and its reading goes back in.
  const readings: Array<Record<string, unknown>> = [];
  for (const command of commands) {
    for (const [msg] of await receive<Array<Record<string, unknown>>>(tv, command as Record<string, unknown>)) readings.push(msg!);
  }
  assert.deepEqual(readings.map(({payload}) => payload), ["standby"]);
  assert.match((tv.statuses.at(-1) as {text: string}).text, /^standby$/);
  assert.ok(asked.some((url) => url.includes("tv.invalid/sony/system")));
  for (const reading of readings) await receive(node, reading);
  const state = savedState(node) as {observed: {tv?: {power: string}}};
  assert.equal(state.observed.tv?.power, "standby");
  assert.equal(devices.watts, 2);
  // A command for another device passes the bravia node by.
  assert.deepEqual(await receive(tv, {display_command: {device: "projector", operation: "query_power", generation: 1}}), []);
  assert.deepEqual(await receive(tv, {payload: "anything"}), []);
});

test("display node: the screen's commands go out on its device output as cover commands, and a cover node's readings come back", async (t) => {
  const node = new (runtime(registerDisplay).Constructor)(displayConfig);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  await receive(node, {display: {kind: "startup"}});
  await wait(50);
  const covers = (node.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
    .filter((msg) => (msg as {cover_command?: unknown}).cover_command);
  assert.deepEqual(covers.map((msg) => [msg.payload, (msg as {cover_command: {operation: string}}).cover_command.operation]), [["observe", "observe"]]);
  // The cover node's reading, as shelly cover sends it.
  await receive(node, {payload: 0, cover: {kind: "observed", position: 0, motion: "stopped", observedAt: new Date().toISOString()}});
  const screen = (savedState(node) as {observed: {screen: {position: number; state: string; source: string}}}).observed.screen;
  assert.deepEqual([screen.position, screen.state, screen.source], [0, "closed", "device"]);
});

test("a shelly power node through a broker answers a display controller's every projector query, steady draw included", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-shelly-power", broker);
  const meter = new (runtime(registerShellyPower).Constructor)({id: "projector-meter", topicPrefix: "shellyplus1pm-test", channel: 1, broker: "broker-shelly-power"});
  const display = new (runtime(registerDisplay).Constructor)(displayConfig);
  for (const node of [meter, display]) t.after(() => close(node));
  assert.deepEqual(meter.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()].sort(),
    ["shellyplus1pm-test/events/rpc", "shellyplus1pm-test/online", "shellyplus1pm-test/status/switch:1"]);
  broker.connect();
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]), [["shellyplus1pm-test/command/switch:1", "status_update"]]);
  let queried = 0;
  let answered = 0;
  const serve = async () => {
    const queries = (display.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
      .filter((msg) => (msg as {display_command?: DisplayCommand}).display_command?.operation === "query_power" &&
        (msg as {display_command?: DisplayCommand}).display_command?.device === "projector").slice(queried);
    queried += queries.length;
    for (const query of queries) {
      await receive(meter, query as Record<string, unknown>);
      broker.deliver("shellyplus1pm-test/status/switch:1", "{\"id\":1,\"output\":true,\"apower\":2}");
    }
    const readings = (meter.sent as Array<Array<Array<Record<string, unknown>>>>).flatMap(([out]) => out ?? []).slice(answered);
    answered += readings.length;
    for (const reading of readings) await receive(display, reading);
    return queries.length;
  };
  const projectorSeen = () => (savedState(display) as {seen: {projector: boolean}}).seen.projector;
  await receive(display, {display: {kind: "startup"}});
  await wait(50);
  assert.equal(await serve(), 1);
  assert.equal(projectorSeen(), true);
  await receive(display, {display: {kind: "intent", requestId: "watch", generation: 1, mode: "tv"}});
  await wait(50);
  assert.equal(await serve(), 1);
  assert.equal(projectorSeen(), true, "the same 2 W answers again");
  assert.match((meter.statuses.at(-1) as {text: string}).text, /^2 W$/);
  const lonely = new (runtime(registerShellyPower).Constructor)({id: "shelly-power-lonely", topicPrefix: "x"});
  t.after(() => close(lonely));
  assert.match(String(lonely.errors[0]), /choose its MQTT broker/);
});

test("7.0: a display's own TV, screen and meter hosts are ignored, each said once, its status naming the node to add (D3-D5)", async (t) => {
  const asked: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    asked.push(String(url));
    return new Response("{}", {status: 200});
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  // As saved by 6.x, the meter host under either name (the one before 5.0 included).
  for (const meter of [{projectorPowerMeterHost: "meter.invalid"}, {projectorMeterHost: "old-meter.invalid"}]) {
    const node = new (runtime(registerDisplay).Constructor)({...displayConfig, tvHost: "tv.invalid", screenHost: "screen.invalid", ...meter});
    t.after(() => close(node));
    assert.deepEqual(node.errors, [], "still valid");
    for (const [pattern, host] of [[/^TV host was removed in 7\.0 and is ignored: wire a sony bravia node/, "TV"],
      [/^Screen controller host was removed in 7\.0 and is ignored: wire a cover node/, "screen"],
      [/^Projector power meter host was removed in 7\.0 and is ignored: wire a power meter node/, "meter"]] as const) {
      assert.equal(node.warnings.filter((warning) => pattern.test(String(warning))).length, 1, host);
    }
    await receive(node, {display: {kind: "startup"}});
    await wait(50);
    assert.match((node.statuses.at(-1) as {text: string}).text,
      / · TV host: add a sony bravia node on its device output · screen host: add a shelly cover node on its device output · meter host: add a shelly power node on its device output$/);
    // Every device is still asked, through output 3; nothing directly.
    const devices = (node.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
      .map((msg) => (msg as {display_command?: DisplayCommand}).display_command?.device ?? "screen").sort();
    assert.deepEqual(devices, ["projector", "screen", "tv"]);
    assert.deepEqual(asked, []);
  }
});

// A Broadlink node on a blaster in memory, in place of UDP.
function broadlinkNode(t: {after(fn: () => void): void}, config: Record<string, unknown>, prepare: (device: ReturnType<typeof fakeBroadlink>["device"]) => void = () => undefined) {
  const fake = fakeBroadlink();
  prepare(fake.device);
  const create = broadlinkTransports.create;
  broadlinkTransports.create = () => fake.transport;
  const node = new (runtime(registerBroadlinkIr).Constructor)({host: "blaster.invalid", ...config});
  broadlinkTransports.create = create;
  t.after(() => close(node));
  return {node, device: fake.device};
}

test("broadlink ir node: the display controller's power toggle sends the power code, and the result comes back", async (t) => {
  const on = irCodeOf([0x01, 0x24, 0x92, 0x12, 0x12]);
  const off = irCodeOf([0x01, 0x24, 0x92, 0x12, 0x30]);
  const {node, device} = broadlinkNode(t, {powerCode: `${on.toString("base64")}, ${off.toString("base64")}`});
  assert.deepEqual(node.errors, []);
  await wait(10);
  assert.equal((node.statuses.at(-1) as {text: string}).text, "ready");
  // As output 1 sends it today.
  const first = (await receive<Array<Record<string, unknown>>>(node, {payload: "power", display_command: {device: "projector", operation: "power_toggle", generation: 3}}))[0]?.[0];
  assert.deepEqual(first!.display, {kind: "command_result", generation: 3, ok: true});
  // The device contract's form; a toggle pair alternates.
  await receive(node, {display: {kind: "command", device: "projector", operation: "power_toggle", generation: 4}});
  assert.deepEqual(device.sent, [on, off]);
  assert.equal((node.statuses.at(-1) as {text: string}).text, "sent");
  // Other devices' commands and other messages are ignored.
  assert.deepEqual(await receive(node, {display_command: {device: "tv", operation: "set_power"}}), []);
  assert.deepEqual(await receive(node, {payload: "anything"}), []);
});

test("broadlink ir node: a projector's set_power on is one press; standby is a press and, with Confirm press after, a second (L2)", async (t) => {
  const code = irCodeOf([0x01, 0x24, 0x92, 0x12, 0x12]);
  const {node, device} = broadlinkNode(t, {powerCode: code.toString("base64"), confirmMs: 100});
  await wait(10);
  const on = (await receive<Array<Record<string, unknown>>>(node, {payload: "set", display_command: {device: "projector", operation: "set_power", power: "on", generation: 1}}))[0]?.[0];
  assert.deepEqual(on!.display, {kind: "command_result", generation: 1, ok: true});
  assert.equal(device.sent.length, 1);
  const started = Date.now();
  const off = (await receive<Array<Record<string, unknown>>>(node, {payload: "set", display_command: {device: "projector", operation: "set_power", power: "standby", generation: 2}}))[0]?.[0];
  assert.deepEqual(off!.display, {kind: "command_result", generation: 2, ok: true});
  assert.equal(device.sent.length, 3, "a press and its confirm press");
  assert.ok(Date.now() - started >= 95, "the confirm press after its delay");
  // Without Confirm press after, standby is one press.
  const single = broadlinkNode(t, {powerCode: code.toString("base64")});
  await wait(10);
  await receive(single.node, {display: {kind: "command", device: "projector", operation: "set_power", power: "standby", generation: 3}});
  assert.equal(single.device.sent.length, 1);
});

test("7.0: a display saved with projector toggles sends the projector nothing until switched, says so, and runs the rest of its job (D2)", async (t) => {
  const removed = (warning: unknown) => /^Projector power by toggle \(on its first output, before 7\.0\) was removed in 7\.0, so this node sends the projector nothing/.test(String(warning));
  const fresh = new (runtime(registerDisplay).Constructor)(displayConfig);
  t.after(() => close(fresh));
  assert.deepEqual(fresh.warnings.filter(removed), []);
  // Saved before the setting existed (which meant toggles), and saved with "toggle".
  const {projectorPower: _power, ...unset} = displayConfig;
  for (const saved of [unset, {...unset, projectorPower: "toggle"}]) {
    const node = new (runtime(registerDisplay).Constructor)(saved);
    t.after(() => close(node));
    assert.deepEqual(node.errors, [], "still valid");
    assert.equal(node.warnings.filter(removed).length, 1);
    await receive(node, {display: {kind: "intent", requestId: "projector-1", generation: 1, mode: "projector"}});
    const devices = {tv: "on" as const, screen: 0, watts: 2};
    let served = 0;
    for (let round = 0; round < 4; round += 1) served = await serveDisplay(node, devices, served);
    assert.equal(projectorPowerCommands(node), 0, "no set_power for the projector");
    assert.ok((node.sent as SendEnvelope[]).every((envelope) => !envelope[0]), "and nothing on output 1, where its IR node is");
    assert.ok((node.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? []).length > 0, "the other devices still asked");
    assert.match((node.statuses.at(-1) as {text: string}).text, / · projector: wire broadlink ir to its device output, then set Projector power to set power$/);
  }
});

test("broadlink ir node: no code, or a locked blaster, fails the toggle with the reason", async (t) => {
  const {node} = broadlinkNode(t, {});
  const missing = (await receive<Array<Record<string, unknown>>>(node, {display_command: {device: "projector", operation: "power_toggle", generation: 1}}))[0]?.[0];
  assert.deepEqual(missing!.display, {kind: "command_result", generation: 1, ok: false, reason: "no_power_code"});
  const locked = broadlinkNode(t, {powerCode: irCodeOf([1, 2]).toString("base64")}, (device) => { device.locked = true; }).node;
  const refused = (await receive<Array<Record<string, unknown>>>(locked, {display_command: {device: "projector", operation: "power_toggle", generation: 2}}))[0]?.[0];
  assert.deepEqual(refused!.display, {kind: "command_result", generation: 2, ok: false, reason: "auth_refused"});
  assert.equal((locked.statuses.at(-1) as {text: string}).text, "refused: unlock it in the Broadlink app");
});

test("broadlink ir node: learning shows on the status, and the captured code comes out as base64", async (t) => {
  const code = irCodeOf([0x01, 0x24, 0x92, 0x00, 0x0d, 0x05]);
  const {node} = broadlinkNode(t, {learnSeconds: 5}, (device) => { device.captured = code; });
  const learning = receive<Array<Record<string, unknown>>>(node, {broadlink: {learn: true}});
  assert.equal((node.statuses.at(-1) as {text: string}).text, "learning: press the remote's button");
  const learnt = (await learning)[0]?.[0];
  assert.deepEqual(learnt!.broadlink, {kind: "observed", code: code.toString("base64")});
  assert.equal(learnt!.payload, code.toString("base64"));
  assert.equal((node.statuses.at(-1) as {text: string}).text, "captured");
});

test("broadlink ir node: its host is required, with no default; a power code must be Broadlink IR; only the RM4 mini model", () => {
  for (const [config, reason] of [[{host: ""}, /host is required/], [{host: "b.invalid", powerCode: Buffer.from([0xb2, 0, 0, 0]).toString("base64")}, /IR code/],
    [{host: "b.invalid", powerCode: "a,b,c"}, /IR code|pair/], [{host: "b.invalid", model: "rm-mini-3"}, /only the RM4 mini is supported for now/]] as const) {
    const node = new (runtime(registerBroadlinkIr).Constructor)(config);
    assert.match(String(node.errors[0]), reason);
  }
});

test("sony bravia node: an unreachable TV shows on its status and is reported to the controller", async (t) => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", {status: 401})) as typeof fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  const tv = new (runtime(registerSonyBravia, {psk: "synthetic"}).Constructor)({host: "tv.invalid", timeoutMs: 1000});
  t.after(() => close(tv));
  const sent = await receive<Array<Record<string, unknown>>>(tv, {display_command: {device: "tv", operation: "query_power", generation: 3}});
  const failure = sent[0]?.[0];
  assert.deepEqual(failure!.display, {kind: "transport_failed", device: "tv", operation: "query_power", generation: 3, reason: "http_401"});
  assert.deepEqual(tv.statuses.at(-1), {fill: "red", shape: "ring", text: "unreachable: http_401"});
  assert.ok(!JSON.stringify([failure, tv.statuses]).includes("synthetic"), "the key never leaves");
});

test("display node: it asks for the projector's power on its device output and reads what the flow sends", async (t) => {
  const node = new (runtime(registerDisplay).Constructor)(displayConfig);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  await receive(node, {display: {kind: "startup"}});
  await wait(50);
  const queries = (node.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
    .filter((msg) => (msg as {display_command?: DisplayCommand}).display_command?.device === "projector");
  assert.deepEqual(queries.map(({payload}) => payload), ["query"]);
  assert.equal((queries[0] as {display_command?: DisplayCommand}).display_command?.operation, "query_power");
  // The flow's reading, as any adapter would send it.
  await receive(node, {display: {kind: "observed", device: "projector", power: "standby", source: "plug"}});
  const state = savedState(node) as {observed: {projector: {power: string; watts: number | null; source: string}}};
  assert.deepEqual(state.observed.projector, {...state.observed.projector, power: "standby", watts: null, source: "plug"});
  // A power meter node's reading request and reading: the query carries power: {kind: "read"}, and msg.power is the projector's power.
  assert.deepEqual((queries[0] as {power?: unknown}).power, {kind: "read"});
  await receive(node, {power: {kind: "observed", watts: 180, observedAt: new Date().toISOString()}});
  const metered = savedState(node) as {observed: {projector: {power: string; watts: number | null}}};
  assert.deepEqual([metered.observed.projector.watts, metered.observed.projector.power], [180, "on"]);
});

async function displayStartingProjector(t: {after(fn: () => void): void}) {
  const devices = {tv: "on" as "on" | "standby", screen: 0, watts: 2};
  const {Constructor} = runtime(registerDisplay, {}, STORE);
  const before = new Constructor(displayConfig);
  await receive<SendEnvelope>(before, {display: {kind: "intent", requestId: "display-restart", generation: 1, mode: "projector"}});
  let served = 0;
  for (let round = 0; round < 4; round += 1) served = await serveDisplay(before, devices, served);
  assert.equal((savedState(before).pending as Record<string, unknown>).operation, "projector_start");
  assert.equal(projectorPowerCommands(before), 1);
  await close(before);
  return {Constructor, before, devices};
}

test("display adapter recovers a projector start that timed out during a restart", async (t) => {
  // dev-review repro: the projector warmed up while Node-RED was down.
  const {Constructor, before, devices} = await displayStartingProjector(t);
  const state = savedState(before);
  before.context().set("state", {
    ...state,
    // Downtime longer than the warm-up: its deadline and minimum have passed.
    pending: {...(state.pending as Record<string, unknown>), deadlineAt: Date.now() - 1000, nextAt: Date.now() - 1000, readyAt: Date.now() - 1000}
  });
  devices.watts = 300;

  const after = new Constructor(displayConfig);
  t.after(() => close(after));
  await wait(50);
  assert.equal(savedState(after).failure, null);
  await receive<SendEnvelope>(after, {display: {kind: "startup"}});
  let served = 0;
  for (let round = 0; round < 10 && savedState(after).phase !== "ready"; round += 1) {
    served = await serveDisplay(after, devices, served);
    await wait(20);
  }
  const recovered = savedState(after);
  assert.equal(recovered.phase, "ready");
  assert.equal(recovered.failure, null);
  assert.equal(recovered.blockedGeneration, null);
  assert.equal(projectorPowerCommands(after), 0);
  assert.equal(traces(after).some((entry) => entry.outcome === "failed"), false);
});

test("display adapter redeploy during warm-up never commands the projector again", async (t) => {
  // dev-review: a startup during warm-up used to re-issue the start toggle,
  // switching the warming projector off. The start in flight is now kept.
  const {Constructor, devices} = await displayStartingProjector(t);
  devices.watts = 5;

  const after = new Constructor(displayConfig);
  t.after(() => close(after));
  await wait(50);
  assert.equal(projectorPowerCommands(after), 0);
  await receive<SendEnvelope>(after, {display: {kind: "startup"}});
  let served = 0;
  for (let round = 0; round < 2; round += 1) served = await serveDisplay(after, devices, served);
  assert.equal(projectorPowerCommands(after), 0);
  assert.equal((savedState(after).pending as Record<string, unknown>).operation, "projector_start");
});

test("AVR adapter recovers a source change whose retries ran out during a restart", async (t) => {
  const {Constructor} = runtime(registerAvr, {}, STORE);
  const avrConfig = {area: "lounge", receiverCommands: "neutral", sources: "{\"shield\":\"SAT/CBL\",\"playstation\":\"GAME\"}", retryMs: 1000, maxAttempts: 3};
  const before = new Constructor(avrConfig);
  await receive<SendEnvelope>(before, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
  await receive<SendEnvelope>(before, {avr: {kind: "intent", requestId: "avr-restart", generation: 1, power: "on", source: "playstation"}});
  await close(before);
  const state = savedState(before);
  before.context().set("state", {
    ...state,
    pending: {...(state.pending as Record<string, unknown>), attempt: 3, deadlineAt: Date.now() - 1000}
  });

  const after = new Constructor(avrConfig);
  t.after(() => close(after));
  await wait(50);
  await receive<SendEnvelope>(after, {avr: {kind: "startup"}});
  await receive<SendEnvelope>(after, receiverReads("PWON\rZMON\rSIGAME\rMV31\r"));
  const recovered = savedState(after);
  assert.equal(recovered.phase, "ready");
  assert.equal(recovered.blockedGeneration, null);
  assert.equal(traces(after).some((entry) => entry.outcome === "failed"), false);
  const statuses = (after.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
    .map((message) => message.theatre?.status);
  assert.equal(statuses.includes("failed"), false);
});

test("wired contract and activity controller never lose a request to a recovery generation", async (t) => {
  // Wired as in examples/Home theatre activity.json: contract output 1 to the
  // controller, controller output 2 back to the contract. The user's request
  // reaches the contract before the controller's recovery snapshot does.
  const profiles = JSON.stringify({
    off: {display: {mode: "off"}, avr: {power: "off"}, source: {action: "deactivate", readiness: "optional"}, lighting: {profile: "off"}, backlighting: {power: "off"}},
    tv: {display: {mode: "tv"}, avr: {power: "on", source: "shield"}, source: {action: "activate", sourceId: "streamer", readiness: "required"}, lighting: {profile: "tv"}, backlighting: {power: "on"}}
  });
  const contract = new (runtime(registerTheatreStateContract).Constructor)(withBroker({
    area: "room", displayName: "Room", baseTopic: "home/room/theatre", discoveryPrefix: "homeassistant", activities: "[\"off\",\"tv\"]"
  }).config);
  const controller = new (runtime(registerTheatreActivity).Constructor)({
    area: "room", freshnessMs: 30000, activityProfiles: profiles
  });
  t.after(() => close(contract));
  t.after(() => close(controller));
  const output = (envelopes: SendEnvelope[], index: number) => envelopes.flatMap((envelope) => envelope[index] ?? []);

  await receive<SendEnvelope>(controller, {theatre: {kind: "startup"}});
  const recovery = await receive<SendEnvelope>(controller, {theatre: {kind: "recover", reason: "startup", observations: {}}});
  const snapshots = output(recovery, 1);

  // Two back-to-back requests reach the contract before any snapshot does.
  const first = await receive<SendEnvelope>(contract, {theatre: {kind: "request", requestId: "user-request-1", activity: "tv"}});
  const second = await receive<SendEnvelope>(contract, {theatre: {kind: "request", requestId: "user-request-2", activity: "off"}});
  const intents = [...output(first, 0), ...output(second, 0)];
  assert.equal(intents.length, 2);
  const states: Array<Record<string, unknown>> = [];
  for (const intent of intents) {
    const answer = await receive<SendEnvelope>(controller, intent as Record<string, unknown>);
    assert.equal(output(answer, 1).some((message) => message.theatre?.kind === "rejected"), false);
    states.push(...output(answer, 1) as Array<Record<string, unknown>>);
  }
  const state = controller.context().get("state") as {desired: {requestId: string; activity: string; generation: number}};
  assert.equal(state.desired.requestId, "user-request-2");
  assert.equal(state.desired.activity, "off");

  // The late recovery snapshots and the new states then reach the contract in order.
  for (const message of [...snapshots, ...states]) await receive<SendEnvelope>(contract, message as Record<string, unknown>);
  const contractState = contract.context().get("state") as {generation: number};
  assert.equal(contractState.generation, state.desired.generation);
});

test("AVR adapter rejects a configuration the reducer would reject, at deploy (Denon codes are its device node's since 7.0)", () => {
  for (const [label, overrides, reason] of [
    ["minimum volume above maximum", {minVolumeDb: -10, maxVolumeDb: -20}, /volume bounds/]
  ] as const) {
    const {Constructor} = runtime(registerAvr);
    const node = new Constructor({
      area: "lounge",
      sources: "{\"shield\":\"SAT/CBL\"}",
      retryMs: 2000,
      maxAttempts: 3,
      ...overrides
    });
    const status = node.statuses.at(-1) as {fill?: string; text?: string} | undefined;
    assert.equal(status?.fill, "red", label);
    assert.equal(status?.text, "invalid configuration", label);
    assert.match(String(node.errors[0]), /^invalid configuration: /, label);
    assert.match(String(node.errors[0]), reason, label);
    // Inert: no input handler was registered.
    assert.equal(node.emit("input", {avr: {kind: "startup"}}, () => {}, () => {}), false, label);
  }
});

test("every example display controller on set_power wires its broadlink ir node from output 3, not output 1", () => {
  for (const name of ["Home theatre activity.json", "Home theatre equipment.json"]) {
    const flow = JSON.parse(readFileSync(resolve(__dirname, "../../examples", name), "utf8")) as
      Array<{id: string; type: string; projectorPower?: string; wires?: string[][]}>;
    const blasters = new Set(flow.filter((node) => node.type === "home-device-broadlink-ir").map((node) => node.id));
    for (const display of flow.filter((node) => node.type === "home-display-mode-controller")) {
      assert.equal(display.projectorPower, "set-power", name);
      assert.deepEqual((display.wires?.[0] ?? []).filter((id) => blasters.has(id)), [], `${name}: no blaster on output 1`);
      assert.equal((display.wires?.[2] ?? []).filter((id) => blasters.has(id)).length, 1, `${name}: the blaster on output 3`);
    }
  }
});

test("the example theatre flow reaches ready with no translation and stays ready through refreshes", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "setInterval", "Date"], now: Date.parse("2026-11-23T20:00:00Z")});
  const flow = JSON.parse(readFileSync(resolve(__dirname, "../../examples/Home theatre activity.json"), "utf8")) as
    Array<Record<string, unknown> & {id: string; type: string; name?: string; wires?: string[][]}>;
  const registers: Record<string, NodeInitializer> = {
    "home-theatre-state-contract": registerTheatreStateContract,
    "home-theatre-activity-controller": registerTheatreActivity,
    "home-theatre-display-controller": registerDisplay,
    "home-theatre-avr-controller": registerAvr,
    "home-theatre-source-controller": registerSource,
    "home-theatre-lighting-controller": registerActivityLighting,
    "home-theatre-backlighting-controller": registerBacklighting,
    "home-lighting-room-controller": registerRoom,
    "home-device-z2m-light": registerZ2mLight
  };

  // The devices behind the controllers. The display controller reaches its
  // devices itself, so they answer its HTTP calls.
  const devices = {tv: "standby", screen: 0, projectorWatts: 0, avr: {PW: "STANDBY", ZM: "OFF", SI: "GAME", MV: "30"},
    source: {status: "inactive", changedAt: ""}, backlighting: "off"};
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const href = String(url);
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    let answer: unknown = {};
    if (href.endsWith("/sony/system")) {
      if (body.method === "getPowerStatus") answer = {result: [{status: devices.tv === "on" ? "active" : "standby"}]};
      else {
        devices.tv = (body.params as Array<{status: boolean}>)[0]!.status ? "on" : "standby";
        answer = {result: []};
      }
    } else if (href.includes("Cover.GetStatus")) answer = {current_pos: devices.screen, state: "stopped"};
    else if (href.includes("Cover.GoToPosition")) devices.screen = Number(body.pos);
    else if (href.includes("Switch.GetStatus")) answer = {apower: devices.projectorWatts};
    return new Response(JSON.stringify(answer), {status: 200, headers: {"content-type": "application/json"}});
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });

  // The example's broker: the contract reads its requests from it, and the light publishes to it.
  const broker = fakeBroker();
  builtNodes.set("example-mqtt-broker", broker);
  const nodes = new Map<string, RuntimeNode>();
  for (const entry of flow) {
    const register = registers[entry.type];
    if (!register) continue;
    // What the example leaves for the user to fill in.
    const config = entry.type === "home-theatre-state-contract" ? {...entry, area: "lounge"} : entry;
    // The type the flow names (a 6.x name until the examples move).
    const node = new (runtime(register, {}, {type: entry.type}).Constructor)(config);
    assert.deepEqual(node.errors, [], entry.type);
    nodes.set(entry.id, node);
    t.after(() => close(node));
  }
  const byId = new Map(flow.map((entry) => [entry.id, entry]));
  const property = (msg: Record<string, unknown>, path: string) =>
    path.split(".").reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], msg);
  const queue: Array<[string, Record<string, unknown>]> = [];
  const refreshes: string[] = [];
  // The topics the state contract publishes on its MQTT output.
  const contractTopics: string[] = [];

  function route(id: string, envelope: unknown) {
    const outputs = Array.isArray(envelope) ? envelope : [envelope];
    outputs.forEach((output, index) => {
      for (const msg of output === null || output === undefined ? [] : Array.isArray(output) ? output : [output]) {
        if (byId.get(id)!.type === "home-theatre-state-contract" && index === 1) contractTopics.push(String((msg as {topic?: unknown}).topic));
        for (const target of byId.get(id)!.wires?.[index] ?? []) queue.push([target, structuredClone(msg)]);
      }
    });
  }

  // The devices answer the commands that reach the example's debug nodes.
  function device(name: string, msg: Record<string, unknown>) {
    const now = new Date().toISOString();
    if (name === "avr commands") {
      // Through the denon avr node's own translation: its neutral command
      // as the receiver's text, and each line back as its neutral reading.
      const text = msg.avr_command && msg.payload === undefined
        ? denonCommand(msg.avr_command as NeutralAvrCommand, exampleReceiver)
        : Buffer.from(msg.payload as Uint8Array).toString("utf8");
      for (const query of text.split("\r").filter(Boolean)) {
        const code = query.slice(0, 2) as keyof typeof devices.avr;
        if (!query.endsWith("?")) devices.avr[code] = query.slice(2);
        const reading = denonReading(code + devices.avr[code], exampleReceiver, new Date());
        if (reading) queue.push([avrId, {avr: reading}]);
      }
    } else if (name === "source commands") {
      const command = msg.sourceCommand as {operation: string; generation: number; sourceId: string};
      if (command.operation !== "observe") {
        devices.source = {status: command.operation === "activate" ? "active" : "inactive", changedAt: now};
      }
      // A quiet source: its reading keeps the time it last changed.
      queue.push([sourceId, {sourceCapability: {kind: "observed", generation: command.generation, sourceId: command.sourceId,
        status: devices.source.status, observedAt: devices.source.changedAt || now}}]);
    } else if (name === "backlight commands (msg.light)") {
      // A light, as a wled node with that Target answers: a command shown and
      // named, an observe from what it shows.
      const light = msg.light as {kind: string; target: string; state?: string; id?: string};
      if (light.kind === "command") devices.backlighting = light.state === "ON" ? "on" : "off";
      queue.push([backlightingId, {light: {kind: "observed", target: light.target, on: devices.backlighting === "on", fields: [],
        showsLast: true, observedAt: now, ...(light.kind === "command" ? {id: light.id} : {})}}]);
    }
  }
  const idOf = (type: string) => flow.find((entry) => entry.type === type)!.id;
  const avrId = idOf("home-theatre-avr-controller");
  const sourceId = idOf("home-theatre-source-controller");
  const backlightingId = idOf("home-theatre-backlighting-controller");
  const activityId = idOf("home-theatre-activity-controller");

  async function settle() {
    for (let round = 0; round < 200; round += 1) {
      for (let flush = 0; flush < 5; flush += 1) await new Promise((done) => setImmediate(done));
      for (const [id, node] of nodes) for (const envelope of node.sent.splice(0)) route(id, envelope);
      if (!queue.length) return;
      while (queue.length) {
        const [id, msg] = queue.shift()!;
        const entry = byId.get(id)!;
        const node = nodes.get(id);
        if (node) {
          for (const envelope of await receive<unknown>(node, msg)) route(id, envelope);
        } else if (entry.type === "switch") {
          const rules = entry.rules as Array<{t: string; v: string}>;
          const value = property(msg, String(entry.property));
          const envelope = rules.map((rule) => {
            assert.equal(rule.t, "eq");
            return rule.v === value ? msg : null;
          });
          if (property(msg, "theatreCommand.kind") === "refresh") refreshes.push(String(value));
          route(id, envelope);
        } else if (entry.type === "change") {
          for (const rule of entry.rules as Array<{t: string; p: string; to: string}>) {
            assert.equal(rule.t, "move");
            msg[rule.to] = msg[rule.p];
            delete msg[rule.p];
          }
          route(id, msg);
        } else if (entry.type === "debug") {
          device(String(entry.name), msg);
        } else if (DISPLAY_DEVICE_TYPES.includes(entry.type)) {
          // The display's device nodes, each answering back into the display.
          const reply = displayDeviceAnswer(entry.type, msg, devices, undefined);
          if (reply) queue.push([idOf("home-theatre-display-controller"), reply]);
        } else if (entry.type === "home-device-denon-avr") {
          // The receiver, behind the example's denon avr node.
          device("avr commands", msg);
        } else {
          assert.fail(`unexpected node type ${entry.type}`);
        }
      }
    }
    assert.fail("the flow did not settle");
  }
  const activity = () => nodes.get(activityId)!.context().get("state") as
    {phase: string; currentActivity: string; degraded: Array<{target: string; reason: string}>};

  // The broker connects, and someone asks for the tv activity on the contract's request topic.
  broker.connect();
  await settle();
  broker.deliver("home/lounge/theatre/request", JSON.stringify({requestId: "example-request-1", activity: "tv"}));
  await settle();
  for (let second = 0; second < 180 && activity().phase !== "ready"; second += 1) {
    t.mock.timers.tick(1000);
    await settle();
  }
  assert.equal(activity().phase, "ready", JSON.stringify((nodes.get(activityId)!.context().get("state") as Record<string, unknown>).failure) +
    JSON.stringify((nodes.get(activityId)!.context().get("state") as Record<string, unknown>).targets));
  assert.equal(activity().currentActivity, "tv");

  // Five minutes of refreshes: every required target and the source keep
  // re-confirming, so none of them is reported stale or unanswered, and the
  // contract publishes no state topic again: nothing but times changed (#206).
  for (let second = 0; second < 15; second += 1) {
    t.mock.timers.tick(1000);
    await settle();
  }
  contractTopics.length = 0;
  for (let second = 0; second < 300; second += 1) {
    t.mock.timers.tick(1000);
    await settle();
    assert.equal(activity().phase, "ready", `at ${second} s: ${JSON.stringify(activity().degraded)}`);
  }
  for (const target of ["display", "avr", "source", "backlighting"]) assert.ok(refreshes.includes(target), target);
  assert.deepEqual(contractTopics.filter((topic) => topic.startsWith("home/lounge/theatre/")), []);
  assert.deepEqual(activity().degraded.filter((entry) => entry.target !== "lighting"), []);

  // The example's off activity confirms too: the receiver goes to standby.
  broker.deliver("home/lounge/theatre/request", JSON.stringify({requestId: "example-request-2", activity: "off"}));
  await settle();
  for (let second = 0; second < 180 && activity().currentActivity !== "off"; second += 1) {
    t.mock.timers.tick(1000);
    await settle();
  }
  const offState = nodes.get(activityId)!.context().get("state") as Record<string, unknown>;
  assert.equal(activity().phase, "ready", JSON.stringify(offState.targets));
  assert.equal(activity().currentActivity, "off");
  assert.equal(devices.avr.PW, "STANDBY");
});

test("the example theatre flow, started with nothing saved while the devices show tv, recovers the tv activity and commands nothing", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "setInterval", "Date"], now: Date.parse("2026-11-23T20:00:00Z")});
  const flow = JSON.parse(readFileSync(resolve(__dirname, "../../examples/Home theatre activity.json"), "utf8")) as
    Array<Record<string, unknown> & {id: string; type: string; name?: string; wires?: string[][]}>;
  const registers: Record<string, NodeInitializer> = {
    "home-theatre-state-contract": registerTheatreStateContract,
    "home-theatre-activity-controller": registerTheatreActivity,
    "home-theatre-display-controller": registerDisplay,
    "home-theatre-avr-controller": registerAvr,
    "home-theatre-source-controller": registerSource,
    "home-theatre-lighting-controller": registerActivityLighting,
    "home-theatre-backlighting-controller": registerBacklighting,
    "home-lighting-room-controller": registerRoom,
    "home-device-z2m-light": registerZ2mLight
  };

  // The devices behind the controllers. The display controller reaches its
  // devices itself, so they answer its HTTP calls.
  // The tv activity, as the devices show it after a restart.
  const devices = {tv: "on", screen: 0, projectorWatts: 0, avr: {PW: "ON", ZM: "ON", SI: "SAT/CBL", MV: "30"},
    source: {status: "active", changedAt: ""}, backlighting: "on"};
  // Anything the flow asks a device to change.
  const changes: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const href = String(url);
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    let answer: unknown = {};
    if (href.endsWith("/sony/system")) {
      if (body.method === "getPowerStatus") answer = {result: [{status: devices.tv === "on" ? "active" : "standby"}]};
      else {
        changes.push("tv set power");
        devices.tv = (body.params as Array<{status: boolean}>)[0]!.status ? "on" : "standby";
        answer = {result: []};
      }
    } else if (href.includes("Cover.GetStatus")) answer = {current_pos: devices.screen, state: "stopped"};
    else if (href.includes("Cover.GoToPosition")) {
      changes.push("screen move");
      devices.screen = Number(body.pos);
    }
    else if (href.includes("Switch.GetStatus")) answer = {apower: devices.projectorWatts};
    return new Response(JSON.stringify(answer), {status: 200, headers: {"content-type": "application/json"}});
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });

  // The example's broker: the contract reads its requests from it, and the light publishes to it.
  const broker = fakeBroker();
  builtNodes.set("example-mqtt-broker", broker);
  const nodes = new Map<string, RuntimeNode>();
  for (const entry of flow) {
    const register = registers[entry.type];
    if (!register) continue;
    // What the example leaves for the user to fill in.
    const config = entry.type === "home-theatre-state-contract" ? {...entry, area: "lounge"} : entry;
    // The type the flow names (a 6.x name until the examples move).
    const node = new (runtime(register, {}, {type: entry.type}).Constructor)(config);
    assert.deepEqual(node.errors, [], entry.type);
    nodes.set(entry.id, node);
    t.after(() => close(node));
  }
  const byId = new Map(flow.map((entry) => [entry.id, entry]));
  const property = (msg: Record<string, unknown>, path: string) =>
    path.split(".").reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], msg);
  const queue: Array<[string, Record<string, unknown>]> = [];
  const refreshes: string[] = [];
  // The topics the state contract publishes on its MQTT output.
  const contractTopics: string[] = [];

  function route(id: string, envelope: unknown) {
    const outputs = Array.isArray(envelope) ? envelope : [envelope];
    outputs.forEach((output, index) => {
      for (const msg of output === null || output === undefined ? [] : Array.isArray(output) ? output : [output]) {
        if (byId.get(id)!.type === "home-theatre-state-contract" && index === 1) contractTopics.push(String((msg as {topic?: unknown}).topic));
        for (const target of byId.get(id)!.wires?.[index] ?? []) queue.push([target, structuredClone(msg)]);
      }
    });
  }

  // The devices answer the commands that reach the example's debug nodes.
  function device(name: string, msg: Record<string, unknown>) {
    const now = new Date().toISOString();
    if (name === "avr commands") {
      // Through the denon avr node's own translation: its neutral command
      // as the receiver's text, and each line back as its neutral reading.
      const text = msg.avr_command && msg.payload === undefined
        ? denonCommand(msg.avr_command as NeutralAvrCommand, exampleReceiver)
        : Buffer.from(msg.payload as Uint8Array).toString("utf8");
      for (const query of text.split("\r").filter(Boolean)) {
        const code = query.slice(0, 2) as keyof typeof devices.avr;
        if (!query.endsWith("?")) changes.push(`avr ${query}`);
        if (!query.endsWith("?")) devices.avr[code] = query.slice(2);
        const reading = denonReading(code + devices.avr[code], exampleReceiver, new Date());
        if (reading) queue.push([avrId, {avr: reading}]);
      }
    } else if (name === "source commands") {
      const command = msg.sourceCommand as {operation: string; generation: number; sourceId: string};
      if (command.operation !== "observe") {
        changes.push(`source ${command.operation}`);
        devices.source = {status: command.operation === "activate" ? "active" : "inactive", changedAt: now};
      }
      // A quiet source: its reading keeps the time it last changed.
      queue.push([sourceId, {sourceCapability: {kind: "observed", generation: command.generation, sourceId: command.sourceId,
        status: devices.source.status, observedAt: devices.source.changedAt || now}}]);
    } else if (name === "backlighting commands") {
      const command = msg.backlightingCommand as {operation: string; generation: number; power: string};
      if (command.operation === "set_power") changes.push(`backlighting ${command.power}`);
      if (command.operation === "set_power") devices.backlighting = command.power;
      queue.push([backlightingId, {backlighting: {kind: "observed", generation: command.generation,
        power: devices.backlighting, observedAt: now}}]);
    }
  }
  const idOf = (type: string) => flow.find((entry) => entry.type === type)!.id;
  const avrId = idOf("home-theatre-avr-controller");
  const sourceId = idOf("home-theatre-source-controller");
  const backlightingId = idOf("home-theatre-backlighting-controller");
  const activityId = idOf("home-theatre-activity-controller");

  async function settle() {
    for (let round = 0; round < 200; round += 1) {
      for (let flush = 0; flush < 5; flush += 1) await new Promise((done) => setImmediate(done));
      for (const [id, node] of nodes) for (const envelope of node.sent.splice(0)) route(id, envelope);
      if (!queue.length) return;
      while (queue.length) {
        const [id, msg] = queue.shift()!;
        const entry = byId.get(id)!;
        const node = nodes.get(id);
        if (node) {
          for (const envelope of await receive<unknown>(node, msg)) route(id, envelope);
        } else if (entry.type === "switch") {
          const rules = entry.rules as Array<{t: string; v: string}>;
          const value = property(msg, String(entry.property));
          const envelope = rules.map((rule) => {
            assert.equal(rule.t, "eq");
            return rule.v === value ? msg : null;
          });
          if (property(msg, "theatreCommand.kind") === "refresh") refreshes.push(String(value));
          route(id, envelope);
        } else if (entry.type === "change") {
          for (const rule of entry.rules as Array<{t: string; p: string; to: string}>) {
            assert.equal(rule.t, "move");
            msg[rule.to] = msg[rule.p];
            delete msg[rule.p];
          }
          route(id, msg);
        } else if (entry.type === "debug") {
          device(String(entry.name), msg);
        } else if (DISPLAY_DEVICE_TYPES.includes(entry.type)) {
          // The display's device nodes, each answering back into the display.
          const reply = displayDeviceAnswer(entry.type, msg, devices, changes);
          if (reply) queue.push([idOf("home-theatre-display-controller"), reply]);
        } else if (entry.type === "home-device-denon-avr") {
          // The receiver, behind the example's denon avr node.
          device("avr commands", msg);
        } else {
          assert.fail(`unexpected node type ${entry.type}`);
        }
      }
    }
    assert.fail("the flow did not settle");
  }
  const activity = () => nodes.get(activityId)!.context().get("state") as {phase: string; currentActivity: string; metrics: {recoveriesAdopted: number}};

  // Node-RED starts with nothing saved: the activity controller's startup probes every target.
  queue.push([activityId, {theatre: {kind: "startup"}}]);
  await settle();
  for (let second = 0; second < 60 && activity().phase !== "ready"; second += 1) {
    t.mock.timers.tick(1000);
    await settle();
  }
  assert.deepEqual([activity().phase, activity().currentActivity, activity().metrics.recoveriesAdopted], ["ready", "tv", 1]);
  assert.deepEqual(changes, [], "nothing commanded");
});

test("a WLED node with a Host reads WLED over HTTP for an observe before any report; a failed read is told once (#268)", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-wled-http", broker);
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
  });
  const asked: string[] = [];
  let failing = false;
  globalThis.fetch = (async (url: string | URL | Request) => {
    asked.push(String(url));
    if (failing) throw Object.assign(new Error("connect refused"), {code: "ECONNREFUSED"});
    return new Response(JSON.stringify({on: true, bri: 96}), {status: 200});
  }) as typeof fetch;
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
  };
  const wled = new (runtime(registerWled).Constructor)({id: "wled-http", deviceTopic: "home/test/light/strip", broker: "broker-wled-http", host: "192.0.2.10", target: "backlight"});
  t.after(() => close(wled));
  assert.deepEqual(wled.errors, []);
  broker.connect();
  await receive(wled, {light: {kind: "observe", target: "backlight", refresh: true}});
  await settle();
  assert.deepEqual(asked, ["http://192.0.2.10/json/state"]);
  const readings = (wled.sent as unknown[][]).flatMap((envelope) => envelope[0] as Array<{light?: {kind: string; on?: boolean}}>);
  assert.deepEqual(readings.map(({light}) => [light?.kind, light?.on]), [["observed", true]]);

  // A second node whose WLED can't be reached: the observe goes unanswered, said on its status and once in the log.
  failing = true;
  const unreachable = new (runtime(registerWled).Constructor)({id: "wled-http-down", deviceTopic: "home/test/light/other", broker: "broker-wled-http", host: "192.0.2.11", target: "other"});
  t.after(() => close(unreachable));
  for (let i = 0; i < 2; i += 1) {
    await receive(unreachable, {light: {kind: "observe", target: "other", refresh: true}});
    await settle();
  }
  assert.deepEqual(unreachable.sent, []);
  assert.equal(unreachable.warnings.filter((warning) => /couldn't read WLED's state from 192\.0\.2\.11 \(econnrefused\)/.test(String(warning))).length, 1);
  assert.match((unreachable.statuses.at(-1) as {text: string}).text, /HTTP read failed: econnrefused$/);
});

test("a WLED node with an On preset: turning on applies the preset over its broker, and its status says which", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-wled-preset", broker);
  const tree = new (runtime(registerWled).Constructor)({id: "wled-tree", deviceTopic: "home/test/light/tree", broker: "broker-wled-preset", target: "tree", onPreset: "3"});
  t.after(() => close(tree));
  assert.deepEqual(tree.errors, []);
  broker.connect();
  await receive(tree, {light: {kind: "command", target: "tree", state: "ON", id: "scene:1"}});
  assert.deepEqual(broker.published.at(-1), {topic: "home/test/light/tree/api", payload: "{\"on\":true,\"ps\":3}", retain: false});
  // WLED applies it and reports its brightness, as it does for any change.
  broker.deliver("home/test/light/tree/g", "180");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(tree.statuses.at(-1), {fill: "green", shape: "dot", text: "on · preset 3"});
  await receive(tree, {light: {kind: "command", target: "tree", state: "OFF", id: "scene:2"}});
  assert.deepEqual(broker.published.at(-1)?.payload, "OFF");
  broker.deliver("home/test/light/tree/g", "0");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(tree.statuses.at(-1), {fill: "grey", shape: "dot", text: "off"});
  // A preset that isn't one: an invalid configuration, naming the range.
  const bad = new (runtime(registerWled).Constructor)({id: "wled-bad-preset", deviceTopic: "home/test/light/x", broker: "broker-wled-preset", target: "x", onPreset: "300"});
  assert.match(String(bad.errors.at(-1)), /On preset must be a WLED preset id, 1 to 250, or empty/);
});

test("a backlighting controller drives a WLED light through the light contract: on, confirmed, a stale reading refused, offline said", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-backlight", broker);
  const wled = new (runtime(registerWled).Constructor)({id: "wled-light", deviceTopic: "home/test/light/strip", broker: "broker-backlight", target: "backlight"});
  const backlight = new (runtime(registerBacklighting).Constructor)({id: "backlight-light", area: "", drives: "light", target: "backlight"});
  for (const node of [wled, backlight]) t.after(() => close(node));
  assert.deepEqual([wled.errors, backlight.errors], [[], []]);
  assert.deepEqual(backlight.warnings, [], "a light: nothing to say");
  broker.connect();
  const run = async (node: RuntimeNode, msg: Record<string, unknown>) => {
    for (const envelope of await receive<unknown>(node, msg)) {
      const outputs = (Array.isArray(envelope) ? envelope : [envelope]) as unknown[];
      const port = outputs[0];
      for (const out of port === null || port === undefined ? [] : Array.isArray(port) ? port : [port]) {
        await run(node === backlight ? wled : backlight, out as Record<string, unknown>);
      }
    }
  };
  const fromWled = async () => {
    for (const envelope of wled.sent.splice(0) as unknown[][]) {
      for (const msg of envelope[0] as Array<Record<string, unknown>>) await run(backlight, msg);
    }
  };
  await run(backlight, {backlighting: {kind: "intent", requestId: "on-1", generation: 1, power: "on"}});
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]), [["home/test/light/strip", "ON"]]);
  wled.sent.length = 0;
  broker.deliver("home/test/light/strip/g", "128");
  await fromWled();
  const state = () => backlight.context().get("state") as {phase: string; generation: number; failure: {reason: string} | null};
  assert.equal(state().phase, "ready");
  // Off: sent. A late reading naming generation 1's command is stale, and
  // doesn't settle generation 2.
  wled.sent.length = 0;
  await run(backlight, {backlighting: {kind: "intent", requestId: "off-2", generation: 2, power: "off"}});
  assert.deepEqual(broker.published.at(-1)?.payload, "OFF");
  await run(backlight, {light: {kind: "observed", target: "backlight", on: true, fields: [], showsLast: true, observedAt: new Date().toISOString(), id: "backlighting:1:1"}});
  assert.notEqual(state().phase, "ready");
  wled.sent.length = 0;
  broker.deliver("home/test/light/strip/g", "0");
  await fromWled();
  assert.deepEqual([state().phase, state().generation], ["ready", 2]);
  // On, with WLED offline: refused, and said why.
  broker.deliver("home/test/light/strip/status", "offline");
  await fromWled();
  await run(backlight, {backlighting: {kind: "intent", requestId: "on-3", generation: 3, power: "on"}});
  assert.equal(state().failure?.reason, "unavailable");
  // A backlighting command sent to WLED (the device contract removed in 7.0): not acted on, said once.
  const published = broker.published.length;
  for (let i = 0; i < 2; i += 1) await receive(wled, {backlightingCommand: {operation: "set_power", generation: 4, power: "on"}});
  assert.equal(broker.published.length, published);
  assert.equal(wled.warnings.filter((warning) => /^a backlighting command \(msg\.backlightingCommand\) was removed in 7\.0/.test(String(warning))).length, 1);
  // A WLED node with no Target (saved for those messages), or no broker: an invalid configuration.
  const untargeted = new (runtime(registerWled).Constructor)({id: "wled-untargeted", deviceTopic: "home/test/light/other", broker: "broker-backlight"});
  assert.match(String(untargeted.errors[0]), /its Target is required since 7\.0/);
  const lonely = new (runtime(registerWled).Constructor)({id: "wled-lonely", deviceTopic: "home/test/light/other", target: "other"});
  assert.match(String(lonely.errors[0]), /choose its MQTT broker/);
  // A room that runs the same light is told once.
  const room = new (runtime(registerRoom).Constructor)({id: "room-backlit", area: "test", targets: "[{\"id\":\"backlight\"}]", homeAssistant: "off"});
  t.after(() => close(room));
  for (let i = 0; i < 2; i += 1) {
    await receive(room, {light: {kind: "command_result", target: "backlight", id: "backlighting:2:1", ok: true}});
  }
  assert.equal(room.warnings.filter((warning) => /backlight is also driven by a backlighting controller/.test(String(warning))).length, 1);
  assert.match((room.statuses.at(-1) as {text: string}).text, / · backlight in this room$/);
});

test("a display controller's every request gets its projector reading from a zigbee2mqtt power node, even with a steady draw", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-projector", broker);
  const meter = new (runtime(registerZ2mPower).Constructor)({id: "projector-power", baseTopic: "z2m", friendlyName: "projector", broker: "broker-projector"});
  const display = new (runtime(registerDisplay).Constructor)(displayConfig);
  for (const node of [meter, display]) t.after(() => close(node));
  broker.connect();
  // Wired as the flow is: the display's queries (output 3) into the meter;
  // the plug answers each /get with the same steady 2 W; the meter's
  // readings back into the display.
  let queried = 0;
  let answered = 0;
  const serve = async () => {
    const queries = (display.sent as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? [])
      .filter((msg) => (msg as {display_command?: DisplayCommand}).display_command?.operation === "query_power" &&
        (msg as {display_command?: DisplayCommand}).display_command?.device === "projector").slice(queried);
    queried += queries.length;
    for (const query of queries) {
      await receive(meter, query as Record<string, unknown>);
      broker.deliver("z2m/projector", "{\"power\":2,\"state\":\"ON\"}");
    }
    const readings = (meter.sent as Array<Array<Array<Record<string, unknown>>>>).flatMap(([out]) => out ?? []).slice(answered);
    answered += readings.length;
    for (const reading of readings) await receive(display, reading);
    return queries.length;
  };
  const projectorSeen = () => (savedState(display) as {seen: {projector: boolean}}).seen.projector;
  await receive(display, {display: {kind: "startup"}});
  await wait(50);
  assert.equal(await serve(), 1);
  assert.equal(projectorSeen(), true);
  // A new request rediscovers every device: the steady 2 W answers again.
  await receive(display, {display: {kind: "intent", requestId: "watch", generation: 1, mode: "tv"}});
  await wait(50);
  assert.equal(await serve(), 1, "asked again");
  assert.equal(projectorSeen(), true, "and answered, though unchanged");
  assert.equal(answered, 2);
});

test("the theatre contract requires an area: its topics and Home Assistant IDs are built from it", () => {
  for (const [name, register] of [["theatre state contract", registerTheatreStateContract]] as const) {
    for (const area of [undefined, "", "  "]) {
      const node = new (runtime(register).Constructor)(area === undefined ? {} : {area});
      assert.deepEqual(node.statuses.at(-1), {fill: "red", shape: "ring", text: "invalid configuration"}, `${name} ${JSON.stringify(area)}`);
      assert.deepEqual(node.errors.map(String), ["invalid configuration: area is required"], name);
    }
  }
});

test("the display's projector fallback reads \"true\" as on", async (t) => {
  const node = new (runtime(registerDisplay).Constructor)({...displayConfig, projectorPowerFallback: "true"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  assert.equal(normaliseDisplayConfig({projectorPowerFallback: "true"}).projectorPowerFallback, true);
  assert.equal(normaliseDisplayConfig({projectorPowerFallback: "false"}).projectorPowerFallback, false);
  assert.throws(() => normaliseDisplayConfig({projectorPowerFallback: "maybe"}), /projector power fallback must be on or off/);
});

test("receiver publishing: off unless switched on; then power, source and volume as they change", async (t) => {
  const avrRuntime = runtime(registerAvr);
  const sources = JSON.stringify({shield: "SAT/CBL", playstation: "GAME"});
  const quiet = new avrRuntime.Constructor({id: "a0", area: "den", receiverCommands: "neutral", sources});
  t.after(() => close(quiet));
  avrRuntime.events.emit("flows:started");
  assert.deepEqual(quiet.sent, []);
  const quietReading = await receive<SendEnvelope>(quiet, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
  assert.ok(quietReading.every((envelope) => !envelope[2]), "nothing on output 3");

  const {config, broker} = withBroker({id: "a1", area: "den", receiverCommands: "neutral", sources, publishState: true, discovery: true});
  const node = new avrRuntime.Constructor(config);
  t.after(() => close(node));
  broker.connect();
  const started = mqttOut(broker);
  assert.deepEqual(started.map(({topic}) => topic), [
    "homeassistant/binary_sensor/nrha_a1_receiver_power/config",
    "homeassistant/sensor/nrha_a1_receiver_source/config",
    "homeassistant/number/nrha_a1_receiver_volume/config",
    "home/den/receiver/availability"
  ], "nothing known yet, so no state");
  let from = broker.published.length;
  const first = await receive<SendEnvelope>(node, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
  assert.ok(first.every((envelope) => !envelope[2]), "its publication output quiet");
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]), [
    ["home/den/receiver/power/state", "ON"],
    ["home/den/receiver/source/state", "shield"],
    ["home/den/receiver/volume/state", "-49"]
  ], "in dB");
  from = broker.published.length;
  await receive<SendEnvelope>(node, receiverReads("MV315\r"));
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]),
    [["home/den/receiver/volume/state", "-48.5"]], "only what changed");
  from = broker.published.length;
  await receive<SendEnvelope>(node, receiverReads("MV315\r"));
  assert.deepEqual(mqttOut(broker, from), []);
  const entry = started[0]?.payload as Record<string, unknown>;
  assert.deepEqual([entry.name, entry.device_class, (entry.device as {name: string}).name], ["Power", "power", "den Receiver"]);
});

test("receiver volume number: a set from Home Assistant takes the receiver's own bounded, confirmed volume path", async (t) => {
  const avrRuntime = runtime(registerAvr);
  const sources = JSON.stringify({shield: "SAT/CBL"});
  const {config, broker} = withBroker({id: "a2", area: "den", receiverCommands: "neutral", sources, minVolumeDb: -70, maxVolumeDb: -30, publishState: true, discovery: true});
  const node = new avrRuntime.Constructor(config);
  t.after(() => close(node));
  broker.connect();
  const number = mqttOut(broker).find(({topic}) => topic === "homeassistant/number/nrha_a2_receiver_volume/config");
  const entry = number?.payload as Record<string, unknown>;
  assert.deepEqual([entry.command_topic, entry.state_topic, entry.min, entry.max, entry.step, entry.unit_of_measurement],
    ["home/den/receiver/volume/set", "home/den/receiver/volume/state", -70, -30, 0.5, "dB"]);

  await receive(node, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
  const settled = () => new Promise((resolve) => setTimeout(resolve, 350));
  let sentBefore = node.sent.length;
  // From Home Assistant, through its Broker.
  broker.deliver("home/den/receiver/volume/set", "-45.0");
  assert.equal(node.sent.length, sentBefore, "held while newer sets may come");
  await settled();
  const commands = (node.sent.slice(sentBefore) as SendEnvelope[]).flatMap((envelope) => envelope[0] ?? []).map(receiverText);
  assert.deepEqual(commands, ["MV35\r"], "sent to the receiver as any volume request is");
  const from = broker.published.length;
  const confirmed = await receive<SendEnvelope>(node, receiverReads("MV35\r"));
  const results = confirmed.flatMap((envelope) => envelope[1] ?? []).map((message) => (message as {avr?: {kind: string}}).avr?.kind);
  assert.ok(results.includes("volume_ready"), JSON.stringify(results));
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]),
    [["home/den/receiver/volume/state", "-45"]], "Home Assistant sees the confirmed volume");

  for (const [payload, retain, reason] of [["loud", false, "not-a-number"], ["-60", true, "retained-message"]] as const) {
    sentBefore = node.sent.length;
    broker.deliver("home/den/receiver/volume/set", payload, retain);
    await settled();
    assert.equal(node.sent.length, sentBefore, reason);
    assert.equal(traces(node).at(-1)?.reason, reason);
  }

  // With the receiver off, the request is rejected the usual way.
  await receive(node, receiverReads("PWSTANDBY\r"));
  sentBefore = node.sent.length;
  broker.deliver("home/den/receiver/volume/set", "-60");
  await settled();
  const rejected = (node.sent.slice(sentBefore) as SendEnvelope[]).flatMap((envelope) => envelope[1] ?? []).map((message) => (message as {avr?: {kind: string; reason?: string}}).avr);
  assert.ok(rejected.some((avr) => avr?.kind === "volume_rejected" && avr.reason === "receiver-not-ready"), JSON.stringify(rejected));
});

test("a neutral AVR controller and a denon avr node, over a receiver's telnet port in memory (L1)", async (t) => {
  // The receiver: it answers a query with its state, and each command with its new state.
  const sockets: Array<EventEmitter & {written: string[]}> = [];
  const create = socketFactories.create;
  socketFactories.create = () => {
    const socket = Object.assign(new EventEmitter(), {written: [] as string[],
      write(text: string) { this.written.push(text); },
      end() {}, destroy() {}});
    sockets.push(socket);
    return socket as unknown as LineSocket;
  };
  t.after(() => { socketFactories.create = create; });
  const avrRuntime = runtime(registerAvr);
  const avr = new avrRuntime.Constructor({id: "avr-neutral", area: "den", receiverCommands: "neutral", sources: "[\"shield\",\"playstation\"]",
    minVolumeDb: -70, maxVolumeDb: -30});
  const denon = new (runtime(registerDenonAvr).Constructor)({id: "denon", host: "avr.invalid", sources: "{\"shield\":\"SAT/CBL\",\"playstation\":\"GAME\"}"});
  for (const node of [avr, denon]) t.after(() => close(node));
  assert.deepEqual([avr.errors, denon.errors], [[], []]);
  assert.ok(!avr.warnings.some((warning) => /Denon text/.test(String(warning))), "neutral: not deprecated");
  sockets[0]!.emit("connect");
  assert.equal((denon.statuses.at(-1) as {text: string}).text, "connected");
  // The receiver's state, as its lines, into the controller through the denon node.
  const forward = async (from: number) => {
    for (const envelope of (denon.sent as Array<Array<Record<string, unknown>>>).slice(from)) await receive(avr, envelope[0]!);
  };
  sockets[0]!.emit("data", "PWSTANDBY\rZMOFF\rSISAT/CBL\rMV30\r");
  await forward(0);
  // A request: the controller's neutral commands become the receiver's text.
  let sent = denon.sent.length;
  const intent = await receive<SendEnvelope>(avr, {avr: {kind: "intent", requestId: "r-1", generation: 1, power: "on", source: "playstation"}});
  const commands = intent.flatMap((envelope) => envelope[0] ?? []);
  assert.deepEqual(commands.map((message) => [message.payload, (message as {avr_command: {operation: string}}).avr_command.operation]), [[undefined, "power"]]);
  for (const command of commands) await receive(denon, command as Record<string, unknown>);
  assert.deepEqual(sockets[0]!.written, ["PWON\r"]);
  sockets[0]!.emit("data", "PWON\rZMON\r");
  await forward(sent);
  sent = denon.sent.length;
  const state = avr.context().get("state") as {observed: {power: string; mainZone: string}};
  assert.deepEqual([state.observed.power, state.observed.mainZone], ["on", "on"]);
  // A source with no code in the denon node is an error naming it, not a silent drop.
  await assert.rejects(receive(denon, {avr_command: {operation: "source", source: "radio"}}), /no Denon source code for "radio"/);
});

test("7.0: an AVR controller saved with Denon text sends the receiver nothing until switched, says so, and runs the rest of its job (D1)", async (t) => {
  const removed = (warning: unknown) => /^Receiver commands as Denon text were removed in 7\.0, so this node sends the receiver nothing: add a denon avr node/.test(String(warning));
  // Saved before the setting existed (which meant Denon text), and saved with it.
  for (const setting of [{}, {receiverCommands: "denon"}]) {
    const {config, broker} = withBroker({id: "avr-saved", area: "den", sources: "{\"shield\":\"SAT/CBL\"}", minVolumeDb: -70, maxVolumeDb: -30,
      homeAssistant: "state", ...setting});
    const saved = new (runtime(registerAvr).Constructor)(config);
    t.after(() => close(saved));
    assert.deepEqual(saved.errors, [], "still valid");
    assert.equal(saved.warnings.filter(removed).length, 1);
    broker.connect();
    // A request: no command goes to the TCP node still on output 1.
    const sent = await receive<SendEnvelope>(saved, {avr: {kind: "intent", requestId: "r-1", generation: 1, power: "on", source: "shield"}});
    assert.deepEqual(sent.flatMap((envelope) => envelope[0] ?? []), [], "nothing for the receiver");
    assert.match((saved.statuses.at(-1) as {text: string}).text, / · receiver: add a denon avr node, then set Receiver commands to neutral$/);
    // A neutral reading still drives its state and Home Assistant.
    const from = broker.published.length;
    await receive(saved, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
    assert.ok(mqttOut(broker, from).some(({topic, payload}) => topic === "home/den/receiver/power/state" && payload === "ON"));
    // A Denon line from its TCP node: not read, and said once.
    for (let i = 0; i < 2; i += 1) await receive(saved, {avr: {kind: "observed", line: "PWSTANDBY"}, payload: "PWSTANDBY"});
    assert.equal((saved.context().get("state") as {observed: {power: string}}).observed.power, "on", "the line wasn't read");
    assert.equal(saved.warnings.filter((warning) => /^Denon text readings were removed in 7\.0 and aren't read/.test(String(warning))).length, 1);
    await close(saved);
  }
});

test("receiver node: 0-98 bounds and requests (removed in 6.0) are refused visibly, never read", async (t) => {
  const avrRuntime = runtime(registerAvr);
  // Bounds only in the receiver's own 0-98, as a flow saved before 5.0 has them: invalid, not the default bounds.
  const old = new avrRuntime.Constructor({id: "a4", area: "den", sources: JSON.stringify({shield: "SAT/CBL"}), minVolume: 10, maxVolume: 50});
  assert.equal((old.statuses.at(-1) as {text?: string}).text, "invalid configuration");
  assert.match(String(old.errors[0]), /0-98 were removed in 6\.0: set Minimum volume \(dB\)/);
  // A request with value: rejected, with one warning however often.
  const node = new avrRuntime.Constructor({id: "a6", area: "den", sources: JSON.stringify({shield: "SAT/CBL"})});
  t.after(() => close(node));
  await receive(node, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
  const send = async (requestId: string) => (await receive<SendEnvelope>(node, {avr: {kind: "volume", requestId, mode: "absolute", value: 40}}));
  const first = await send("old-1");
  assert.deepEqual(first.flatMap((envelope) => envelope[0] ?? []), [], "nothing sent to the receiver");
  assert.ok(first.flatMap((envelope) => envelope[1] ?? []).some((message) => (message as {avr?: {kind?: string; reason?: string}}).avr?.reason === "removed-volume-value"));
  await send("old-2");
  // (Saved before Receiver commands, it also warns that Denon text is deprecated.)
  const removed = node.warnings.filter((warning) => /removed in 6\.0/.test(String(warning)));
  assert.equal(removed.length, 1, "once per deploy");
  assert.match(String(removed[0]), /removed in 6\.0.*valueDb/);
});

test("receiver node: a volume saved before 5.0 by a context store is published in dB as it starts", async (t) => {
  const avrRuntime = runtime(registerAvr, {}, STORE);
  const {config, broker} = withBroker({id: "a5", area: "den", receiverCommands: "neutral", sources: JSON.stringify({shield: "SAT/CBL"}), publishState: true});
  const before = new avrRuntime.Constructor(config);
  // As 4.x saved it: the receiver's own 31, no units marker.
  before.context().set("state", {observed: {power: "on", mainZone: "on", source: "shield", sourceCode: "SAT/CBL", volume: 31, at: null}});
  await close(before);
  const node = new avrRuntime.Constructor(config);
  t.after(() => close(node));
  broker.connect();
  assert.deepEqual(mqttOut(broker).filter(({topic}) => topic.endsWith("volume/state")).map(({payload}) => payload), ["-49"]);
});

test("receiver volume number: a burst of sets becomes one request for the last value", async (t) => {
  const avrRuntime = runtime(registerAvr);
  const {config, broker} = withBroker({id: "a3", area: "den", receiverCommands: "neutral", sources: JSON.stringify({shield: "SAT/CBL"}), publishState: true, discovery: true});
  const node = new avrRuntime.Constructor(config);
  t.after(() => close(node));
  broker.connect();
  await receive(node, receiverReads("PWON\rZMON\rSISAT/CBL\rMV31\r"));
  const before = node.sent.length;
  for (let step = 0; step < 10; step += 1) {
    broker.deliver("home/den/receiver/volume/set", String(-48 + step));
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await new Promise((resolve) => setTimeout(resolve, 350));
  const sent = node.sent.slice(before) as SendEnvelope[];
  assert.deepEqual(sent.flatMap((envelope) => envelope[0] ?? []).map(receiverText), ["MV41\r"], "one command, for the last value");
  // No superseded step was ever sent, so the receiver's reading of the last
  // value confirms it.
  const confirmed = await receive<SendEnvelope>(node, receiverReads("MV41\r"));
  const results = confirmed.flatMap((envelope) => envelope[1] ?? []).map((message) => (message as {avr?: {kind: string}}).avr?.kind);
  assert.ok(results.includes("volume_ready"), JSON.stringify(results));
  assert.ok(!results.includes("volume_manual_override"));
});

test("activity lighting warns once per deploy when a profile gives values to a light that reports none", async (t) => {
  const node = new (runtime(registerActivityLighting).Constructor)({area: "lounge", owner: "activity",
    profiles: JSON.stringify({off: {targets: [], values: {}}, tv: {targets: ["wall", "lamp"], values: {brightnessPct: 25}}}), confirmationTimeoutMs: 15000, maxAttempts: 2});
  t.after(() => close(node));
  assert.deepEqual([node.errors, node.warnings], [[], []]);
  for (const at of [1, 2]) {
    await receive(node, {activityLighting: {kind: "intent", requestId: `tv-${at}`, generation: at, profile: "tv"}});
    // The wall reports the profile's level; the lamp only that it is on.
    await receive(node, {activityLighting: {kind: "observed", generation: at, target: "wall", on: true, fields: ["brightness"], showsLast: true, observedAt: new Date().toISOString()}});
    await receive(node, {activityLighting: {kind: "observed", generation: at, target: "lamp", on: true, fields: [], showsLast: false, observedAt: new Date().toISOString()}});
  }
  assert.equal(node.warnings.length, 1, "once per deploy");
  assert.match(String(node.warnings[0]), /^lamp reports no brightness or colour, so the activity confirms it by its being on/);
});

test("the theatre activity controller passes over its targets' own events, and says so of anything else (#331)", async (t) => {
  const node = new (runtime(registerTheatreActivity).Constructor)({id: "theatre-331", area: "lounge", activityProfiles: JSON.stringify({
    off: {display: {mode: "off"}, avr: {power: "standby"}, source: {action: "deactivate", readiness: "optional"}, lighting: {profile: "off"}, backlighting: {power: "off"}}
  })});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  for (const event of [{avr: {kind: "state"}}, {display: {kind: "state"}}, {cover: {kind: "state"}}]) await receive(node, event);
  assert.deepEqual(node.warnings, [], "a target's own events: not for it, not refused");
  for (let i = 0; i < 2; i += 1) await receive(node, {payload: "movie"});
  assert.equal(node.warnings.filter((text) => /takes msg\.theatre/.test(String(text))).length, 1);
  assert.match((node.statuses.at(-1) as {text: string}).text, /input not understood/i);
});

test("activity lighting takes a light's reading as the room passes it on", async (t) => {
  const node = new (runtime(registerActivityLighting).Constructor)({area: "lounge", owner: "activity",
    profiles: JSON.stringify({off: {targets: [], values: {}}, tv: {targets: ["wall"], values: {brightnessPct: 25}}}), confirmationTimeoutMs: 15000, maxAttempts: 2});
  t.after(() => close(node));
  // Before any request: nothing to confirm, so it's dropped.
  assert.deepEqual(await receive(node, {light: {kind: "observed", target: "wall", on: true, fields: ["brightness"], showsLast: true, observedAt: new Date().toISOString(), control: "overridden", manual: false}}), []);
  await receive(node, {activityLighting: {kind: "intent", requestId: "tv-1", generation: 1, profile: "tv"}});
  const ready = await receive<Array<unknown>>(node, {light: {kind: "observed", target: "wall", on: true, fields: ["brightness"], showsLast: true,
    observedAt: new Date(Date.now() + 1000).toISOString(), control: "overridden", manual: false}});
  assert.equal((node.context().get("state") as {phase: string}).phase, "ready");
  assert.ok(ready.length > 0);
});
