"use strict";

// Device nodes through a fake Broker: zigbee2mqtt sensors, buttons, power and
// groups, the shelly switch, and the Apollo R PRO-1.

import assert from "node:assert/strict";
import test from "node:test";
import registerOccupancy from "../nodes/occupancy-fusion";
import registerZ2mLight from "../nodes/z2m-light";
import registerShellySwitch from "../nodes/shelly-switch";
import registerZ2mButton from "../nodes/z2m-button";
import registerZ2mSensor from "../nodes/z2m-sensor";
import registerZ2mPower from "../nodes/z2m-power";
import registerZ2mHeating from "../nodes/z2m-heating";
import registerZ2mNetworkHealth from "../nodes/z2m-network-health";
import registerApolloRPro1 from "../nodes/apollo-r-pro-1";
import registerEverythingPresenceOne from "../nodes/everything-presence-one";
import registerScene from "../nodes/scene";
import {fakeBroker} from "./helpers/fake-broker";
import {RuntimeNode, SendEnvelope, builtNodes, runtime, receive, close, withBroker, mqttOut, settle} from "./helpers/node-runtime";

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

test("a zigbee2mqtt group follows its availability topic as a light does (#449): offline shown and passed on, online again; none, nothing assumed", async (t) => {
  const Light = runtime(registerZ2mLight).Constructor;
  const {config, broker} = withBroker({id: "group-availability", target: "main", baseTopic: "z2m", friendlyName: "kitchen/light/group", group: true});
  const group = new Light(config);
  t.after(() => close(group));
  assert.ok(broker.subscriptions.has("z2m/kitchen/light/group/availability"));
  broker.connect();
  await settle();
  const availability = () => (group.sent as SendEnvelope[]).flatMap((envelope) => [envelope[0]].flat().filter(Boolean))
    .map((message) => (message as {light: {kind: string; online?: boolean}}).light).filter(({kind}) => kind === "availability").map(({online}) => online);
  broker.deliver("z2m/kitchen/light/group", "{\"state\":\"ON\"}");
  broker.deliver("z2m/kitchen/light/group/availability", "{\"state\":\"offline\"}");
  assert.deepEqual(availability(), [false]);
  assert.deepEqual(group.statuses.at(-1), {fill: "grey", shape: "ring", text: "offline"});
  broker.deliver("z2m/kitchen/light/group/availability", "{\"state\":\"online\"}");
  assert.deepEqual(availability(), [false, true]);
  assert.equal((group.statuses.at(-1) as {text: string}).text, "on");
  // A group whose availability Zigbee2MQTT doesn't publish: reports and status as before, never offline.
  const quiet = withBroker({id: "group-no-availability", target: "main", baseTopic: "z2m", friendlyName: "hall", group: true});
  const hall = new Light(quiet.config);
  t.after(() => close(hall));
  quiet.broker.connect();
  await settle();
  quiet.broker.deliver("z2m/hall", "{\"state\":\"OFF\"}");
  assert.deepEqual((hall.sent as SendEnvelope[]).flatMap((envelope) => [envelope[0]].flat().filter(Boolean))
    .map((message) => (message as {light: {kind: string}}).light.kind), ["observed"]);
  assert.equal((hall.statuses.at(-1) as {text: string}).text, "off");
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

test("zigbee2mqtt heating through a broker: it reads the receiver on connect, sends heat and water readings apart, shows how often it reports, and never sets", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-heating", broker);
  const receiver = new (runtime(registerZ2mHeating).Constructor)({id: "boiler", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-heating"});
  t.after(() => close(receiver));
  assert.deepEqual(receiver.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["z2m/boiler/receiver", "z2m/boiler/receiver/availability", "z2m/bridge/devices"]);
  broker.connect();
  // Zigbee2MQTT's retained device list: a two-channel receiver.
  const climate = (endpoint: string) => ({type: "climate", endpoint, features: ["local_temperature", "occupied_heating_setpoint", "system_mode", "running_state"]
    .map((name) => ({name, property: `${name}_${endpoint}`, access: name === "local_temperature" || name === "running_state" ? 5 : 7}))});
  broker.deliver("z2m/bridge/devices", JSON.stringify([{friendly_name: "boiler/receiver", ieee_address: "0xfake000000000001",
    definition: {exposes: [climate("heat"), climate("water")]}}]), true);
  assert.deepEqual(broker.published.map(({topic}) => topic), ["z2m/boiler/receiver/get"]);
  assert.deepEqual(Object.keys(JSON.parse(broker.published[0]!.payload)).sort(), ["local_temperature_heat", "local_temperature_water", "occupied_heating_setpoint_heat",
    "occupied_heating_setpoint_water", "running_state_heat", "running_state_water", "system_mode_heat", "system_mode_water"]);
  // Its answer, then reports five and then twenty minutes apart.
  const outputs = () => (receiver.sent as Array<Array<Array<{payload: unknown; heating: {kind: string; channel: string; running?: boolean; temperatureC?: number; online?: boolean}}> | null>>);
  broker.deliver("z2m/boiler/receiver", JSON.stringify({local_temperature_heat: 19.5, occupied_heating_setpoint_heat: 20, system_mode_heat: "heat",
    running_state_heat: "heat", system_mode_water: "auto", running_state_water: "idle"}));
  t.mock.timers.setTime(new Date(2026, 11, 20, 12, 5).getTime());
  broker.deliver("z2m/boiler/receiver", JSON.stringify({local_temperature_heat: 19.8, running_state_heat: "heat"}));
  t.mock.timers.setTime(new Date(2026, 11, 20, 12, 25).getTime());
  broker.deliver("z2m/boiler/receiver", JSON.stringify({running_state_water: "heat"}));
  const heat = outputs().flatMap((envelope) => envelope[0] ?? []).map(({payload, heating}) => [payload, heating.channel, heating.temperatureC]);
  const water = outputs().flatMap((envelope) => envelope[1] ?? []).map(({payload, heating}) => [payload, heating.channel]);
  assert.deepEqual(heat, [[true, "heat", 19.5], [true, "heat", 19.8]]);
  assert.deepEqual(water, [[false, "water"], [true, "water"]]);
  assert.deepEqual(receiver.statuses.at(-1), {fill: "yellow", shape: "dot", text: "heat on 19.8°C → 20°C · water on · last 12:25 · typical 13m, longest 20m"});
  // Availability on both outputs.
  receiver.sent.length = 0;
  broker.deliver("z2m/boiler/receiver/availability", JSON.stringify({state: "offline"}));
  assert.deepEqual(outputs().map((envelope) => envelope.map((port) => port?.map(({heating}) => [heating.channel, heating.online]))), [[[["heat", false]], [["water", false]]]]);
  // A reconnect reads again. Nothing it ever publishes is a set: only gets.
  broker.disconnect();
  broker.connect();
  broker.deliver("z2m/bridge/devices", JSON.stringify([{friendly_name: "boiler/receiver", definition: {exposes: [climate("heat")]}}]), true);
  // The reads on each connect (its schedule reads aside: they're reads too, checked below).
  assert.equal(broker.published.filter(({payload}) => !String(payload).includes("weekly_schedule")).length, 2);
  assert.ok(broker.published.every(({topic}) => topic === "z2m/boiler/receiver/get"), JSON.stringify(broker.published.map(({topic}) => topic)));
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
  // A message by wire: refused, said once.
  for (let i = 0; i < 2; i += 1) await receive(receiver, {payload: "on"});
  assert.equal(receiver.warnings.filter((warning) => /takes only requests on its input/.test(String(warning))).length, 1);
  const nameless = new (runtime(registerZ2mHeating).Constructor)({id: "heating-nameless", broker: "broker-heating"});
  t.after(() => close(nameless));
  assert.match(String(nameless.errors[0]), /friendly name is required/);
});

test("zigbee2mqtt heating deployed onto a connected broker whose topics another node holds still reads, and knows it's online", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-heating-late", broker);
  broker.retain("z2m/bridge/devices", JSON.stringify([{friendly_name: "boiler/receiver", ieee_address: "0xfake000000000001", power_source: "Mains (single phase)",
    definition: {exposes: [{type: "climate", endpoint: "heat", features: [{name: "running_state", property: "running_state_heat", access: 5}]}]}}]));
  broker.retain("z2m/boiler/receiver/availability", JSON.stringify({state: "online"}));
  // The network health node already holds the device list and the receiver's availability.
  const health = new (runtime(registerZ2mNetworkHealth).Constructor)({id: "health-late", baseTopic: "z2m", broker: "broker-heating-late"});
  t.after(() => close(health));
  broker.connect();
  await settle();
  assert.ok(broker.subscriptions.has("z2m/boiler/receiver/availability"));
  // Then the heating node is deployed.
  const receiver = new (runtime(registerZ2mHeating).Constructor)({id: "boiler-late", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-heating-late"});
  t.after(() => close(receiver));
  assert.deepEqual(receiver.errors, []);
  await settle();
  assert.deepEqual(broker.published.map(({topic, payload}) => [topic, payload]), [["z2m/boiler/receiver/get", JSON.stringify({running_state_heat: ""})]]);
  assert.equal((receiver.context().get("state") as {online: boolean | null}).online, true);
});
