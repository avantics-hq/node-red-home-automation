"use strict";

import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";
import type {Node, NodeDef, NodeInitializer} from "node-red";
import {onInput, runReducer} from "../nodes/adapter";
import {inputNotice} from "../nodes/input-notice";
import {deadlineTimer, type DeadlineTimer} from "../nodes/deadline-timer";
import registerActivityLighting from "../nodes/activity-lighting-controller";
import registerBacklighting from "../nodes/backlighting-controller";
import registerTheatreActivity from "../nodes/theatre-activity-controller";
import registerTheatreStateContract from "../nodes/theatre-state-contract";
import registerAvr from "../nodes/avr-controller";
import registerCover from "../nodes/cover-controller";
import registerCoverGroup from "../nodes/cover-group";
import registerDisplay from "../nodes/display-mode-controller";
import registerMotion from "../nodes/motion-policy";
import registerSwitch from "../nodes/switch-policy";
import registerOccupancy from "../nodes/occupancy-fusion";
import registerRoom from "../nodes/room-controller";
import registerCircadian from "../nodes/circadian-policy";
import registerHouse from "../nodes/house-schedule";
import registerHomeLocation, {type HomeLocation} from "../nodes/home-location";
import registerCoverComfort from "../nodes/cover-comfort-policy";
import registerZ2mLight from "../nodes/z2m-light";
import registerHouseMqtt from "../nodes/house-schedule-mqtt";
import registerShellyCover from "../nodes/shelly-cover";
import registerShellySwitch from "../nodes/shelly-switch";
import registerZ2mCover from "../nodes/z2m-cover";
import registerWled from "../nodes/wled";
import registerZ2mButton from "../nodes/z2m-button";
import registerZ2mSensor from "../nodes/z2m-sensor";
import registerZ2mPower from "../nodes/z2m-power";
import registerZ2mNetworkHealth from "../nodes/z2m-network-health";
import registerDeviceHealthPolicy from "../nodes/device-health-policy";
import registerAlertHub from "../nodes/alert-hub";
import registerOpenTooLong from "../nodes/open-too-long";
import registerApplianceFinished from "../nodes/appliance-finished";
import registerLeak from "../nodes/leak";
import registerNtfy from "../nodes/ntfy";
import registerApolloRPro1 from "../nodes/apollo-r-pro-1";
import registerEverythingPresenceOne from "../nodes/everything-presence-one";
import registerScene from "../nodes/scene";
import {refusal} from "../lib/bounded-trace";
import registerTimeWindow from "../nodes/time-window";
import registerDenonAvr from "../nodes/denon-avr";
import {denonCommand, denonReading, normaliseDenonAvrConfig, type NeutralAvrCommand} from "../lib/denon-avr";
// The example's receiver, as its denon avr node has it.
const exampleReceiver = normaliseDenonAvrConfig({host: "avr.example", sources: JSON.stringify({shield: "SAT/CBL", playstation: "GAME"})});
import {socketFactories, type LineSocket} from "../lib/denon-connection";
import registerSonyBravia from "../nodes/sony-bravia";
import registerBroadlinkIr from "../nodes/broadlink-ir";
import {broadlinkTransports} from "../lib/broadlink-udp";
import {fakeBroadlink, irCodeOf} from "./helpers/fake-broadlink";
import registerShellyPower from "../nodes/shelly-power";
import {fakeBroker} from "./helpers/fake-broker";
import {onFlowsStarted} from "../nodes/flows-started";
import type {SharedSchedule} from "../lib/house-schedule";
import registerSource from "../nodes/source-capability-controller";
import type {TraceRecord} from "../lib/bounded-trace";
import {transitionActivityLighting} from "../lib/activity-lighting-controller";
import {transitionAvr} from "../lib/avr-controller";
import {transitionBacklighting} from "../lib/backlighting-controller";
import {normaliseConfig as normaliseDisplayConfig, transitionDisplay, type DisplayCommand} from "../lib/display-mode-controller";
import {transitionSource} from "../lib/source-capability-controller";

interface RuntimeContext {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  global: {
    get(key: string): unknown;
    set(key: string, value: unknown): void;
  };
}

interface RuntimeNode {
  on: EventEmitter["on"];
  emit: EventEmitter["emit"];
  sent: unknown[];
  errors: unknown[];
  statuses: unknown[];
  send(message: unknown): void;
  error(error: unknown, msg?: unknown): void;
  warnings: unknown[];
  warn(warning: unknown): void;
  status(status: unknown): void;
  context(): RuntimeContext;
  // What Node-RED does to the node's context once it has closed.
  closeContext?(): void;
}

interface WireMessage {
  source?: string;
  payload?: unknown;
  topic?: string;
  retain?: boolean;
  lighting?: Record<string, unknown>;
  avr_command?: Record<string, unknown>;
  activityLighting?: Record<string, unknown>;
  activityLightingCommand?: Record<string, unknown>;
  backlighting?: Record<string, unknown>;
  backlightingCommand?: Record<string, unknown>;
  sourceCommand?: Record<string, unknown>;
  theatreCommand?: Record<string, unknown>;
  theatreStateContract?: Record<string, unknown>;
  theatre?: Record<string, unknown>;
}

type SendEnvelope = Array<WireMessage[] | null>;
type RuntimeConstructor = new (config: Record<string, unknown>) => RuntimeNode;

// For tests of what a node keeps across a redeploy or restart: those need a
// configured context store, the setup the README recommends.
const STORE = {contextStore: true};

// Every node the tests have built, from any runtime, by ID.
const builtNodes = new Map<string, unknown>();

function runtime(
  register: NodeInitializer,
  credentials: Record<string, string> = {},
  // `flows`: other nodes deployed in the same flows (as their saved configs,
  // with their type), which eachNode lists too.
  // `settings`: Node-RED's settings.js, as RED.settings.
  // `type`: which of the module's types to build (a renamed node's module
  // registers its new type first, then its name before 7.0): the first by
  // default.
  {contextStore = false, flows = [], settings, type}: {contextStore?: boolean; flows?: Array<{id: string; type: string} & Record<string, unknown>>; settings?: unknown; type?: string} = {}
): {Constructor: RuntimeConstructor; events: EventEmitter; flowNodeIds: Set<string>} {
  let Constructor: RuntimeConstructor | undefined;
  const globalValues = new Map<string, unknown>([["MOTION_ENABLED_STATE", true]]);
  // Every node's context, by node ID. As in Node-RED 5.0.10, a node's context
  // is deleted when it closes (a redeploy of it, or a restart) unless a
  // context store is configured (runtime/lib/nodes/Node.js:359-370,
  // context/index.js:557-583); contextStore: true simulates one.
  const values = new Map<string, unknown>();
  // Node-RED's runtime events, such as "flows:started" after a deploy.
  const events = new EventEmitter();
  const flowNodeIds = new Set<string>();
  // Each node's saved config with its type, as Node-RED's eachNode gives it.
  const flowConfigs = new Map<string, Record<string, unknown>>();
  let typeName = "";
  const RED = {
    settings,
    events,
    nodes: {
      createNode(node: RuntimeNode, config?: {id?: string}) {
        (node as RuntimeNode & {credentials: Record<string, string>}).credentials = credentials;
        // As Node-RED does, the node takes its ID from its saved config.
        (node as RuntimeNode & {id?: string}).id = config?.id;
        flowNodeIds.add(config?.id ?? "");
        flowConfigs.set(config?.id ?? "", {type: typeName, ...config});
        if (config?.id) builtNodes.set(config.id, node);
        const emitter = new EventEmitter();
        node.on = emitter.on.bind(emitter);
        node.emit = emitter.emit.bind(emitter);
        (node as RuntimeNode & {listenerCount?: (event: string) => number}).listenerCount = emitter.listenerCount.bind(emitter);
        (node as RuntimeNode & {listeners?: (event: string) => unknown[]}).listeners = emitter.listeners.bind(emitter);
        node.sent = [];
        node.errors = [];
        node.statuses = [];
        node.send = (message: unknown) => {
          node.sent.push(message);
        };
        node.error = (error: unknown) => {
          node.errors.push(error);
        };
        node.warnings = [];
        node.warn = (warning: unknown) => {
          node.warnings.push(warning);
        };
        node.status = (status: unknown) => {
          node.statuses.push(status);
        };
        // Each node ID has its own context, as in Node-RED; nodes built
        // without one share it.
        const own = (key: string) => `${config?.id ?? ""}:${key}`;
        node.closeContext = () => {
          if (contextStore) return;
          for (const key of [...values.keys()]) if (key.startsWith(`${config?.id ?? ""}:`)) values.delete(key);
        };
        node.context = () => ({
          get: (key: string) => values.get(own(key)),
          set: (key: string, value: unknown) => {
            values.set(own(key), value);
          },
          global: {
            get: (key: string) => globalValues.get(key),
            set: (key: string, value: unknown) => {
              globalValues.set(key, value);
            }
          }
        });
      },
      // Any node built so far, by ID, as a node finds its config node.
      getNode(id: string) {
        return builtNodes.get(id) ?? null;
      },
      // The deployed flows: every node built here, until a test deletes one.
      eachNode(callback: (node: {id: string} & Record<string, unknown>) => void) {
        for (const id of flowNodeIds) callback({...flowConfigs.get(id), id});
        for (const other of flows) callback(other);
      },
      registerType(name: string, implementation: RuntimeConstructor) {
        if (Constructor && name !== type) return;
        if (type && name !== type) return;
        typeName = name;
        Constructor = implementation;
      }
    }
  };
  register(RED as unknown as Parameters<NodeInitializer>[0]);
  assert.ok(Constructor);
  return {Constructor, events, flowNodeIds};
}

function receive<T>(
  node: RuntimeNode,
  msg: Record<string, unknown>
): Promise<T[]> {
  return new Promise<T[]>((resolve, reject) => {
    const sent: T[] = [];
    // As Node-RED's done does, an error is reported against the message.
    // As Node-RED's per-message send does, through node.send (5.0.10
    // runtime/lib/nodes/Node.js _emitInput), so a node's own send (a renamed
    // type's port layout) applies; what it sends is returned here, not kept.
    const send = (message: T) => {
      const before = node.sent.length;
      node.send(message);
      sent.push(...(node.sent.splice(before) as T[]));
    };
    node.emit("input", msg, send, (error?: Error) => {
      if (error) {
        node.error(error, msg);
        reject(error);
      } else {
        resolve(sent);
      }
    });
  });
}

// Closes the node, then deals with its context as Node-RED does.
// As Node-RED does: a node with no close handler is closed at once.
// Each close handler as Node-RED 5.0.10 runs them (runtime/lib/nodes/
// Node.js close): all at once, one taking a done callback finished when it
// calls it, one taking none finished when it returns; closed when all are.
function closeHandlers(node: RuntimeNode, removed: boolean): Promise<void> {
  const listeners = ((node as RuntimeNode & {listeners?: (event: string) => Array<(...args: unknown[]) => void>}).listeners?.("close") ?? []);
  return Promise.all(listeners.map((listener) => listener.length > 1
    ? new Promise<void>((resolve) => listener.call(node, removed, resolve))
    : Promise.resolve(listener.call(node, removed)))).then(() => undefined);
}

function close(node: RuntimeNode): Promise<void> {
  return closeHandlers(node, false).then(() => node.closeContext?.());
}

// 7.0: a node that talks MQTT does so only through its Broker. A fake one
// for a node's config, registered as the node finds its config nodes.
let testBrokers = 0;
function withBroker<C extends Record<string, unknown>>(config: C): {config: C & {broker: string}; broker: ReturnType<typeof fakeBroker>} {
  const broker = fakeBroker();
  const id = `test-broker-${++testBrokers}`;
  builtNodes.set(id, broker);
  return {config: {...config, broker: id}, broker};
}

