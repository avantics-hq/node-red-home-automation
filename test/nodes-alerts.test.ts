"use strict";

// The alert nodes through the fake runtime: network health, device health,
// the alert hub, open too long, appliance finished, leak and ntfy.

import assert from "node:assert/strict";
import {resolve} from "node:path";
import test from "node:test";
import registerCoverComfort from "../nodes/cover-comfort-policy";
import registerZ2mSensor from "../nodes/z2m-sensor";
import registerZ2mNetworkHealth from "../nodes/z2m-network-health";
import registerDeviceHealthPolicy from "../nodes/device-health-policy";
import registerAlertHub from "../nodes/alert-hub";
import registerOpenTooLong from "../nodes/open-too-long";
import registerApplianceFinished from "../nodes/appliance-finished";
import registerLeak from "../nodes/leak";
import registerNtfy from "../nodes/ntfy";
import {refusal} from "../lib/bounded-trace";
import {fakeBroker} from "./helpers/fake-broker";
import {STORE, builtNodes, runtime, receive, close, withBroker, mqttOut, settle, stopped, londonLocation} from "./helpers/node-runtime";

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

test("the device health policy at a restart: what it raised is judged again, so an exclusion clears a stale alert no reading would", async (t) => {
  const policies = runtime(registerDeviceHealthPolicy, {}, STORE);
  const reading = {topic: "office/light/lamp", payload: false, health: {kind: "device", id: "zigbee:0xfake0000000000ff", ieee: "0xfake0000000000ff",
    name: "office/light/lamp", batteryPowered: true, online: false, battery: null, batteryLow: null, observedAt: new Date().toISOString()}};
  const before = new policies.Constructor({id: "device-health-restart", area: ""});
  assert.deepEqual(before.errors, []);
  const raised = await receive<Array<Array<{topic: string; payload: string; alert: {kind: string; id: string}}>>>(before, reading);
  assert.deepEqual(raised.flatMap((envelope) => envelope[0]!).map(({alert}) => [alert.kind, alert.id]), [["raised", "zigbee:0xfake0000000000ff/offline"]]);
  await close(before);
  // Restarted with an exclusion added: the lamp stays offline too long to send
  // a reading, so the deploy itself must clear what it raised for it.
  const after = new policies.Constructor({id: "device-health-restart", area: "", filter: "exclude", devices: "office/light/lamp"});
  t.after(() => close(after));
  policies.events.emit("flows:started");
  const cleared = (after.sent as Array<Array<{topic: string; payload: string; alert: {kind: string; message: string}}>>).flatMap((envelope) => envelope[0]!);
  assert.deepEqual(cleared.map(({topic, payload, alert}) => [topic, payload, alert.kind, alert.message]),
    [["zigbee:0xfake0000000000ff/offline", "cleared", "cleared", "office/light/lamp is no longer watched"]]);
  assert.deepEqual(after.statuses.at(-1), {fill: "green", shape: "dot", text: "no alerts"});
  assert.deepEqual(after.errors, []);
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