// What a broker was given to publish since `from`, its JSON payloads parsed,
// as an MQTT in node set to parse JSON would deliver them.
function mqttOut(broker: ReturnType<typeof fakeBroker>, from = 0): Array<{topic: string; payload: unknown; retain: boolean}> {
  return broker.published.slice(from).map(({topic, payload, retain}) => {
    let parsed: unknown = payload;
    if (/^[[{]/.test(payload)) parsed = JSON.parse(payload);
    return {topic, payload: parsed, retain};
  });
}

// A node built while its Broker is already connected starts on the next
// tick (mqtt-broker-link.ts).
const settle = () => new Promise((resolve) => setImmediate(resolve));

// Stops a node as Node-RED does (removed: disabled or deleted), and returns
// what its Broker was given to publish meanwhile.
function stopped(node: RuntimeNode, broker: ReturnType<typeof fakeBroker>, removed: boolean) {
  const from = broker.published.length;
  return closeHandlers(node, removed).then(() => mqttOut(broker, from));
}

// A receiver's Denon lines as its device node (denon avr) reads them, and
// the AVR controller's neutral commands as that node writes them: tests
// speak the receiver's own text at the edges.
const RECEIVER = {host: "receiver.invalid", port: 23, sources: {shield: "SAT/CBL", playstation: "GAME"}};
function receiverReads(lines: string): Record<string, unknown> {
  const fields = lines.split(/[\r\n]+/).filter(Boolean).map((line) => denonReading(line, RECEIVER, new Date()))
    .filter((reading) => reading !== null).map(({kind: _kind, observedAt: _at, ...rest}) => rest);
  return {avr: Object.assign({kind: "observed"}, ...fields)};
}
const receiverText = (message: unknown) => denonCommand((message as {avr_command: NeutralAvrCommand}).avr_command, RECEIVER);

function traces(node: RuntimeNode): TraceRecord[] {
  return node.context().get("trace") as TraceRecord[];
}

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
  const room = new (runtime(registerRoom).Constructor)({targets, area: "", publishState: false, discovery: false});
  t.after(() => close(room));
  // Circadian switches are the circadian lighting policy's since 6.0: a room ignores them, with one warning.
  await receive(room, {lighting: {kind: "circadian", enabled: false}});
  await receive(room, {lighting: {kind: "sleep", enabled: true}});
  assert.equal(room.warnings.length, 1);
  assert.match(String(room.warnings[0]), /circadian, sleep and schedule messages go to the circadian lighting policy since 6\.0/);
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

test("7.0: the switch policy refuses a device's own report as an action visibly: not acted on, a warning once and a status note (D9)", async (t) => {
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
  assert.equal(node.warnings.filter((warning) => /^a device's own report as a switch-action payload .* was removed in 7\.0 and isn't acted on: wire a zigbee2mqtt button node/.test(String(warning))).length, 1);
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
    displayName: "Kitchen",
    targets: "[{\"id\":\"cooking\"}]",
    initialTransitionSeconds: 1
  });
  const node = new Constructor(config);
  t.after(() => close(node));

  // Its startup, as its Broker connects. First, the circadian entry it
  // published before 6.0, cleared.
  broker.connect();
  const first = mqttOut(broker)[0];
  assert.deepEqual([first?.topic, first?.payload], ["homeassistant/switch/kitchen_circadian_lighting/config", ""]);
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

test("room adapter: a room saved before 6.0 is an invalid configuration until migrated to a circadian lighting policy and light adapters", () => {
  const targets = "[{\"id\":\"main\"}]";
  const oldTargets = "[{\"id\":\"main\",\"stateTopic\":\"z2m/main\",\"commandTopic\":\"z2m/main/set\"}]";
  const {Constructor} = runtime(registerRoom);
  // As saved by 5.x (the editor wrote every circadian setting), and by 2.2.x (coordinates, no times).
  for (const saved of [
    {wakeTime: "07:00", bedTime: "23:00", maxBrightnessPct: 100, refreshSeconds: 60, initialSleep: false, houseSchedule: ""},
    {latitude: 51.5074, longitude: -0.1278, minBrightnessPct: 1, minColorTempKelvin: 2000}
  ]) {
    // Not closed: an invalid node registers no close handler.
    const node = new Constructor({area: "room", displayName: "Room", targets, homeAssistant: "off", ...saved});
    assert.equal((node.statuses.at(-1) as {text?: string}).text, "invalid configuration");
    assert.match(String(node.errors[0]), /saved before 6\.0: circadian lighting moved to its own node \(add a circadian lighting policy wired to this room/);
  }
  // Its lights' topics alone, or with the circadian settings: both moves named.
  const lights = new Constructor({area: "room", displayName: "Room", targets: oldTargets, homeAssistant: "off"});
  assert.match(String(lights.errors[0]), /saved before 6\.0: its lights are reached through light adapters \(add one for main: a zigbee2mqtt light, or your own on the neutral light contract, and remove their topics from Targets JSON\); then open and save this room/);
  const both = new Constructor({area: "room", displayName: "Room", targets: oldTargets, wakeTime: "07:00", homeAssistant: "off"});
  assert.match(String(both.errors[0]), /circadian lighting moved .*, and its lights are reached through light adapters/);
  // Migrated (the old settings cleared, as saving the dialog does), it runs.
  const migrated = new Constructor({area: "room", displayName: "Room", targets, wakeTime: "", bedTime: "", maxBrightnessPct: "", initialSleep: "", homeAssistant: "off"});
  assert.deepEqual(migrated.errors, []);
  assert.notEqual((migrated.statuses.at(-1) as {text?: string} | undefined)?.text, "invalid configuration");
});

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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function savedState(node: RuntimeNode): Record<string, unknown> {
  return node.context().get("state") as Record<string, unknown>;
}

const motionConfig = {
  area: "kitchen",
  onTargets: "[\"cooking\"]",
  offTargets: "[\"cooking\"]",
  defaultDelaySeconds: 0.2,
  defaultIlluminanceCutoff: 150,
  switchWindowMs: 500
};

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

const displayConfig = {
  area: "lounge",
  projectorPower: "set-power",
  screenOpenPosition: 100
};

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

test("a zigbee2mqtt group with no state after 30 s says to have Zigbee2MQTT retain it; one that reported doesn't", async (t) => {
  const Light = runtime(registerZ2mLight).Constructor;
  const text = (node: RuntimeNode) => (node.statuses.at(-1) as {text?: string} | undefined)?.text;
  // One that reports at once (its hint timer is a real one, cleared on close).
  const heardBroker = withBroker({id: "group-heard", target: "main", baseTopic: "z2m", friendlyName: "hall", group: true});
  const heard = new Light(heardBroker.config);
  t.after(() => close(heard));
  heardBroker.broker.deliver("z2m/hall", "{\"state\":\"ON\"}");
  t.mock.timers.enable({apis: ["setTimeout"]});
  const silent = new Light(withBroker({id: "group-silent", target: "main", baseTopic: "z2m", friendlyName: "lounge", group: true}).config);
  const single = new Light(withBroker({id: "single-silent", target: "main", baseTopic: "z2m", friendlyName: "lamp"}).config);
  for (const node of [silent, single]) t.after(() => close(node));
  t.mock.timers.tick(29_000);
  assert.equal(text(silent), "group · waiting for its state");
  t.mock.timers.tick(1_000);
  assert.deepEqual(silent.statuses.at(-1), {fill: "yellow", shape: "ring", text: "group · no state yet: set retain: true for it in Zigbee2MQTT"});
  assert.equal(text(heard), "on");
  assert.equal(text(single), "waiting for the device");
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

test("a zigbee2mqtt button through a broker: its presses reach the switch policy as gestures; a dial turn is said once (L6)", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-button", broker);
  const button = new (runtime(registerZ2mButton).Constructor)({id: "dial-2", baseTopic: "z2m", friendlyName: "test/dial", model: "hue-tap-dial", button: "2", broker: "broker-button"});
  t.after(() => close(button));
  assert.deepEqual(button.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["z2m/test/dial", "z2m/test/dial/availability"]);
  broker.connect();
  const gestures = () => (button.sent.splice(0) as unknown[][]).flatMap((envelope) => envelope[0] as Array<{source: string; payload: unknown}>);
  for (const action of ["button_2_press", "button_2_press_release", "button_1_press_release", "button_2_hold", "button_2_hold_release"]) {
    broker.deliver("z2m/test/dial", JSON.stringify({action, battery: 80}));
  }
  assert.deepEqual(gestures().map(({source, payload}) => [source, payload]), [["switch-action", {action: "single"}], ["switch-action", {action: "long"}]]);
  assert.match((button.statuses.at(-1) as {text: string}).text, /^long$/);
  // The dial isn't a press: not sent, said once.
  for (const action of ["dial_rotate_left_step", "dial_rotate_right_step"]) broker.deliver("z2m/test/dial", JSON.stringify({action}));
  assert.deepEqual(gestures(), []);
  assert.equal(button.warnings.filter((warning) => /isn't a press: the switch policy has no gesture for it/.test(String(warning))).length, 1);
  assert.match((button.statuses.at(-1) as {text: string}).text, / · not a press$/);
  // A model this version doesn't list says so on its status.
  const unknown = new (runtime(registerZ2mButton).Constructor)({id: "old-remote", friendlyName: "test/old", model: "some-remote", broker: "broker-button"});
  t.after(() => close(unknown));
  assert.match(String(unknown.errors[0]), /unsupported model some-remote/);
  assert.equal((unknown.statuses.at(-1) as {text: string}).text, "unsupported model some-remote");
});

test("Christmas lights: a time window starts a scene, the room switches on the tree (at its WLED preset) and a socket, and off again as it closes", async (t) => {
  // 17:00 local on 4 Dec: inside 16:00 to 01:00, 1 Dec to 6 Jan.
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: new Date(2026, 11, 4, 17, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-christmas", broker);
  const windowRuntime = runtime(registerTimeWindow);
  const window = new windowRuntime.Constructor({id: "christmas-window", name: "Christmas", onTime: "16:00", offTime: "01:00",
    days: "mon,tue,wed,thu,fri,sat,sun", fromDate: "1 Dec", toDate: "6 Jan", send: "scene"});
  const scene = new (runtime(registerScene).Constructor)({id: "christmas-scene", name: "Christmas", safetyHours: 0,
    lights: "[{\"area\":\"lounge\",\"target\":\"tree\",\"state\":\"ON\"},{\"area\":\"lounge\",\"target\":\"sockets\",\"state\":\"ON\"}]", homeAssistant: "off"});
  const room = new (runtime(registerRoom).Constructor)({id: "christmas-room", area: "lounge", homeAssistant: "off",
    targets: "[{\"id\":\"tree\",\"onOffOnly\":true},{\"id\":\"sockets\",\"onOffOnly\":true}]"});
  const tree = new (runtime(registerWled).Constructor)({id: "christmas-tree", deviceTopic: "home/test/light/tree", target: "tree", onPreset: "3", broker: "broker-christmas"});
  const sockets = new (runtime(registerZ2mLight).Constructor)({id: "christmas-sockets", baseTopic: "z2m", friendlyName: "lounge/sockets", target: "sockets", broker: "broker-christmas"});
  const nodes = [window, scene, room, tree, sockets];
  for (const node of nodes) t.after(() => close(node));
  assert.deepEqual(nodes.map((node) => node.errors), [[], [], [], [], []]);
  broker.connect();
  // The flow's wires, by output port.
  const wires = new Map<RuntimeNode, RuntimeNode[][]>([[window, [[scene]]], [scene, [[room], []]], [room, [[tree, sockets], []]], [tree, [[room]]], [sockets, [[room]]]]);
  const deliver = async (from: RuntimeNode, envelope: unknown) => {
    const ports = Array.isArray(envelope) ? envelope : [envelope];
    for (const [index, port] of ports.entries()) {
      for (const msg of port === null || port === undefined ? [] : Array.isArray(port) ? port : [port]) {
        for (const to of wires.get(from)?.[index] ?? []) {
          for (const out of await receive<unknown>(to, msg as Record<string, unknown>)) await deliver(to, out);
        }
      }
    }
  };
  const pump = async () => {
    for (let moved = true; moved;) {
      moved = false;
      for (const node of nodes) {
        for (const envelope of node.sent.splice(0)) {
          moved = true;
          await deliver(node, envelope);
        }
      }
    }
  };
  const lights = () => broker.published.filter(({topic}) => topic === "home/test/light/tree/api" || topic === "home/test/light/tree" || topic === "z2m/lounge/sockets/set")
    .map(({topic, payload}) => [topic, String(payload)]);
  windowRuntime.events.emit("flows:started");
  assert.deepEqual(window.sent.at(-1), {topic: "Christmas", scene: {kind: "start", by: "time window"},
    window: {open: true, at: new Date(2026, 11, 4, 17, 0).toISOString(), next: new Date(2026, 11, 5, 1, 0).toISOString()}});
  await pump();
  assert.deepEqual(lights(), [["home/test/light/tree/api", "{\"on\":true,\"ps\":3}"], ["z2m/lounge/sockets/set", "{\"state\":\"ON\"}"]]);
  assert.deepEqual(window.statuses.at(-1), {fill: "green", shape: "dot", text: "open until 01:00"});
  // The devices report on.
  broker.deliver("home/test/light/tree/g", "128");
  broker.deliver("z2m/lounge/sockets", "{\"state\":\"ON\"}");
  await pump();
  // 01:00: it closes, the scene ends, and the room puts both back as they were: off.
  t.mock.timers.tick(8 * 3_600_000);
  assert.deepEqual(window.sent.at(-1), {topic: "Christmas", scene: {kind: "end", by: "time window"},
    window: {open: false, at: new Date(2026, 11, 5, 1, 0).toISOString(), next: new Date(2026, 11, 5, 16, 0).toISOString()}});
  await pump();
  assert.deepEqual(lights().slice(2), [["home/test/light/tree", "OFF"], ["z2m/lounge/sockets/set", "{\"state\":\"OFF\"}"]]);
  assert.deepEqual(window.statuses.at(-1), {fill: "grey", shape: "ring", text: "closed until 16:00"});
  // Anything but "refresh": not used, said once.
  for (let i = 0; i < 2; i += 1) await receive(window, {payload: true});
  assert.equal(window.warnings.filter((warning) => /takes only msg\.payload "refresh"/.test(String(warning))).length, 1);
  assert.match((window.statuses.at(-1) as {text: string}).text, /input not understood/);
  // Refresh while closed, scene-shaped: nothing sent, as at a deploy.
  const sent = window.sent.length;
  assert.deepEqual(await receive(window, {payload: "refresh"}), []);
  assert.equal(window.sent.length, sent);
});

test("a time window's On start send nothing: a restart inside the window sends nothing; start only sends once at each On, never on a restart", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: new Date(2026, 2, 27, 6, 45).getTime()});
  const windowRuntime = runtime(registerTimeWindow);
  const every = "mon,tue,wed,thu,fri,sat,sun";
  // Inside 06:30-07:00 on restart: nothing, and nothing until it closes.
  const coffee = new windowRuntime.Constructor({id: "coffee-window", name: "coffee", onTime: "06:30", offTime: "07:00", days: every, onStart: "nothing"});
  t.after(() => close(coffee));
  // Start only at 07:00 on weekdays (27 Mar 2026 is a Friday).
  const kettle = new windowRuntime.Constructor({id: "kettle-start", name: "kettle", mode: "start", onTime: "07:00", days: "mon,tue,wed,thu,fri", send: "scene"});
  t.after(() => close(kettle));
  assert.deepEqual([coffee.errors, kettle.errors], [[], []]);
  windowRuntime.events.emit("flows:started");
  assert.deepEqual([coffee.sent, kettle.sent], [[], []]);
  assert.equal((kettle.statuses.at(-1) as {text: string}).text, "next start 07:00");
  // "refresh" still sends the window's state.
  assert.deepEqual((await receive<{payload: unknown}>(coffee, {payload: "refresh"})).map(({payload}) => payload), [true]);
  t.mock.timers.tick(15 * 60_000);
  assert.deepEqual((coffee.sent as Array<{payload: unknown}>).map(({payload}) => payload), [false]);
  assert.deepEqual((kettle.sent as Array<{scene: unknown}>).map(({scene}) => scene), [{kind: "start", by: "time window"}]);
  // Across the weekend and the spring clock change (29 Mar): next on Monday at 07:00 local.
  t.mock.timers.tick(new Date(2026, 2, 30, 7, 0).getTime() - new Date(2026, 2, 27, 7, 0).getTime());
  assert.equal(kettle.sent.length, 2);
  assert.equal((kettle.sent.at(-1) as {window: {at: string}}).window.at, new Date(2026, 2, 30, 7, 0).toISOString());
  // The host asleep through Tuesday's 07:00: woken at 09:00, the start is skipped, and said.
  t.mock.timers.setTime(new Date(2026, 2, 31, 9, 0).getTime());
  t.mock.timers.tick(1);
  assert.equal(kettle.sent.length, 2, "no start two hours late");
  assert.match((kettle.statuses.at(-1) as {text: string}).text, /^next start 07:00 Wed · skipped the 07:00 start: 120 min late$/);
  assert.equal(kettle.warnings.filter((warning) => /skipped the 07:00 start/.test(String(warning))).length, 1);
  // Wednesday's, on time: sent, and the note goes.
  t.mock.timers.tick(new Date(2026, 3, 1, 7, 0).getTime() - Date.now());
  assert.equal(kettle.sent.length, 3);
  assert.equal((kettle.statuses.at(-1) as {text: string}).text, "next start 07:00 Thu");
  // Refresh in start only: refused, said.
  await receive(kettle, {payload: "refresh"});
  assert.equal(kettle.warnings.filter((warning) => /start-only time window has no state/.test(String(warning))).length, 1);
});

test("a time window at sunset + 20 from its Location: open after, with its status; without a Location, invalid", async (t) => {
  // 4 Dec, London: sunset about 15:52 GMT.
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: Date.UTC(2026, 11, 4, 16, 30)});
  const windowRuntime = runtime(registerTimeWindow);
  const config = {id: "sunset-window", name: "Christmas", onKind: "sunset", onOffset: "20", offKind: "time", offTime: "23:30", days: "mon,tue,wed,thu,fri,sat,sun", send: "boolean"};
  const window = new windowRuntime.Constructor({...config, location: londonLocation("sunset-location")});
  t.after(() => close(window));
  assert.deepEqual(window.errors, []);
  windowRuntime.events.emit("flows:started");
  assert.deepEqual((window.sent as Array<{payload: unknown}>).map(({payload}) => payload), [true]);
  assert.equal((window.statuses.at(-1) as {text: string}).text, "open until 23:30");
  const lost = new windowRuntime.Constructor({...config, id: "sunset-no-location"});
  t.after(() => close(lost));
  assert.match(String(lost.errors.at(-1)), /choose its Location/);
});

test("a time window ends the scene it started when its off time passed while Node-RED was down, and never one it didn't start", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: new Date(2026, 11, 4, 16, 0).getTime()});
  const windowRuntime = runtime(registerTimeWindow, {}, STORE);
  const config = {id: "restart-window", name: "Christmas", onTime: "16:00", offTime: "23:30", days: "mon,tue,wed,thu,fri,sat,sun", fromDate: "1 Dec", toDate: "6 Jan", send: "scene"};
  const scenes = (node: RuntimeNode) => (node.sent as Array<{scene?: {kind: string}}>).map(({scene}) => scene?.kind);
  const before = new windowRuntime.Constructor(config);
  windowRuntime.events.emit("flows:started");
  assert.deepEqual(scenes(before), ["start"]);
  await close(before);
  // Back at 23:45, past its off time: it ends the scene it started, once.
  t.mock.timers.setTime(new Date(2026, 11, 4, 23, 45).getTime());
  const after = new windowRuntime.Constructor(config);
  windowRuntime.events.emit("flows:started");
  assert.deepEqual(scenes(after), ["end"]);
  await close(after);
  // Restarted again while closed: it started nothing, so it ends nothing.
  const again = new windowRuntime.Constructor(config);
  t.after(() => close(again));
  windowRuntime.events.emit("flows:started");
  assert.deepEqual(scenes(again), []);
});

test("a time window sending true or false: its state as the flows start, then each change; a bad setting is invalid", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: new Date(2026, 6, 1, 12, 0).getTime()});
  const windowRuntime = runtime(registerTimeWindow);
  const garden = new windowRuntime.Constructor({id: "garden-window", name: "garden", onTime: "18:00", offTime: "22:00", days: "mon,tue,wed,thu,fri,sat,sun"});
  t.after(() => close(garden));
  assert.deepEqual(garden.errors, []);
  windowRuntime.events.emit("flows:started");
  const payloads = () => (garden.sent as Array<{payload: unknown}>).map(({payload}) => payload);
  assert.deepEqual(payloads(), [false]);
  t.mock.timers.tick(6 * 3_600_000);
  t.mock.timers.tick(4 * 3_600_000);
  // A day on: each change once, at its time.
  t.mock.timers.tick(20 * 3_600_000);
  assert.deepEqual(payloads(), [false, true, false, true]);
  assert.deepEqual(await receive(garden, {payload: "refresh"}), [{topic: "garden", payload: true,
    window: {open: true, at: new Date(2026, 6, 2, 18, 0).toISOString(), next: new Date(2026, 6, 2, 22, 0).toISOString()}}]);
  const bad = new windowRuntime.Constructor({id: "bad-window", onTime: "18:00", offTime: "18:00", days: "mon"});
  t.after(() => close(bad));
  assert.match(String(bad.errors.at(-1)), /On and Off times must differ/);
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

test("a zigbee2mqtt sensor through a broker: occupancy fusion hears its motion, the motion policy its light level", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-sensor", broker);
  const sensor = new (runtime(registerZ2mSensor).Constructor)({id: "hall-sensor", baseTopic: "z2m", friendlyName: "hall/motion", broker: "broker-sensor"});
  const fusion = new (runtime(registerOccupancy).Constructor)({id: "hall-fusion", area: "", presenceMode: "none"});
  for (const node of [sensor, fusion]) t.after(() => close(node));
  assert.deepEqual([sensor.errors, fusion.errors], [[], []]);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["z2m/hall/motion", "z2m/hall/motion/availability"]);
  broker.connect();
  assert.deepEqual(broker.published, [], "nothing to read on connect");
  // A retained report after a restart: no motion passed on.
  broker.deliver("z2m/hall/motion", "{\"occupancy\":true,\"illuminance\":8}", true);
  const first = sensor.sent.splice(0) as Array<Array<Array<Record<string, unknown>> | null>>;
  assert.deepEqual(first.map(([occupancy, light]) => [occupancy, light]), [[null, [{source: "illuminance", payload: 8}]]]);
  // Someone walks in: fusion goes occupied.
  broker.deliver("z2m/hall/motion", "{\"occupancy\":true,\"illuminance\":8}");
  const sent = sensor.sent.splice(0) as Array<Array<Array<Record<string, unknown>> | null>>;
  for (const msg of sent[0]?.[0] ?? []) await receive(fusion, msg);
  assert.equal((fusion.context().get("state") as {occupied: boolean}).occupied, true);
  broker.deliver("z2m/hall/motion/availability", "{\"state\":\"offline\"}");
  assert.equal((sensor.statuses.at(-1) as {text: string}).text, "offline");
  const lonely = new (runtime(registerZ2mSensor).Constructor)({id: "sensor-lonely", friendlyName: "x"});
  t.after(() => close(lonely));
  assert.match(String(lonely.errors[0]), /choose its MQTT broker/);
});

test("zigbee2mqtt network health through a broker: it subscribes from the device list, reads health, and never publishes", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-network", broker);
  const health = new (runtime(registerZ2mNetworkHealth).Constructor)({id: "network-health", baseTopic: "z2m", broker: "broker-network"});
  t.after(() => close(health));
  assert.deepEqual(health.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()], ["z2m/bridge/devices"]);
  broker.connect();
  broker.deliver("z2m/bridge/devices", JSON.stringify([
    {ieee_address: "0xfake000000000001", friendly_name: "Coordinator", type: "Coordinator"},
    {ieee_address: "0xfake000000000002", friendly_name: "hall/contact", type: "EndDevice", power_source: "Battery", disabled: false},
    {ieee_address: "0xfake0000000000a3", friendly_name: "hall/plug", type: "Router", power_source: "Mains (single phase)", disabled: false}
  ]), true);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["z2m/bridge/devices", "z2m/hall/contact", "z2m/hall/contact/availability", "z2m/hall/plug/availability"]);
  broker.deliver("z2m/hall/plug/availability", "{\"state\":\"online\"}", true);
  broker.deliver("z2m/hall/contact/availability", "{\"state\":\"offline\"}", true);
  broker.deliver("z2m/hall/contact", "{\"battery\":9}");
  const healths = (health.sent as unknown[][]).flatMap((envelope) => envelope[0] as Array<{topic: string; payload: unknown; health: {id: string; online: boolean | null; battery: number | null}}>);
  assert.deepEqual(healths.map(({topic, payload, health: reading}) => [topic, payload, reading.id, reading.online, reading.battery]), [
    ["hall/plug", true, "zigbee:0xfake0000000000a3", true, null],
    ["hall/contact", false, "zigbee:0xfake000000000002", false, null],
    ["hall/contact", false, "zigbee:0xfake000000000002", false, 9]
  ]);
  assert.deepEqual(health.statuses.at(-1), {fill: "red", shape: "dot", text: "2 devices · 1 offline · 1 battery low"});
  // The list again (Zigbee2MQTT republishes it on any change): no second subscription.
  broker.deliver("z2m/bridge/devices", "[]");
  assert.equal(healths.length, 3);
  // Anything by wire: refused, said once; Zigbee2MQTT's topics by wire too.
  for (let i = 0; i < 2; i += 1) await receive(health, {payload: "check"});
  assert.equal(health.warnings.filter((warning) => /takes no input/.test(String(warning))).length, 1);
  await receive(health, {topic: "z2m/hall/plug/availability", payload: "offline"});
  // It only listens: nothing published, ever (the plug rule).
  assert.deepEqual(broker.published, []);
  const lonely = new (runtime(registerZ2mNetworkHealth).Constructor)({id: "network-lonely", baseTopic: "z2m"});
  t.after(() => close(lonely));
  assert.match(String(lonely.errors[0]), /choose its MQTT broker/);
});

test("the device health policy: network health's readings raise alerts once, a restart raises nothing again, other input is refused", async (t) => {
  const policies = runtime(registerDeviceHealthPolicy, {}, STORE);
  const reading = (online: boolean) => ({topic: "hall/contact", payload: online, health: {kind: "device", id: "zigbee:0xfake000000000002", ieee: "0xfake000000000002",
    name: "hall/contact", batteryPowered: true, online, battery: null, batteryLow: null, observedAt: new Date().toISOString()}});
  const before = new policies.Constructor({id: "device-health", area: ""});
  assert.deepEqual(before.errors, []);
  const sent = await receive<Array<Array<{topic: string; payload: string; alert: {kind: string; id: string}}>>>(before, reading(false));
  assert.deepEqual(sent.flatMap((envelope) => envelope[0]!).map(({topic, payload, alert}) => [topic, payload, alert.kind, alert.id]),
    [["zigbee:0xfake000000000002/offline", "raised", "raised", "zigbee:0xfake000000000002/offline"]]);
  assert.deepEqual(before.statuses.at(-1), {fill: "yellow", shape: "dot", text: "1 offline"});
  await close(before);
  // Restarted with its context: it says what's active, and the same reading raises nothing.
  const after = new policies.Constructor({id: "device-health", area: ""});
  t.after(() => close(after));
  assert.deepEqual(after.statuses.at(-1), {fill: "yellow", shape: "dot", text: "1 offline"});
  assert.deepEqual(await receive(after, reading(false)), []);
  for (let i = 0; i < 2; i += 1) await receive(after, {payload: "offline"});
  assert.equal(after.warnings.filter((warning) => /takes msg\.health/.test(String(warning))).length, 1);
  const bad = new policies.Constructor({id: "device-health-bad", filter: "include", devices: ""});
  t.after(() => close(bad));
  assert.match(String(bad.errors.at(-1)), /list the devices to include/);
});

test("the alert hub: a raise is told and listed, a restart tells nothing and lists again, its timer repeats, other input is refused", async (t) => {
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: Date.UTC(2026, 6, 1, 12, 0)});
  const hubs = runtime(registerAlertHub, {}, STORE);
  const config = {id: "alert-hub", urgentEveryMinutes: "15", urgentRepeats: "1"};
  const before = new hubs.Constructor(config);
  assert.deepEqual(before.errors, []);
  hubs.events.emit("flows:started");
  assert.deepEqual(before.sent, [[null, {topic: "alerts", payload: []}]]);
  const sent = await receive<unknown[]>(before, {alert: {kind: "raised", id: "zigbee:0xfake000000000002/offline", severity: "urgent", title: "hall/contact offline",
    message: "hall/contact is offline", source: "device-health"}});
  const [told, list] = sent[0] as [Array<{topic: string; payload: string; alert: {reason: string}}>, {payload: Array<{id: string}>}];
  assert.deepEqual(told.map(({topic, payload, alert}) => [topic, payload, alert.reason]),
    [["zigbee:0xfake000000000002/offline", "hall/contact offline: hall/contact is offline", "raised"]]);
  assert.deepEqual(list.payload.map(({id}) => id), ["zigbee:0xfake000000000002/offline"]);
  assert.deepEqual(before.statuses.at(-1), {fill: "yellow", shape: "dot", text: "1 active"});
  await close(before);
  // Restarted with its context: the list again, nothing told; 15 minutes on, one repeat.
  const after = new hubs.Constructor(config);
  t.after(() => close(after));
  hubs.events.emit("flows:started");
  const started = after.sent.splice(0) as Array<[unknown, {payload: unknown[]}]>;
  assert.deepEqual(started.map(([notify, listed]) => [notify, listed.payload.length]), [[null, 1]]);
  t.mock.timers.tick(15 * 60_000);
  const repeats = (after.sent as Array<[Array<{alert: {reason: string}}> | null, unknown]>).flatMap(([notify]) => notify ?? []).map(({alert}) => alert.reason);
  assert.deepEqual(repeats, ["repeat"]);
  for (let i = 0; i < 2; i += 1) await receive(after, {payload: "hello"});
  assert.equal(after.warnings.filter((warning) => /takes msg\.alert/.test(String(warning))).length, 1);
  const lost = new hubs.Constructor({id: "alert-hub-lost", houseSchedule: "no-such-schedule"});
  t.after(() => close(lost));
  assert.match(String(lost.errors.at(-1)), /house schedule isn't running/);
});

test("the alert hub in Home Assistant: fixed entities, what's active and the last alert, Acknowledge all and by id, re-announced telling nothing, cleared when deleted", async (t) => {
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: Date.UTC(2026, 6, 1, 12, 0)});
  const hubs = runtime(registerAlertHub, {}, STORE);
  const {config, broker} = withBroker({id: "alert-hub-ha", area: "House", homeAssistant: "discovery"});
  const hub = new hubs.Constructor(config);
  t.after(() => close(hub));
  assert.deepEqual(hub.errors, []);
  broker.connect();
  hubs.events.emit("flows:started");
  await settle();
  const entries = mqttOut(broker).filter(({topic}) => topic.endsWith("/config")).map(({topic}) => topic).sort();
  assert.deepEqual(entries, ["homeassistant/button/nrha_alert-hub-ha_acknowledge_alerts/config", "homeassistant/sensor/nrha_alert-hub-ha_active_alerts/config",
    "homeassistant/sensor/nrha_alert-hub-ha_last_alert/config"]);
  const retained = (topic: string) => mqttOut(broker).filter((message) => message.topic === topic).at(-1)?.payload;
  assert.equal(retained("home/house/alerts/active/state"), "0");
  assert.equal(retained("home/house/alerts/last/state"), "none");
  assert.ok(broker.subscriptions.has("home/house/alerts/acknowledge/set"));
  // Two alerts: the count, the list, the last.
  for (const id of ["door", "leak"]) await receive(hub, {alert: {kind: "raised", id, severity: id === "leak" ? "urgent" : "warning", title: `${id} problem`, message: `the ${id}`}});
  assert.equal(retained("home/house/alerts/active/state"), "2");
  assert.deepEqual((retained("home/house/alerts/active/attributes") as {alerts: Array<{id: string; acknowledged: boolean}>}).alerts.map(({id, acknowledged}) => [id, acknowledged]),
    [["door", false], ["leak", false]]);
  assert.equal(retained("home/house/alerts/last/state"), "leak problem: the leak");
  // A retained press (left on the broker) acknowledges nothing.
  broker.deliver("home/house/alerts/acknowledge/set", "all", true);
  await settle();
  assert.deepEqual((retained("home/house/alerts/active/attributes") as {alerts: Array<{acknowledged: boolean}>}).alerts.map(({acknowledged}) => acknowledged), [false, false]);
  // An id that isn't active: said, once, on its status and in a warning.
  for (let i = 0; i < 2; i += 1) broker.deliver("home/house/alerts/acknowledge/set", "lek");
  await settle();
  assert.equal(hub.warnings.filter((warning) => /^acknowledge: no active alert lek/.test(String(warning))).length, 1);
  assert.match((hub.statuses.at(-1) as {text: string}).text, /acknowledge: no active alert lek$/);
  // Home Assistant acknowledges one by id, then all with the button.
  broker.deliver("home/house/alerts/acknowledge/set", "leak");
  await settle();
  assert.deepEqual((retained("home/house/alerts/active/attributes") as {alerts: Array<{acknowledged: boolean}>}).alerts.map(({acknowledged}) => acknowledged), [false, true]);
  broker.deliver("home/house/alerts/acknowledge/set", "all");
  await settle();
  assert.deepEqual((retained("home/house/alerts/active/attributes") as {alerts: Array<{acknowledged: boolean}>}).alerts.map(({acknowledged}) => acknowledged), [true, true]);
  // Home Assistant comes back, then the broker reconnects: announced again, nobody told.
  const told = () => (hub.sent as Array<[unknown[] | null, unknown]>).flatMap(([notify]) => notify ?? []).length;
  const before = told();
  const from = broker.published.length;
  broker.deliver("homeassistant/status", "online");
  broker.disconnect();
  broker.connect();
  await settle();
  assert.equal(told(), before);
  assert.ok(mqttOut(broker, from).some(({topic, payload}) => topic === "home/house/alerts/active/state" && payload === "2"));
  // Deleted: its entities and state cleared.
  const deleted = new hubs.Constructor({...config, id: "alert-hub-gone"});
  hubs.events.emit("flows:started");
  await settle();
  hubs.flowNodeIds.delete("alert-hub-gone");
  const cleared = await stopped(deleted, broker, true);
  const emptied = cleared.filter(({payload, retain}) => payload === "" && retain).map(({topic}) => topic);
  for (const topic of ["homeassistant/button/nrha_alert-hub-gone_acknowledge_alerts/config", "homeassistant/sensor/nrha_alert-hub-gone_active_alerts/config",
    "homeassistant/sensor/nrha_alert-hub-gone_last_alert/config", "home/house/alerts/active/state", "home/house/alerts/active/attributes",
    "home/house/alerts/last/state", "home/house/alerts/last/attributes", "home/house/alerts/availability"]) assert.ok(emptied.includes(topic), topic);
  // Publishing needs an area.
  const nameless = new hubs.Constructor(withBroker({id: "alert-hub-nameless", homeAssistant: "state"}).config);
  t.after(() => close(nameless));
  assert.equal(nameless.errors.length, 1);
});

test("a zigbee2mqtt contact through the sensor's third output: open too long and cover comfort take it with no function node", async (t) => {
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: Date.UTC(2026, 6, 1, 12, 0)});
  const broker = fakeBroker();
  builtNodes.set("broker-contact", broker);
  const sensor = new (runtime(registerZ2mSensor).Constructor)({id: "fridge-sensor", baseTopic: "z2m", friendlyName: "kitchen/fridge", broker: "broker-contact"});
  const policies = runtime(registerOpenTooLong);
  const fridge = new policies.Constructor({id: "fridge-open", name: "Fridge door", minutes: "10"});
  const comfort = new (runtime(registerCoverComfort).Constructor)({id: "comfort-contact", location: londonLocation("comfort-location-contact"), facing: "180"});
  for (const node of [sensor, fridge, comfort]) t.after(() => close(node));
  assert.deepEqual([sensor.errors, fridge.errors, comfort.errors], [[], [], []]);
  policies.events.emit("flows:started");
  broker.connect();
  // Zigbee2MQTT says contact false: the door is OPEN.
  broker.deliver("z2m/kitchen/fridge", "{\"contact\":false,\"battery\":97}");
  const third = (sensor.sent as unknown[][]).map((envelope) => envelope[2]).filter(Boolean).flat() as Array<Record<string, unknown>>;
  assert.deepEqual(third, [{topic: "kitchen/fridge", source: "contact", payload: "open"}]);
  for (const msg of third) {
    await receive(fridge, msg);
    await receive(comfort, msg);
  }
  t.mock.timers.tick(10 * 60_000);
  assert.deepEqual((fridge.sent as unknown[][]).flatMap((envelope) => envelope[0] as Array<{alert: {kind: string}}>).map(({alert}) => alert.kind), ["raised"]);
  // The comfort policy took it as its window: open, with nothing said against it.
  assert.equal((comfort.context().get("state") as {contact: {state: string}}).contact.state, "open");
  assert.deepEqual(comfort.warnings, []);
});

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

test("appliance finished: a plug's power through a run raises once it has finished, on its own timer; acknowledge clears; other input is refused", async (t) => {
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: Date.UTC(2026, 6, 1, 12, 0)});
  const policies = runtime(registerApplianceFinished, {}, STORE);
  const washer = new policies.Constructor({id: "washer", name: "Washer", startWatts: "10", startMinutes: "2", idleWatts: "5", idleMinutes: "5"});
  t.after(() => close(washer));
  assert.deepEqual(washer.errors, []);
  policies.events.emit("flows:started");
  const power = (watts: number) => receive(washer, {payload: watts, power: {kind: "observed", watts, observedAt: new Date().toISOString()}});
  await power(500);
  t.mock.timers.tick(40 * 60_000);
  await power(0);
  t.mock.timers.tick(4 * 60_000);
  assert.deepEqual(washer.sent, [], "not yet");
  t.mock.timers.tick(60_000);
  const alerts = (washer.sent as unknown[][]).flatMap((envelope) => envelope[0] as Array<{alert: {kind: string; id: string; title: string; severity: string}}>);
  assert.deepEqual(alerts.map(({alert}) => [alert.kind, alert.id, alert.title, alert.severity]), [["raised", "appliance-finished:washer", "Washer finished", "info"]]);
  assert.deepEqual(washer.statuses.at(-1), {fill: "yellow", shape: "dot", text: "finished · 0 W"});
  // Acknowledged as the hub is: by its id.
  const acked = await receive<unknown[]>(washer, {alert: {kind: "acknowledge", id: "appliance-finished:washer"}});
  assert.deepEqual((acked[0]![0] as Array<{alert: {kind: string}}>).map(({alert}) => alert.kind), ["cleared"]);
  // Another alert's acknowledge: not its own, nothing said.
  assert.deepEqual(await receive(washer, {alert: {kind: "acknowledge", id: "door"}}), []);
  for (let i = 0; i < 2; i += 1) await receive(washer, {payload: 42});
  assert.equal(washer.warnings.filter((warning) => /takes msg\.power/.test(String(warning))).length, 1);
  const nameless = new policies.Constructor({id: "nameless-appliance"});
  t.after(() => close(nameless));
  assert.match(String(nameless.errors.at(-1)), /give it a Name/);
});

test("appliance finished with Input state: a flow's running and finished raise its alert; power is refused, and a state in power mode, each said", async (t) => {
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: Date.UTC(2026, 6, 1, 12, 0)});
  const policies = runtime(registerApplianceFinished, {}, STORE);
  const washer = new policies.Constructor({id: "washer-state", name: "Washer", input: "state"});
  const plug = new policies.Constructor({id: "washer-power", name: "Washer"});
  for (const node of [washer, plug]) t.after(() => close(node));
  assert.deepEqual([washer.errors, plug.errors], [[], []]);
  policies.events.emit("flows:started");
  assert.deepEqual(await receive(washer, {payload: "running"}), []);
  t.mock.timers.tick(45 * 60_000);
  const done = await receive<unknown[]>(washer, {source: "state", payload: "finished"});
  assert.deepEqual((done[0]![0] as Array<{alert: {kind: string; message: string}}>).map(({alert}) => [alert.kind, alert.message]), [["raised", "Washer has finished, after 45 minutes"]]);
  for (let i = 0; i < 2; i += 1) await receive(washer, {power: {kind: "observed", watts: 5}});
  assert.equal(washer.warnings.filter((warning) => /follows its reported state/.test(String(warning))).length, 1);
  for (let i = 0; i < 2; i += 1) await receive(plug, {payload: "finished"});
  assert.equal(plug.warnings.filter((warning) => /follows its power/.test(String(warning))).length, 1);
});

test("the ntfy sender: the hub's notification posted; a failure retried once then said, once; a refusal not retried; other input refused", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout"]});
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const calls: Array<{url: string; body: {title: string; priority: number}; auth: string | undefined}> = [];
  let answers: number[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({url: String(url), body: JSON.parse(String(init?.body)), auth: (init?.headers as Record<string, string>).Authorization});
    const status = answers.shift() ?? 200;
    if (status === 0) throw new TypeError("fetch failed");
    return new Response("{}", {status});
  }) as typeof globalThis.fetch;
  const ntfys = runtime(registerNtfy, {token: "tk_node"});
  const sender = new ntfys.Constructor({id: "ntfy", url: "https://ntfy.invalid", topic: "house"});
  t.after(() => close(sender));
  assert.deepEqual(sender.errors, []);
  const notify = {payload: "Leak: wet", alert: {kind: "notify", reason: "raised", id: "leak:x", severity: "urgent", title: "Leak", message: "wet"}};
  const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
  await receive(sender, notify);
  await settle();
  assert.deepEqual(calls.map(({url, body, auth}) => [url, body.title, body.priority, auth]), [["https://ntfy.invalid", "Leak", 5, "Bearer tk_node"]]);
  assert.match((sender.statuses.at(-1) as {text: string}).text, /^sent \d\d:\d\d · Leak$/);
  // The network fails twice: one retry after 5 s, then said, once.
  answers = [0, 0, 503, 503];
  for (let i = 0; i < 2; i += 1) {
    await receive(sender, notify);
    await settle();
    t.mock.timers.tick(5_000);
    await settle();
  }
  assert.equal(calls.length, 5, "each failed send tried twice, no more");
  assert.match((sender.statuses.at(-1) as {text: string}).text, /^send failed \d\d:\d\d: http_503$/);
  assert.equal(sender.warnings.filter((warning) => /couldn't send to ntfy/.test(String(warning))).length, 1);
  // A refusal isn't retried.
  answers = [401];
  await receive(sender, notify);
  await settle();
  t.mock.timers.tick(5_000);
  await settle();
  assert.equal(calls.length, 6);
  assert.match((sender.statuses.at(-1) as {text: string}).text, /http_401$/);
  for (let i = 0; i < 2; i += 1) await receive(sender, {alert: {kind: "raised", id: "x"}});
  assert.equal(sender.warnings.filter((warning) => /takes the alert hub's notifications/.test(String(warning))).length, 1);
  const bad = new ntfys.Constructor({id: "ntfy-bad", topic: "has space"});
  t.after(() => close(bad));
  assert.match(String(bad.errors.at(-1)), /topic must be/);
});

test("a zigbee2mqtt leak sensor into the leak policy: wet raises urgent at once, latched across a restart, cleared only dry and by a person", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-leak", broker);
  const sensor = new (runtime(registerZ2mSensor).Constructor)({id: "sink-sensor", baseTopic: "z2m", friendlyName: "kitchen/leak", broker: "broker-leak"});
  const leaks = runtime(registerLeak, {}, STORE);
  const before = new leaks.Constructor({id: "sink-leak", name: "Under the sink"});
  for (const node of [sensor]) t.after(() => close(node));
  assert.deepEqual([sensor.errors, before.errors], [[], []]);
  broker.connect();
  broker.deliver("z2m/kitchen/leak", "{\"water_leak\":true,\"battery\":100}");
  const third = (sensor.sent as unknown[][]).map((envelope) => envelope[2]).filter(Boolean).flat() as Array<Record<string, unknown>>;
  assert.deepEqual(third, [{topic: "kitchen/leak", source: "leak", payload: "wet"}]);
  const sent = await receive<unknown[]>(before, third[0]!);
  assert.deepEqual((sent[0]![0] as Array<{alert: {kind: string; severity: string}}>).map(({alert}) => [alert.kind, alert.severity]), [["raised", "urgent"]]);
  await close(before);
  // Restarted: still latched, and says so.
  const after = new leaks.Constructor({id: "sink-leak", name: "Under the sink"});
  t.after(() => close(after));
  assert.deepEqual(after.statuses.at(-1), {fill: "red", shape: "dot", text: "WET: alert raised"});
  // A clear while wet: refused, said once.
  for (let i = 0; i < 2; i += 1) assert.deepEqual(await receive(after, {payload: "clear"}), []);
  assert.equal(after.warnings.filter((warning) => /can't be cleared while the sensor is still wet/.test(String(warning))).length, 1);
  await receive(after, {payload: "dry"});
  const cleared = await receive<unknown[]>(after, {payload: "clear"});
  assert.deepEqual((cleared[0]![0] as Array<{alert: {kind: string}}>).map(({alert}) => alert.kind), ["cleared"]);
  for (let i = 0; i < 2; i += 1) await receive(after, {payload: "damp"});
  assert.equal(after.warnings.filter((warning) => /a leak policy takes/.test(String(warning))).length, 1);
});

test("open too long: a contact open for its minutes raises, a restart carries its clock on, closing clears, other input is refused", async (t) => {
  t.mock.timers.enable({apis: ["setInterval", "Date"], now: Date.UTC(2026, 6, 1, 12, 0)});
  const policies = runtime(registerOpenTooLong, {}, STORE);
  const config = {id: "fridge-door", name: "Fridge door", minutes: "10"};
  const before = new policies.Constructor(config);
  assert.deepEqual(before.errors, []);
  policies.events.emit("flows:started");
  await receive(before, {payload: "open"});
  t.mock.timers.tick(6 * 60_000);
  await close(before);
  // Restarted 6 minutes in: 4 more, then raised.
  const after = new policies.Constructor(config);
  t.after(() => close(after));
  policies.events.emit("flows:started");
  t.mock.timers.tick(3 * 60_000);
  assert.deepEqual(after.sent, []);
  t.mock.timers.tick(60_000);
  const alerts = () => (after.sent as unknown[][]).flatMap((envelope) => envelope[0] as Array<{alert: {kind: string; id: string; title: string}}>).map(({alert}) => [alert.kind, alert.id, alert.title]);
  assert.deepEqual(alerts(), [["raised", "open-too-long:fridge-door", "Fridge door open"]]);
  assert.deepEqual(after.statuses.at(-1), {fill: "yellow", shape: "dot", text: "open: alert raised"});
  const closing = await receive<unknown[]>(after, {payload: false});
  assert.deepEqual((closing[0]![0] as Array<{alert: {kind: string; id: string}}>).map(({alert}) => [alert.kind, alert.id]), [["cleared", "open-too-long:fridge-door"]]);
  for (let i = 0; i < 2; i += 1) await receive(after, {payload: "ajar"});
  assert.equal(after.warnings.filter((warning) => /a contact must be/.test(String(warning))).length, 1);
  const bedtime = new policies.Constructor({id: "window-bedtime", name: "Window", minutes: 60, atBedtime: true});
  t.after(() => close(bedtime));
  assert.match(String(bedtime.errors.at(-1)), /At bedtime needs a house schedule/);
});

test("an Apollo R PRO-1 through a broker: its entities, a retained baseline while online, and nothing published", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-esphome", broker);
  const sensor = new (runtime(registerApolloRPro1).Constructor)({id: "kitchen-sensor", device: "kitchen-sensor", broker: "broker-esphome"});
  t.after(() => close(sensor));
  assert.deepEqual(sensor.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), [
    "homeassistant/+/kitchen-sensor/+/config",
    "kitchen-sensor/binary_sensor/ld2412_moving_target/state", "kitchen-sensor/binary_sensor/ld2412_presence/state",
    "kitchen-sensor/binary_sensor/ld2450_moving_target/state", "kitchen-sensor/binary_sensor/ld2450_presence/state",
    "kitchen-sensor/binary_sensor/moving_target/state", "kitchen-sensor/binary_sensor/presence/state",
    "kitchen-sensor/sensor/ltr390_light/state", "kitchen-sensor/status"]);
  broker.connect();
  // The broker hands over the retained states, then the status.
  for (const [entity, value] of [["presence", "ON"], ["ld2412_presence", "OFF"], ["moving_target", "OFF"], ["ld2412_moving_target", "OFF"]]) {
    broker.deliver(`kitchen-sensor/binary_sensor/${entity}/state`, value!, true);
  }
  broker.deliver("kitchen-sensor/sensor/ltr390_light/state", "6.3", true);
  broker.deliver("kitchen-sensor/status", "online", true);
  const outputs = (sensor.sent as Array<Array<Array<Record<string, unknown>> | null>>).flatMap(([occupancy]) => occupancy ?? []);
  assert.deepEqual(outputs, [{source: "presence", payload: true, baseline: true}, {source: "motion", payload: false, baseline: true}]);
  assert.deepEqual(broker.published, []);
  const lonely = new (runtime(registerApolloRPro1).Constructor)({id: "esphome-lonely", device: "x"});
  t.after(() => close(lonely));
  assert.match(String(lonely.errors[0]), /choose its MQTT broker/);
  // The Everything Presence One: its own entities.
  const office = new (runtime(registerEverythingPresenceOne).Constructor)({id: "office-sensor", device: "office-sensor", broker: "broker-esphome"});
  t.after(() => close(office));
  assert.deepEqual([...broker.subscriptions.keys()].filter((topic) => topic.startsWith("office-sensor/")).sort(), [
    "office-sensor/binary_sensor/mmwave/state", "office-sensor/binary_sensor/pir/state", "office-sensor/sensor/illuminance/state", "office-sensor/status"]);
  // Its discovery names a renamed radar entity: the node subscribes to it, and its readings pass.
  office.sent.length = 0;
  broker.deliver("homeassistant/binary_sensor/office-sensor/radar/config",
    JSON.stringify({name: "Radar", dev_cla: "occupancy", stat_t: "office-sensor/binary_sensor/radar/state", dev: {mdl: "Everything Presence One"}}), true);
  assert.ok(broker.subscriptions.has("office-sensor/binary_sensor/radar/state"));
  broker.deliver("office-sensor/status", "online", true);
  broker.deliver("office-sensor/binary_sensor/radar/state", "ON");
  const radar = (office.sent as Array<Array<Array<Record<string, unknown>> | null>>).flatMap(([occupancy]) => occupancy ?? []);
  assert.deepEqual(radar, [{source: "presence", payload: true}]);
  assert.match((office.statuses.at(-1) as {text: string}).text, /discovered/);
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

test("a zigbee2mqtt power node through a broker reads its plug on connect, and a scene ends on its power", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-power", broker);
  const meter = new (runtime(registerZ2mPower).Constructor)({id: "study-power", baseTopic: "z2m", friendlyName: "study/socket", broker: "broker-power"});
  const scene = new (runtime(registerScene).Constructor)({id: "scene-power", name: "Study", safetyHours: 0, lights: "[]", endBelowWatts: 20, endBelowSeconds: 0});
  for (const node of [meter, scene]) t.after(() => close(node));
  assert.deepEqual([meter.errors, scene.errors], [[], []]);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["z2m/study/socket", "z2m/study/socket/availability"]);
  broker.connect();
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]), [["z2m/study/socket/get", "{\"power\":\"\"}"]]);
  await receive(scene, {scene: {kind: "start"}});
  // A retained old reading is ignored; the device used, then switched off.
  broker.deliver("z2m/study/socket", "{\"power\":1.1,\"state\":\"ON\"}", true);
  broker.deliver("z2m/study/socket", "{\"power\":150,\"state\":\"ON\"}");
  broker.deliver("z2m/study/socket", "{\"power\":4.5,\"state\":\"ON\"}");
  const readings = (meter.sent as Array<Array<Array<Record<string, unknown>>>>).flatMap(([out]) => out ?? []);
  assert.deepEqual(readings.map(({power}) => (power as {watts: number}).watts), [150, 4.5]);
  for (const msg of readings) await receive(scene, msg);
  assert.equal((scene.context().get("state") as {ended: {by: string}}).ended.by, "power");
  const lonely = new (runtime(registerZ2mPower).Constructor)({id: "power-lonely", friendlyName: "x"});
  t.after(() => close(lonely));
  assert.match(String(lonely.errors[0]), /choose its MQTT broker/);
});

test("the motion policy reads a light's msg.light reading; a device's own report on source light warns once (L4)", async (t) => {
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
  // 7.0 (D7): a device's own report on source "light" is refused visibly, and changes nothing.
  await receive(motion, {source: "occupancy", payload: {occupied: true}});
  await receive(motion, {source: "occupancy", payload: {occupied: false}});
  for (let i = 0; i < 2; i += 1) await receive(motion, {source: "light", payload: {state: "OFF"}});
  assert.ok((motion.context().get("state") as {offTimerDueAt: number | null}).offTimerDueAt !== null, "the timer stands");
  assert.equal(motion.warnings.filter((warning) => /^source "light" with a device's own state report was removed in 7\.0 and isn't acted on: wire the light's msg\.light/.test(String(warning))).length, 1);
  assert.match((motion.statuses.at(-1) as {text: string}).text, / · light payload not used: wire msg\.light$/);
});

test("7.0: global-enabled is refused visibly, and a false it left in global context is ignored and said (D6)", async (t) => {
  const motionRuntime = runtime(registerMotion);
  const motion = new motionRuntime.Constructor({id: "motion-global", area: "", onTargets: "[\"main\"]", offTargets: "[\"main\"]"});
  t.after(() => close(motion));
  await receive(motion, {source: "area-enabled", payload: true});
  assert.deepEqual(motion.warnings, [], "area-enabled is fine");
  await receive(motion, {source: "global-enabled", payload: false});
  await receive(motion, {source: "global-enabled", payload: true});
  assert.equal(motion.warnings.length, 1, "once per deploy");
  assert.match(String(motion.warnings[0]), /^global-enabled was removed in 7\.0 and isn't acted on: send area-enabled/);
  assert.match((motion.statuses.at(-1) as {text: string}).text, / · global-enabled not used: send area-enabled$/);
  assert.equal((motion.context().get("state") as {areaEnabled: boolean}).areaEnabled, true, "nothing changed");
  assert.equal(motion.context().global.get("MOTION_ENABLED_STATE"), true, "and nothing written");
  // A false left by 6.x: ignored, and said as the node starts.
  motion.context().global.set("MOTION_ENABLED_STATE", false);
  const leftover = new motionRuntime.Constructor({id: "motion-leftover", area: "", onTargets: "[\"main\"]", offTargets: "[\"main\"]"});
  t.after(() => close(leftover));
  assert.equal(leftover.warnings.filter((warning) => /^A false left in global context by global-enabled \(MOTION_ENABLED_STATE\) is ignored since 7\.0/.test(String(warning))).length, 1);
  await receive(leftover, {source: "illuminance", payload: 10});
  const sent = await receive<SendEnvelope>(leftover, {source: "occupancy", payload: {occupied: true}});
  assert.ok(sent.some((envelope) => envelope[0]), "motion still lights the room");
  assert.match((leftover.statuses.at(-1) as {text: string}).text, / · global-enabled false ignored: send area-enabled$/);
  motion.context().global.set("MOTION_ENABLED_STATE", true);
});

test("7.0: occupancy fusion refuses a device's own report as the payload visibly: not acted on, a warning once, a note (D8)", async (t) => {
  const fusion = new (runtime(registerOccupancy).Constructor)({id: "fusion-device", area: "", presenceMode: "none"});
  t.after(() => close(fusion));
  assert.deepEqual(fusion.errors, []);
  await receive(fusion, {source: "motion", payload: true});
  assert.deepEqual(fusion.warnings, [], "true or false: no warning");
  await receive(fusion, {source: "motion", payload: false});
  for (let i = 0; i < 2; i += 1) assert.deepEqual(await receive(fusion, {source: "motion", payload: {occupancy: true}}), [], "not acted on");
  assert.equal((fusion.context().get("state") as {occupied: boolean}).occupied, false);
  assert.equal(fusion.warnings.filter((warning) => /^a device's own report as msg\.payload .* was removed in 7\.0 and isn't acted on: send true or false/.test(String(warning))).length, 1);
  assert.match((fusion.statuses.at(-1) as {text: string}).text, / · device payload not used: send true or false$/);
});

test("7.0: a device node with no Broker is an invalid configuration; a logic node set to publish without one keeps running, publishing nothing, and says so (E1)", async (t) => {
  // A device node, whose whole job is MQTT.
  const cover = new (runtime(registerZ2mCover).Constructor)({id: "cover-no-broker", baseTopic: "z2m", friendlyName: "test-cover"});
  assert.match(String(cover.errors[0]), /^invalid configuration: choose its MQTT broker: 7\.0 requires one for nodes that talk MQTT/);
  const notPublishing = (warning: unknown) => /Publish is on but this node has no Broker, so it publishes nothing/.test(String(warning));
  // A room saved by 6.x that published through its output: no Publish choice saved, which reads as on, and no Broker.
  const room = new (runtime(registerRoom).Constructor)({id: "room-no-broker", area: "test", targets: "[{\"id\":\"main\"}]"});
  t.after(() => close(room));
  assert.deepEqual(room.errors, [], "still valid");
  assert.equal(room.warnings.filter(notPublishing).length, 1, "said once");
  // It still controls its lights.
  for (let i = 0; i < 2; i += 1) {
    const sent = await receive<SendEnvelope>(room, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "wall"}});
    const commands = sent.flatMap((envelope) => (envelope as unknown as Array<Array<{light?: {kind: string; target: string; state: string}}> | null>)[0] ?? []);
    assert.deepEqual(commands.map(({light}) => [light?.kind, light?.target, light?.state]), [["command", "main", "ON"]]);
    assert.ok(sent.every((envelope) => (envelope as unknown[]).length === 2), "no output 1 since 7.0 (renamed)");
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
  const refusedWarning = (warning: unknown) => /a Status node's message isn't used: since 7\.0 a node runs its startup as its Broker connects/.test(String(warning));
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

test("7.0: a room leaves out a light field the contract doesn't name, effects included, visibly: a warning once and a note (L3, D10)", async (t) => {
  const node = new (runtime(registerRoom).Constructor)({id: "room-extras", area: "test", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  for (const effect of ["blink", "okay"]) {
    const sent = await receive<SendEnvelope>(node, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "scene", values: {effect, brightnessPct: 30}}});
    const light = (sent.flatMap((envelope) => (envelope as unknown as Array<Array<{light?: Record<string, unknown>}> | null>)[0] ?? []))[0]?.light;
    assert.deepEqual([light?.state, light?.brightnessPct, light?.extra], ["ON", 30, undefined], "the intent acted on, without the effect");
  }
  const warnings = node.warnings.filter((warning) => /doesn't name \(such as effect, .*\) were removed in 7\.0 and are left out/.test(String(warning)));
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
    ["backlighting", registerBacklighting, {area: "a", maxAttempts: ""}, "max attempts"],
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

test("the theatre contract requires an area: its topics and Home Assistant IDs are built from it", () => {
  for (const [name, register] of [["theatre state contract", registerTheatreStateContract]] as const) {
    for (const area of [undefined, "", "  "]) {
      const node = new (runtime(register).Constructor)(area === undefined ? {} : {area});
      assert.deepEqual(node.statuses.at(-1), {fill: "red", shape: "ring", text: "invalid configuration"}, `${name} ${JSON.stringify(area)}`);
      assert.deepEqual(node.errors.map(String), ["invalid configuration: area is required"], name);
    }
  }
});

test("every other node runs with no area, and reports none instead of a made-up one", async (t) => {
  const backlighting = new (runtime(registerBacklighting).Constructor)({});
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
    publishState: false,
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
  assert.ok([...startup, ...on, ...circadian].every((envelope) => (envelope as unknown[]).length === 2), "two outputs");
  assert.deepEqual(outputs(startup, 0), [{payload: undefined, light: {kind: "observe", target: "main"}}]);
  assert.deepEqual((outputs(on, 0) as Array<{light: {kind: string; target: string; state: string}}>).map(({light}) => [light.kind, light.target, light.state]),
    [["command", "main", "ON"]]);
});

test("publish settings: the area is required only when something named after it is published", async (t) => {
  const room = runtime(registerRoom).Constructor;
  const targets = "[{\"id\":\"main\"}]";
  // A saved flow from before the settings: both count as on, so it needs an area.
  for (const settings of [{}, {publishState: true, discovery: false}, {publishState: false, discovery: true}]) {
    const node = new room({targets, ...settings});
    assert.deepEqual(node.errors.map(String), ["invalid configuration: area is required"], JSON.stringify(settings));
  }
  const quiet = new room({targets, publishState: false, discovery: false});
  t.after(() => close(quiet));
  assert.deepEqual(quiet.errors, []);
  const legacyBroker = withBroker({targets, area: "hall"});
  const legacy = new room(legacyBroker.config);
  t.after(() => close(legacy));
  legacyBroker.broker.connect();
  assert.ok(mqttOut(legacyBroker.broker).some((message) => message.topic === "homeassistant/switch/hall_circadian_lighting/config"),
    "an older saved flow keeps publishing discovery");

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

test("publish settings: null and a missing field mean on; only false means off", async (t) => {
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
  assert.equal(await discoveryOf({publishState: null, discovery: null}), "published", "null (the editor's not-set) is on");
  assert.equal(await discoveryOf({}), "published", "an old flow without the fields is on");
  assert.equal(await discoveryOf({publishState: true, discovery: false}), "cleared", "false (what onadd sets) is off");
  assert.equal(await discoveryOf({publishState: true, discovery: "false"}), "cleared");
  // An empty string is not "not set": it's an invalid configuration.
  const emptied = new room(withBroker({targets, area: "hall", publishState: "", discovery: ""}).config);
  assert.deepEqual(emptied.errors.map(String), ["invalid configuration: publish state must be on or off"]);
});

test("an emptied JSON or text setting is an invalid configuration that names the setting", () => {
  const cases: Array<[string, NodeInitializer, Record<string, unknown>, string]> = [
    ["receiver", registerAvr, {sources: ""}, "sources must be valid JSON"],
    ["source", registerSource, {sources: "{broken"}, "sources must be valid JSON"],
    ["activity lighting", registerActivityLighting, {profiles: "{\"off\":{\"targets\":[],\"values\":{}}}", owner: ""}, "owner is required"],
    ["room", registerRoom, {targets: "", publishState: false, discovery: false}, "targets must be valid JSON"],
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

test("the display's projector fallback reads \"true\" as on", async (t) => {
  const node = new (runtime(registerDisplay).Constructor)({...displayConfig, projectorPowerFallback: "true"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  assert.equal(normaliseDisplayConfig({projectorPowerFallback: "true"}).projectorPowerFallback, true);
  assert.equal(normaliseDisplayConfig({projectorPowerFallback: "false"}).projectorPowerFallback, false);
  assert.throws(() => normaliseDisplayConfig({projectorPowerFallback: "maybe"}), /projector power fallback must be on or off/);
});

test("discovery basics: the room checks a publishing area and uses its discovery prefix", async (t) => {
  const room = runtime(registerRoom).Constructor;
  const targets = "[{\"id\":\"main\"}]";
  for (const settings of [{publishState: true, discovery: false}, {publishState: false, discovery: true}]) {
    const node = new room({targets, area: "!!!", ...settings});
    assert.deepEqual(node.errors.map(String), ["invalid configuration: area must contain a letter or digit"], JSON.stringify(settings));
  }
  const contract = new (runtime(registerTheatreStateContract).Constructor)({area: "!!!", activities: "[\"off\"]"});
  assert.deepEqual(contract.errors.map(String), ["invalid configuration: area must contain a letter or digit"]);
  const emptiedPrefix = new room(withBroker({targets, area: "hall", discoveryPrefix: " "}).config);
  assert.deepEqual(emptiedPrefix.errors.map(String), ["invalid configuration: discovery prefix is required"]);

  // A room that publishes nothing may use any label.
  const quiet = new room({targets, area: "Living Room", publishState: false, discovery: false});
  t.after(() => close(quiet));
  assert.deepEqual(quiet.errors, []);

  const {config, broker} = withBroker({targets, area: "hall", discoveryPrefix: "ha", publishState: true, discovery: true});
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
  assert.deepEqual(await publishedOnClose(registerRoom, {targets, area: "hall", publishState: true, discovery: true}),
    [{topic: "home/hall/lighting/availability", payload: "offline", retain: true}]);
  assert.deepEqual(await publishedOnClose(registerTheatreStateContract, {area: "den", activities: "[\"off\"]", discovery: false}),
    [{topic: "home/den/theatre/availability", payload: "offline", retain: true}]);
  const quiet = new (runtime(registerRoom).Constructor)({targets, area: "hall", publishState: false, discovery: false});
  const sentBefore = quiet.sent.length;
  await close(quiet);
  assert.deepEqual(quiet.sent.slice(sentBefore), [], "a room that publishes nothing sends nothing");
});

test("availability: a node redeployed on its own is available again without a startup message", async (t) => {
  const online = (broker: ReturnType<typeof fakeBroker>, from: number) =>
    mqttOut(broker, from).filter(({topic, payload}) => topic.endsWith("/availability") && payload === "online");
  const targets = "[{\"id\":\"main\"}]";
  for (const [register, settings, topic] of [
    [registerRoom, {targets, area: "hall", publishState: true, discovery: true}, "home/hall/lighting/availability"],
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
    const {config, broker} = withBroker({targets, area: "hall", publishState: true, discovery: true, ...settings});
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

// The circadian entries a room published before 6.0, cleared at its every
// start: not a test of what it clears after a change.
const PRE_6_CIRCADIAN = /(circadian_lighting|_sleep|_wake_time|_bed_time)\/config$/;

test("ID schemes: after an area change, a node clears the retained topics it no longer publishes", async (t) => {
  const targets = "[{\"id\":\"main\"}]";
  const topicsCleared = async (idScheme: string | null) => {
    const room = runtime(registerRoom, {}, STORE).Constructor;
    const {config, broker} = withBroker({id: "r1", targets, publishState: true, discovery: true, idScheme});
    const cleared = (from: number) => mqttOut(broker, from)
      .filter(({topic, payload}) => payload === "" && !PRE_6_CIRCADIAN.test(topic)).map(({topic, payload}) => [topic, payload]);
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
  const {config, broker} = withBroker({targets, area: "hall", publishState: true, discovery: true});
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
  const quiet = withBroker({id: "off", targets, area: "hall", publishState: true, discovery: false});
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
  const {config, broker} = withBroker({id: "r5", idScheme: "node", targets, publishState: true, discovery: true});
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
    // The circadian entries it published before 6.0, cleared at every start.
    ["homeassistant/switch/nrha_r5_circadian_lighting/config", ""],
    ["homeassistant/switch/nrha_r5_sleep/config", ""],
    ["homeassistant/time/nrha_r5_wake_time/config", ""],
    ["homeassistant/time/nrha_r5_bed_time/config", ""],
    ["homeassistant/sensor/nrha_r5_main_control/config", "entry"],
    ["home/den/lighting/availability", "online"],
    ["home/den/lighting/main/control", "entry"]
  ]);
  // A startup message then clears nothing more.
  from = broker.published.length;
  await receive(renamed, {lighting: {kind: "startup"}});
  assert.deepEqual(mqttOut(broker, from).filter(({topic, payload}) => payload === "" && !PRE_6_CIRCADIAN.test(topic)), [], "settled: no clears");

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
  const {config: roomConfig, broker} = withBroker({id: "r1", idScheme: "node", targets, area: "hall", publishState: true, discovery: true});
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
    ["home/hall/lighting/availability", "", true],
    ["home/hall/lighting/main/control", "", true]
  ]);
  // A room whose record was saved before 6.0 lists the circadian state topics as its own. The circadian lighting
  // policy publishes them now, so deleting the room never clears them.
  const upgraded = new roomRuntime.Constructor({...roomConfig, id: "r1b"});
  upgraded.context().set("retainedTopics", ["home/hall/circadian/state", "home/hall/sleep/state", "home/hall/wake-time/state", "home/hall/bed-time/state"]);
  const rebuilt = new roomRuntime.Constructor({...roomConfig, id: "r1b"});
  roomRuntime.flowNodeIds.delete("r1b");
  const upgradedCleared = (await stopped(rebuilt, broker, true)).map(({topic}) => topic);
  assert.deepEqual(upgradedCleared.filter((topic) => /\/(circadian|sleep|wake-time|bed-time)\/state$/.test(topic)), []);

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
  const {config, broker} = withBroker({id: "r2", targets, area: "hall", publishState: true, discovery: false});
  const publishing = new room(config);
  broker.connect();
  await close(publishing);
  assert.deepEqual(mqttOut(broker).at(-1), {topic: "home/hall/lighting/availability", payload: "offline", retain: true});
  const from = broker.published.length;
  const quiet = new room({...config, publishState: false});
  t.after(() => close(quiet));
  await receive(quiet, {lighting: {kind: "startup"}});
  assert.deepEqual(mqttOut(broker, from), []);
  assert.deepEqual(quiet.sent, []);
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

  const noArea = new occupancyRuntime.Constructor(withBroker({id: "o2", publishState: true}).config);
  assert.deepEqual(noArea.errors.map(String), ["invalid configuration: area is required"]);

  const {config, broker} = withBroker({id: "o3", area: "Den", publishState: true, discovery: true});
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
  const stateOnly = new occupancyRuntime.Constructor({...config, discovery: false});
  t.after(() => close(stateOnly));
  await settle();
  assert.deepEqual(mqttOut(broker, from)[0], {topic: "homeassistant/binary_sensor/nrha_o3_occupancy/config", payload: "", retain: true});
});

test("occupancy publishing: deleting the node clears its entity; disabling it only goes offline", async () => {
  const occupancyRuntime = runtime(registerOccupancy);
  const {config, broker} = withBroker({id: "o9", area: "den", publishState: true, discovery: true});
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

test("a publishing node clears the discovery entries it no longer publishes, with no record of them", async (t) => {
  // No record, as after a redeploy or restart without a context store: the
  // node publishes state with discovery switched off.
  const {config, broker} = withBroker({id: "m9", area: "den", onTargets: "[\"main\"]", publishState: true, discovery: false});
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
  const {config, broker} = withBroker({area: "den", onTargets: "[\"main\"]", publishState: true, idScheme: "area"});
  broker.connect();
  const a = new motionRuntime.Constructor({...config, id: "ma", discovery: true});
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

test("motion publishing: an enable switch and a vacancy delay, set from MQTT; off unless switched on", async (t) => {
  const motionRuntime = runtime(registerMotion);
  const quiet = new motionRuntime.Constructor({id: "m0", area: "den", onTargets: "[\"main\"]"});
  t.after(() => close(quiet));
  motionRuntime.events.emit("flows:started");
  assert.deepEqual(quiet.sent, [], "nothing published");

  const {config, broker} = withBroker({id: "m1", area: "den", onTargets: "[\"main\"]", defaultDelaySeconds: 120, publishState: true, discovery: true});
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
  const {config: base, broker} = withBroker({id: "m5", area: "hall", onTargets: "[\"main\"]", publishState: true, discovery: true});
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

test("a new theatre contract with discovery needs only a base topic and a display name", async (t) => {
  const contract = runtime(registerTheatreStateContract).Constructor;
  const node = new contract(withBroker({id: "c8", idScheme: "node", displayName: "Media Room", baseTopic: "media/theatre", activities: "[\"off\"]", discovery: true}).config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const saved = new contract({id: "c9", displayName: "Media Room", baseTopic: "media/theatre", activities: "[\"off\"]", discovery: true});
  assert.deepEqual(saved.errors.map(String), ["invalid configuration: area is required"], "a contract saved before node IDs still needs one");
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

test("house schedule: a redeploy without a context store goes back to its settings; with one, keeps a runtime change", () => {
  for (const [store, wakeTime] of [[{}, "07:00"], [STORE, "06:15"]] as const) {
    const houseRuntime = runtime(registerHouse, {}, store);
    const config = {id: "house-redeploy", name: "house", wakeTime: "07:00", bedTime: "23:00"};
    const before = new houseRuntime.Constructor(config) as RuntimeNode & SharedSchedule;
    before.change({kind: "schedule", wakeTime: "06:15"});
    assert.equal(before.schedule().wakeTime, "06:15");
    // Redeployed: closed (Node-RED then deletes its context unless a store
    // is configured) and built again with the same settings.
    before.emit("close", false, () => {});
    before.closeContext?.();
    const after = new houseRuntime.Constructor(config) as RuntimeNode & SharedSchedule;
    assert.equal(after.schedule().wakeTime, wakeTime, store === STORE ? "with a store" : "without a store");
  }
});

test("home location: a config node with the sun for its place; with no place, or one out of range, invalid and naming it", () => {
  const location = new (runtime(registerHomeLocation).Constructor)({id: "home-location", latitude: "51.5", longitude: -0.12}) as RuntimeNode & HomeLocation;
  assert.deepEqual(location.errors, []);
  assert.deepEqual(location.place(), {latitude: 51.5, longitude: -0.12});
  const noon = location.sun(Date.parse("2026-06-21T12:00:00Z"));
  assert.ok(Math.abs(noon.elevation - 61.93) < 0.05 && Math.abs(noon.azimuth - 178.88) < 0.05, JSON.stringify(noon));
  const day = location.day({year: 2026, month: 12, day: 21});
  assert.equal(new Date(day.sunset!).toISOString().slice(0, 16), "2026-12-21T15:53");
  // Its own copy: a caller can't move the home.
  location.place().latitude = 0;
  assert.equal(location.place().latitude, 51.5);
  for (const [config, named] of [
    [{}, /latitude must be a number from -90 to 90 degrees/],
    [{latitude: "", longitude: "1"}, /latitude must be a number/],
    [{latitude: "91", longitude: "0"}, /latitude must be a number from -90 to 90/],
    [{latitude: "51.5", longitude: "west"}, /longitude must be a number from -180 to 180/],
    [{latitude: "51.5", longitude: "200"}, /longitude must be a number from -180 to 180/]
  ] as const) {
    const invalid = new (runtime(registerHomeLocation).Constructor)({id: "home-location-invalid", ...config});
    assert.match(String(invalid.errors.at(-1)), named, JSON.stringify(config));
    assert.equal((invalid as Partial<HomeLocation>).sun, undefined);
  }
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

// A home location, London, as a policy finds its config node.
function londonLocation(id: string) {
  const location = new (runtime(registerHomeLocation).Constructor)({id, latitude: "51.5", longitude: "-0.12"});
  assert.deepEqual(location.errors, []);
  return id;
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
    [{source: "enabled", payload: "yes"}, "enabled not true or false"]
  ] as const) {
    assert.deepEqual(await receive(node, msg), []);
    assert.ok(node.warnings.some((warning) => String(warning).length > 0), note);
    assert.match((node.statuses.at(-1) as {text?: string}).text ?? "", new RegExp(note, "i"), note);
  }
  assert.equal(node.warnings.length, 4);
  await receive(node, {payload: "open"});
  assert.equal(node.warnings.length, 4, "once per deploy");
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

test("house schedule: circadian lighting policies using it follow it, at the flow start and at every change, and stop when they close", async (t) => {
  const house = new (runtime(registerHouse).Constructor)({id: "house1", name: "house", wakeTime: "07:00", bedTime: "23:00"}) as RuntimeNode & SharedSchedule;
  assert.deepEqual(house.errors, []);
  // With a context store, as reading a closed node's state and redeploying
  // it with its saved state need one.
  const policies = runtime(registerCircadian, {}, STORE);
  const {config: brokerConfig, broker} = withBroker({});
  const policy = (id: string) => {
    const node = new policies.Constructor({...brokerConfig, id, area: id, publishState: true, discovery: true, wakeTime: "08:00", bedTime: "22:00", houseSchedule: "house1"});
    t.after(() => close(node));
    return node;
  };
  const [hall, study] = [policy("hall"), policy("study")];
  const schedule = (node: RuntimeNode) => (node.context().get("state") as {schedule?: unknown} | undefined)?.schedule;
  // The house's times as the flows start, never waiting on MQTT (#287).
  policies.events.emit("flows:started");
  broker.connect();
  assert.deepEqual([schedule(hall), schedule(study)], [{wakeTime: "07:00", bedTime: "23:00"}, {wakeTime: "07:00", bedTime: "23:00"}],
    "the house's times, not their own");

  house.change({kind: "schedule", bedTime: "22:30"});
  assert.deepEqual([schedule(hall), schedule(study)], [{wakeTime: "07:00", bedTime: "22:30"}, {wakeTime: "07:00", bedTime: "22:30"}]);
  // Following the house, it has no time entities and reads no time set topics of its own.
  let from = broker.published.length;
  await receive<SendEnvelope>(hall, {lighting: {kind: "startup"}});
  const published = mqttOut(broker, from).filter(({payload}) => payload !== "").map(({topic}) => topic);
  assert.ok(!published.some((topic) => /wake|bed/.test(topic)), published.join());
  assert.ok(!broker.subscriptions.has("home/hall/wake-time/set"));
  broker.deliver("home/hall/wake-time/set", "05:00:00");
  assert.deepEqual(schedule(hall), {wakeTime: "07:00", bedTime: "22:30"});

  await close(study);
  house.change({kind: "schedule", wakeTime: "06:00"});
  assert.deepEqual([schedule(hall), schedule(study)], [{wakeTime: "06:00", bedTime: "22:30"}, {wakeTime: "07:00", bedTime: "22:30"}],
    "a closed policy no longer listens");

  // Redeployed with no schedule (or its schedule deleted): its own times, not the house's last ones, even where
  // its own time matches the house's.
  from = broker.published.length;
  const own = new policies.Constructor({...brokerConfig, id: "study", area: "study", publishState: true, discovery: true, wakeTime: "08:00", bedTime: "23:00", houseSchedule: ""});
  t.after(() => close(own));
  // Its deploy starts the flows again; its start runs then, not on the connect (#287).
  policies.events.emit("flows:started");
  await settle();
  assert.deepEqual(schedule(own), {wakeTime: "08:00", bedTime: "23:00"});
  assert.ok(mqttOut(broker, from).some(({topic, payload}) => topic === "home/study/wake-time/state" && payload === "08:00:00"));
});

test("house schedule: a circadian lighting policy whose schedule is missing keeps its own times and says so", async (t) => {
  const policies = runtime(registerCircadian);
  const {config, broker} = withBroker({id: "orphan", area: "orphan", publishState: true, discovery: true, wakeTime: "08:00", bedTime: "22:00", houseSchedule: "deleted-schedule"});
  const node = new policies.Constructor(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  broker.connect();
  assert.match(String((node.statuses.at(-1) as {text: string}).text), /schedule missing: own times$/);
  // Its own time set topics, as it publishes.
  broker.deliver("home/orphan/wake-time/set", "05:00:00");
  assert.equal((node.context().get("state") as {schedule: {wakeTime: string}}).schedule.wakeTime, "05:00");
});

test("house schedule MQTT node: publishes the schedule for Home Assistant and changes it from its set topics", async (t) => {
  const house = new (runtime(registerHouse).Constructor)({id: "house2", name: "hall", wakeTime: "07:00", bedTime: "23:00"}) as RuntimeNode & SharedSchedule;
  const mqttRuntime = runtime(registerHouseMqtt);
  const {config, broker} = withBroker({id: "house-mqtt", schedule: "house2", discovery: true, idScheme: "node"});
  const node = new mqttRuntime.Constructor(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  broker.connect();
  const announced = mqttOut(broker).map(({topic}) => topic);
  assert.ok(announced.includes("homeassistant/time/nrha_house2_wake_time/config"), "named after the schedule: " + announced.join());
  assert.ok(announced.includes("home/hall/schedule/wake-time/state"), announced.join());

  const from = broker.published.length;
  house.change({kind: "schedule", bedTime: "22:30"});
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]),
    [["home/hall/schedule/wake-time/state", "07:00:00"], ["home/hall/schedule/bed-time/state", "22:30:00"]]);
  assert.deepEqual(node.sent, [], "its output quiet");
  broker.deliver("home/hall/schedule/wake-time/set", "06:15:00");
  assert.equal(house.schedule().wakeTime, "06:15");
  await receive(node, {lighting: {kind: "schedule", wakeTime: "06:45"}});
  assert.equal(house.schedule().wakeTime, "06:45");
  broker.deliver("home/hall/schedule/wake-time/set", "soon");
  assert.equal(traces(node).at(-1)?.reason, "not-a-time");

  const orphan = new mqttRuntime.Constructor(withBroker({id: "house-mqtt2", schedule: "deleted-schedule"}).config);
  assert.deepEqual(orphan.errors.map(String), ["invalid configuration: the house schedule is missing"]);
});

test("one flows:started listener however many nodes wait: no MaxListenersExceededWarning past ten", async () => {
  const warnings: Error[] = [];
  const onWarning = (warning: Error) => warnings.push(warning);
  process.on("warning", onWarning);
  try {
    const events = new EventEmitter();
    const runs = Array(12).fill(0);
    const stops = runs.map((_, i) => onFlowsStarted(events as never, () => { runs[i] += 1; }, () => {}));
    assert.equal(events.listenerCount("flows:started"), 1);
    events.emit("flows:started");
    assert.deepEqual(runs, Array(12).fill(1));
    // One stopped before the flows start again never runs.
    stops[0]!();
    events.emit("flows:started");
    assert.deepEqual(runs, [1, ...Array(11).fill(2)]);
    // Warnings are emitted on the next tick.
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(warnings.filter(({name}) => name === "MaxListenersExceededWarning"), []);
  } finally {
    process.off("warning", onWarning);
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

test("motion node: a pause names its owner and shows as paused", async (t) => {
  const node = new (runtime(registerMotion).Constructor)({onTargets: "[\"main\"]"});
  t.after(() => close(node));
  await receive(node, {source: "pause", payload: true, owner: "blind"});
  assert.deepEqual((node.context().get("state") as {pausedBy: Array<{owner: string}>}).pausedBy.map(({owner}) => owner), ["blind"]);
  assert.match(String((node.statuses.at(-1) as {text: string}).text), /^paused/);
  await receive(node, {source: "pause", payload: false, owner: "blind"});
  assert.match(String((node.statuses.at(-1) as {text: string}).text), /^enabled/);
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

test("cover node: a group's request it declines is answered with why, and only coverRequestId is read", async (t) => {
  const node = new (runtime(registerCover).Constructor)({id: "c-answer", coverType: "open-close"});
  t.after(() => close(node));
  const declined = await receive<SendEnvelope>(node, {payload: 40, coverRequestId: "group-1:left"});
  const theatre = (declined[0]?.[1] as {theatre?: {requestId: string; status: string; failure: {reason: string}}} | undefined)?.theatre;
  assert.deepEqual([theatre?.requestId, theatre?.status, theatre?.failure.reason], ["group-1:left", "failed", "position-not-supported"]);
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
  const unnamed = new coverRuntime.Constructor(withBroker({id: "cover-unnamed", area: "bedroom", publishState: true}).config);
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
  const {config, broker} = withBroker({id: "cover-ha", area: "bedroom", topicName: "left", publishState: true, discovery: true, idScheme: "node"});
  const node = new coverRuntime.Constructor(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  coverRuntime.events.emit("flows:started");
  assert.equal(quiet.sent.length, 0, "off unless switched on");
  broker.connect();
  assert.deepEqual(mqttOut(broker).map(({topic}) => topic), ["homeassistant/cover/nrha_cover-ha_cover_left/config", "home/bedroom/cover/left/availability"]);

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
  // And a position from Home Assistant.
  sentFrom = node.sent.length;
  broker.deliver("home/bedroom/cover/left/position/set", "40");
  assert.ok(commandsSince(sentFrom).some((command) => command?.position === 40));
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

test("room node: lighting values in Zigbee2MQTT's units (removed in 6.0) are left out, with one warning", async (t) => {
  const targets = "[{\"id\":\"main\"}]";
  const node = new (runtime(registerRoom).Constructor)({id: "removed-units", targets, area: "", publishState: false, discovery: false});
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
  // Zigbee2MQTT's own units never reach the light, and one warning however often.
  assert.deepEqual(await send({brightness: 64, color_temp: 400}), [{state: "ON", transitionSeconds: 1}]);
  await send({brightness: 64});
  assert.equal(node.warnings.length, 1);
  assert.match(String(node.warnings[0]), /removed in 6\.0.*brightnessPct .* colorTempKelvin/);
  // Beside the new fields: the new ones apply, the old ones are left out.
  assert.deepEqual(await send({brightness: 10, brightnessPct: 50}), [{state: "ON", brightnessPct: 50, transitionSeconds: 1}]);
  // An unusable new value is left out with its own warning.
  await send({colorTempKelvin: 0});
  assert.equal(node.warnings.length, 2);
  assert.match(String(node.warnings[1]), /left out/);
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

test("shelly switch node: reads the device's configuration once the flows start, then passes a detached switch's flips to the switch policy", async (t) => {
  const switchRuntime = runtime(registerShellySwitch);
  const {config, broker} = withBroker({id: "w1", topicPrefix: "shellyplus1-test", channel: "0"});
  const node = new switchRuntime.Constructor(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  switchRuntime.events.emit("flows:started");
  broker.connect();
  const asked = broker.published;
  assert.deepEqual(asked.map(({topic}) => topic), ["shellyplus1-test/rpc", "shellyplus1-test/command"]);
  const request = JSON.parse(asked[0]!.payload) as {id: number; src: string};
  broker.deliver(`${request.src}/rpc`, JSON.stringify({id: request.id, result: {"switch:0": {in_mode: "detached"}, "input:0": {type: "switch"}}}));
  assert.equal((node.statuses.at(-1) as {text?: string}).text, "detached, switch input");
  const sentFrom = node.sent.length;
  broker.deliver("shellyplus1-test/events/rpc", JSON.stringify({method: "NotifyStatus", params: {"input:0": {id: 0, state: true}}}));
  const toPolicy = (node.sent[sentFrom] as SendEnvelope | undefined)?.[0] as Array<{source?: string; payload?: {state: boolean}}> | undefined;
  assert.deepEqual(toPolicy?.map(({source, payload}) => [source, payload?.state]), [["switch", true]]);
  // Detached: a relay command is never sent.
  assert.deepEqual(await receive(node, {switchCommand: {power: "off"}}), []);
  // No device prefix: invalid configuration, not a guess.
  // (It never started, so there is nothing to close.)
  const unset = new (runtime(registerShellySwitch).Constructor)(withBroker({id: "w2"}).config);
  assert.equal((unset.statuses.at(-1) as {text?: string}).text, "invalid configuration");
});

test("circadian node: a style once the flows start and every interval, with its discovery after the old room entries are cleared, in one batch", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "setInterval", "Date"], now: new Date("2026-06-21T12:00:00").getTime()});
  type Out = Array<{lighting?: Record<string, unknown>} | Array<{topic: string; payload: string}> | null>;
  // Two rooms in the flows: one with this area (saved before 6.0, so still invalid), one elsewhere.
  const circadianRuntime = runtime(registerCircadian, {}, {flows: [
    {id: "room-den", type: "home-room-lighting-controller", area: "Den", idScheme: "node", wakeTime: "07:00"},
    {id: "room-hall", type: "home-room-lighting-controller", area: "hall", idScheme: "node"}
  ]});
  const {config: settings, broker} = withBroker({id: "c1", area: "den", publishState: true, discovery: true, refreshSeconds: 60});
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
  // No delay: the old entries are cleared in the same batch, before its own.
  const config = published().filter(({topic}) => topic.endsWith("/config"));
  assert.deepEqual(config.slice(0, 8).map(({topic, payload}) => [topic, payload]), [
    ["homeassistant/switch/den_circadian_lighting/config", ""],
    ["homeassistant/switch/den_sleep/config", ""],
    ["homeassistant/time/den_wake_time/config", ""],
    ["homeassistant/time/den_bed_time/config", ""],
    ["homeassistant/switch/nrha_room-den_circadian_lighting/config", ""],
    ["homeassistant/switch/nrha_room-den_sleep/config", ""],
    ["homeassistant/time/nrha_room-den_wake_time/config", ""],
    ["homeassistant/time/nrha_room-den_bed_time/config", ""]
  ], "the room in this area, migrated or not; not the hall's");
  assert.equal(config.slice(8).length, 4);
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
  // Its daytime style, at its default 100 % and 6500 K (#242).
  const daytime = off.map((out) => (out[0] as {lighting?: {values: {brightnessPct: number; colorTempKelvin: number}}} | null)?.lighting?.values).filter((v) => v !== undefined);
  assert.deepEqual(daytime.map((values) => [values!.brightnessPct, Math.round(values!.colorTempKelvin)]), [[100, 6500]]);
  assert.ok(published(from).some(({topic, payload}) => topic === "home/den/circadian/state" && payload === "OFF"));
  assert.deepEqual(node.statuses.at(-1), {fill: "grey", shape: "dot", text: "off"});

  // A flow's "on" is refused, visibly.
  await receive(node, {lighting: {kind: "circadian", enabled: "on"}});
  assert.match(String(node.warnings.at(-1)), /circadian's enabled takes only true or false: "on" was refused/);
  assert.deepEqual(node.statuses.at(-1), {fill: "yellow", shape: "ring", text: "refused circadian \"on\": send true or false"});

  // On again: rooms take back what a person set.
  const on = await receive<Out>(node, {lighting: {kind: "circadian", enabled: true}});
  assert.equal((on[0]![0] as {lighting: {takeBack?: boolean}}).lighting.takeBack, true);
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

test("a room and a zigbee2mqtt light node, wired as in the examples: commands, readings, availability shown, readings passed on", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  // One Broker for both, as in the examples.
  const {config: shared, broker} = withBroker({});
  const room = new (runtime(registerRoom).Constructor)({...shared, id: "room-l", targets: "[{\"id\":\"main\"}]", area: "hall", publishState: true, discovery: false});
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
  const room = new (runtime(registerRoom).Constructor)({id: "room-2", targets: "[{\"id\":\"main\"},{\"id\":\"side\"}]", area: "hall", publishState: false, discovery: false});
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

test("scene node: on and off from a flow and from Home Assistant, its switch, its status, and a deleted scene lets go", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const sceneRuntime = runtime(registerScene, {}, STORE);
  const {config, broker} = withBroker({id: "scene-ex", name: "Exercise mode", area: "lounge", safetyHours: 4, publishState: true, discovery: true, idScheme: "node",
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
  assert.deepEqual(mqttOut(broker, from), [{topic: "home/lounge/scene/exercise_mode/state", payload: "ON", retain: true}]);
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
  assert.ok(mqttOut(broker, from).some(({topic, payload}) => topic === "home/lounge/scene/exercise_mode/state" && payload === "ON"));

  // Deleted while on: it lets go.
  const before = after.sent.length;
  sceneRuntime.flowNodeIds.delete("scene-ex");
  await new Promise<void>((resolve) => after.emit("close", true, resolve));
  const gone = after.sent.slice(before);
  assert.deepEqual(port(gone, 0).map(({lighting}) => lighting), [{kind: "release", area: "lounge", owner: "scene:Exercise mode", targets: ["main", "tv"], source: "scene"}]);
  assert.deepEqual(port(gone, 1), [{source: "pause", payload: false, owner: "scene:Exercise mode"}]);
});

test("the deadline timer: one timer to a deadline, a far one waited for in steps, told how late it fired, stopped on close", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: Date.UTC(2026, 0, 1)});
  const fired: number[] = [];
  let timer: DeadlineTimer | undefined;
  const holder: NodeInitializer = (RED) => {
    RED.nodes.registerType("test-deadline", function (this: Node, config: NodeDef) {
      RED.nodes.createNode(this, config);
      timer = deadlineTimer(this, (late) => fired.push(late));
    });
  };
  const node = new (runtime(holder).Constructor)({id: "deadline-holder"});
  // Forty days off: past setTimeout's 24.8 days, so it steps, then fires on time.
  const day = 86_400_000;
  timer!.at(Date.now() + 40 * day);
  t.mock.timers.tick(30 * day);
  assert.deepEqual(fired, []);
  t.mock.timers.tick(10 * day);
  assert.deepEqual(fired, [0]);
  // A new deadline replaces the old; null waits for nothing.
  timer!.at(Date.now() + 1000);
  timer!.at(Date.now() + 5000);
  t.mock.timers.tick(1000);
  assert.deepEqual(fired, [0]);
  t.mock.timers.tick(4000);
  assert.deepEqual(fired, [0, 0]);
  timer!.at(Date.now() + 1000);
  timer!.at(null);
  t.mock.timers.tick(2000);
  assert.deepEqual(fired, [0, 0]);
  // Asleep past it: told how late.
  timer!.at(Date.now() + 1000);
  t.mock.timers.setTime(Date.now() + 61_000);
  t.mock.timers.tick(1);
  assert.deepEqual(fired, [0, 0, 60_001]);
  // Closed: a deadline set before or after never fires.
  timer!.at(Date.now() + 1000);
  await close(node);
  timer!.at(Date.now() + 500);
  t.mock.timers.tick(5000);
  assert.equal(fired.length, 3);
});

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

test("scene node: an end trigger from the flow names what ended it; anything else is refused, traced and said (#331)", async (t) => {
  const node = new (runtime(registerScene).Constructor)({id: "scene-bath", name: "Bath", safetyHours: 0, lights: "[{\"area\":\"bathroom\",\"target\":\"main\",\"state\":\"ON\",\"brightnessPct\":30}]"});
  t.after(() => close(node));
  await receive(node, {scene: {kind: "start"}});
  assert.equal((node.statuses.at(-1) as {text: string}).text, "on");
  assert.deepEqual(await receive(node, {payload: "ON"}), [], "not a scene message");
  assert.equal(traces(node).at(-1)?.reason, "not-a-scene-message");
  await receive(node, {payload: "ON"});
  assert.equal(node.warnings.filter((warning) => /a scene takes msg\.scene/.test(String(warning))).length, 1, "said once per deploy");
  await receive(node, {scene: {kind: "end", by: "lights switched off"}});
  assert.equal((node.statuses.at(-1) as {text: string}).text, "off · ended by lights switched off · input not understood");
});

test("scene node: settings it can't use are an invalid configuration naming them", () => {
  const Scene = runtime(registerScene).Constructor;
  for (const [settings, message] of [
    [{name: ""}, /name is required/],
    [{name: "Bath", lights: "[{\"area\":\"bathroom\",\"target\":\"main\"}]"}, /state must be ON or OFF/],
    [{name: "Bath", lights: "[{\"target\":\"main\",\"state\":\"ON\"}]"}, /needs an area/],
    [{name: "Bath", safetyHours: -2}, /safety timer/],
    [{name: "Bath", publishState: true}, /area/]
  ] as const) {
    const node = new Scene({id: "bad-scene", ...settings});
    assert.match(String(node.errors[0]), message, JSON.stringify(settings));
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
  // As at the startup message: the circadian entities it published before 6.0 cleared, its own, then every control state.
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload === "" ? "" : "set"]), [
    ["homeassistant/switch/nrha_room-broker_circadian_lighting/config", ""],
    ["homeassistant/switch/nrha_room-broker_sleep/config", ""],
    ["homeassistant/time/nrha_room-broker_wake_time/config", ""],
    ["homeassistant/time/nrha_room-broker_bed_time/config", ""],
    ["homeassistant/sensor/nrha_room-broker_main_control/config", "set"],
    ["home/hall/lighting/availability", "set"],
    ["home/hall/lighting/main/control", "set"]
  ]);
  assert.ok(!node.statuses.some((status) => String((status as {text?: string}).text).includes("connected")), "the broker never sets the room's status");
  assert.deepEqual([...broker.subscriptions.keys()], ["homeassistant/status"]);

  // A person's change: the control state goes to the broker; the light's command on output 1.
  broker.published.length = 0;
  const changed = await receive<Envelope>(node, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 30}}});
  assert.deepEqual(changed.map((envelope) => (envelope as Envelope).length), [2], "no publications output since 7.0");
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]),
    [["home/hall/lighting/main/control", "{\"state\":\"manual\",\"owner\":null}"]]);

  // Home Assistant restarted: everything again, with the current state.
  broker.published.length = 0;
  broker.deliver("homeassistant/status", "online");
  assert.deepEqual(broker.published.at(-1)?.payload, "{\"state\":\"manual\",\"owner\":null}");

  // A Status node from before, still wired: not acted on, and said.
  assert.deepEqual(await receive(node, {status: {fill: "green", shape: "dot", text: "node-red:common.status.connected", source: {id: "o", type: "mqtt out", name: ""}}}), []);
  assert.equal(traces(node).at(-1)?.reason, "status-node");
  assert.match(String(node.warnings.at(-1)), /a Status node's message isn't used: since 7\.0 a node runs its startup as its Broker connects/);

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
  ["cover controller", 3], ["AVR controller", 2], ["theatre state contract", 1], ["scene", 2]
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
      assert.match(String(node.warnings.at(-1)), /sent by wire isn't acted on since 7\.0/, label);
    }
    const connected = {status: {fill: "green", shape: "dot", text: "node-red:common.status.connected", source: {id: "out-1", type: "mqtt out", name: ""}}};
    assert.deepEqual(await receive(node, connected), [], label);
    assert.equal(traces(node).at(-1)?.reason, "status-node", label);
    assert.match(String(node.warnings.at(-1)), /a Status node's message isn't used: since 7\.0/, label);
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
    const warnings = node.warnings.filter((warning) => /sent by wire isn't acted on since 7\.0: send .+ instead, or let its Broker read the topic/.test(String(warning)));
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
  assert.match(String(contract.warnings.at(-1)), /sent by wire isn't acted on since 7\.0: send msg\.theatre = \{kind: "request", requestId, activity\} instead/);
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


test("shelly switch node with a Target: the room's commands switch its relay, readings go back on output 3, other lights' commands are ignored silently", async (t) => {
  type Envelope = Array<Array<Record<string, unknown>> | Record<string, unknown> | null>;
  const {config, broker} = withBroker({id: "w-light", topicPrefix: "shellyplus1-test", channel: "0", mode: "detached", target: "hall"});
  const node = new (runtime(registerShellySwitch).Constructor)(config);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  broker.connect();
  const port = (sent: unknown[], index: number) => sent.flatMap((envelope) => {
    const out = (envelope as Envelope)[index];
    return out === null || out === undefined ? [] : Array.isArray(out) ? out : [out];
  });
  assert.deepEqual(await receive(node, {light: {kind: "command", target: "lamp", state: "ON", source: "wall", id: "1"}}), [], "another light's");
  const from = broker.published.length;
  await receive<Envelope>(node, {light: {kind: "command", target: "hall", state: "ON", source: "wall", id: "2"}});
  assert.deepEqual(mqttOut(broker, from).map(({topic, payload}) => [topic, payload]), [["shellyplus1-test/command/switch:0", "on"]]);
  const sentFrom = node.sent.length;
  broker.deliver("shellyplus1-test/status/switch:0", JSON.stringify({id: 0, output: true, source: "MQTT"}));
  const report = node.sent.slice(sentFrom);
  assert.deepEqual(port(report, 1).map(({light}) => [(light as {kind: string}).kind, (light as {on: boolean}).on]), [["observed", true]]);
  assert.deepEqual(port(report, 0), [], "nothing for the switch policy");
  assert.deepEqual(node.errors, []);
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
  assert.equal(wire.node.warnings.filter((warning) => /sent by wire isn't acted on since 7\.0/.test(String(warning))).length, 1, `${row.label}: warned`);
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

// 7.0's renames: each module's new type, and its name before 7.0.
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

test("7.0's renames: each of the 22 registers its new type first, then its name before 7.0, with the same credentials", () => {
  assert.equal(RENAMES.length, 22);
  for (const [register, newType, oldType] of RENAMES) {
    const registered: Array<[string, unknown]> = [];
    register({nodes: {registerType: (name: string, _ctor: unknown, options?: unknown) => registered.push([name, options])},
      settings: {}, log: {error() {}}, events: new EventEmitter()} as unknown as Parameters<NodeInitializer>[0]);
    assert.deepEqual(registered.map(([name]) => name), [newType, oldType], newType);
    assert.deepEqual(registered[1]![1], registered[0]![1], `${oldType}: the same credentials`);
  }
});

test("7.0's renames: a node of its old type runs the same, says once it was renamed, and keeps its 6.x ports", async (t) => {
  const timeless = (value: unknown) => JSON.parse(JSON.stringify(value).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<time>"));
  // The same node twice, as its new type and its old, each with its own broker; `act` gives each the same input.
  const both = async (register: NodeInitializer, oldType: string, config: Record<string, unknown>,
    act: (node: RuntimeNode, broker: ReturnType<typeof fakeBroker>) => Promise<void>) => {
    const sent: unknown[][] = [];
    for (const type of [undefined, oldType]) {
      const {config: withId, broker} = withBroker({...config, id: `${config.id}-${type ? "old" : "new"}`});
      const node = new (runtime(register, {}, type ? {type} : {}).Constructor)(withId);
      t.after(() => close(node));
      assert.deepEqual(node.errors, [], oldType);
      broker.connect();
      await settle();
      const renamed = node.warnings.filter((warning) => /^renamed in 7\.0 to /.test(String(warning))).length;
      assert.equal(renamed, type ? 1 : 0, `${oldType}: ${type ? "the old type says once it was renamed" : "the new type says nothing"}`);
      node.sent.length = 0;
      await act(node, broker);
      sent.push(timeless(node.sent));
    }
    return sent as [unknown[], unknown[]];
  };
  // The six that dropped their first port: the old type's sends are the new type's with a quiet port 1 before them.
  const shifted = async (...args: Parameters<typeof both>) => {
    const [now, before] = await both(...args);
    assert.ok(now.length > 0, `${args[1]}: sends something`);
    assert.deepEqual(before, now.map((envelope) => [null, ...(envelope as unknown[])]), args[1]);
  };
  const viaInput = (msg: Record<string, unknown>) => async (node: RuntimeNode) => {
    const sent = await receive<unknown>(node, structuredClone(msg));
    node.sent.push(...sent);
  };
  const viaBroker = (topic: string, payload: string) => async (_node: RuntimeNode, broker: ReturnType<typeof fakeBroker>) => broker.deliver(topic, payload);
  await shifted(registerRoom, "home-room-lighting-controller", {id: "r8", area: "test", targets: "[{\"id\":\"main\"}]", homeAssistant: "off"},
    viaInput({lighting: {kind: "intent", targets: ["main"], state: "ON", source: "wall"}}));
  await shifted(registerZ2mLight, "home-z2m-light", {id: "l8", target: "main", baseTopic: "z2m", friendlyName: "hall"},
    viaInput({light: {kind: "command", target: "main", state: "ON", source: "wall", id: "1"}}));
  await shifted(registerZ2mCover, "home-z2m-cover", {id: "c8", baseTopic: "z2m", friendlyName: "blind"},
    viaBroker("z2m/blind", JSON.stringify({position: 30, state: "OPEN"})));
  await shifted(registerShellyCover, "home-shelly-cover", {id: "sc8", topicPrefix: "shellyplus2pm-test", channel: "0"},
    viaBroker("shellyplus2pm-test/status/cover:0", JSON.stringify({id: 0, state: "stopped", current_pos: 30, pos_control: true})));
  await shifted(registerShellySwitch, "home-shelly-switch", {id: "ss8", topicPrefix: "shellyplus1-test", channel: "0", mode: "detached", target: "main"},
    viaInput({light: {kind: "command", target: "main", state: "ON", source: "wall", id: "1"}}));
  await shifted(registerDisplay, "home-display-mode-controller", {id: "d8", ...displayConfig}, viaInput({display: {kind: "startup"}}));
  // The others keep their ports: the same sends.
  const [now, before] = await both(registerMotion, "home-motion-lighting-policy", {id: "m8", ...motionConfig},
    viaInput({source: "occupancy", payload: {occupied: true}}));
  assert.deepEqual(before, now);
});
