// Loads the packed package in an embedded Node-RED runtime and checks that
// every node type in package.json registered, then deploys each packaged
// example flow and checks that every node in it is created. No HTTP server is
// started.
//
// Usage: node scripts/node-red-smoke.mjs <dir>
// <dir> holds node-red and the packed package in node_modules and is used as
// the Node-RED userDir.
import {createRequire} from "node:module";
import {EventEmitter} from "node:events";
import {readdirSync, readFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";

const userDir = resolve(process.argv[2] || "");
if (!process.argv[2]) throw new Error("usage: node scripts/node-red-smoke.mjs <dir>");

const require = createRequire(resolve(userDir, "package.json"));
const RED = require("node-red");
const packageName = "@avantics/node-red-home-automation";
const manifest = JSON.parse(readFileSync(require.resolve(`${packageName}/package.json`), "utf8"));
const expected = Object.keys(manifest["node-red"].nodes).sort();
// The exports map exposes only package.json, so a deep import into dist/
// fails. Node-RED reads package.json and loads each node by file path, which
// the map doesn't affect, as the rest of this smoke shows.
const deepImport = (() => {
  try {
    require.resolve(`${packageName}/dist/lib/room-controller.js`);
    return "resolved";
  } catch (error) {
    return error.code;
  }
})();

RED.init(undefined, {
  userDir,
  flowFile: "smoke-flows.json",
  httpAdminRoot: false,
  httpNodeRoot: false,
  disableEditor: true,
  credentialSecret: "smoke-test-only",
  logging: {console: {level: "warn"}}
});

let failure = null;
try {
  await RED.start();
  const module = RED.runtime.nodes.getModuleInfo
    ? await RED.runtime.nodes.getModuleInfo({module: packageName})
    : null;
  const sets = module ? Object.values(module.nodes) : [];
  const errors = sets.filter((set) => set.err).map((set) => `${set.name}: ${set.err}`);
  // A type counts only when its set is enabled without error and the runtime
  // has a constructor for it.
  const registered = sets
    .filter((set) => set.enabled && !set.err)
    .flatMap((set) => set.types)
    .filter((type) => typeof RED.nodes.getType(type) === "function")
    .sort();
  console.log(JSON.stringify({
    nodeRed: RED.version(),
    node: process.version,
    module: module ? `${module.name}@${module.version}` : null,
    registered: registered.length,
    expected: expected.length,
    errors,
    deepImport
  }, null, 2));
  // Every node set in the manifest loads, and registers a type the runtime can construct.
  const missing = expected.filter((name) => {
    const set = sets.find((entry) => entry.name === name);
    return !set || !set.enabled || set.err || !set.types.some((type) => typeof RED.nodes.getType(type) === "function");
  });
  if (errors.length || missing.length) failure = `missing: ${missing.join(", ") || "none"}; errors: ${errors.length}`;
  if (!failure && deepImport !== "ERR_PACKAGE_PATH_NOT_EXPORTED") failure = `a deep import into dist/ gave ${deepImport}, not ERR_PACKAGE_PATH_NOT_EXPORTED`;
  if (!failure) failure = await checkExamples();
  if (!failure) failure = await checkBrokerRequired();
  if (!failure) failure = await checkBrokerLink();
  if (!failure) failure = await checkLinkCall();
  if (!failure) failure = await checkRequestCall();
  if (!failure) failure = await checkRoutineReport();
} catch (error) {
  failure = error instanceof Error ? error.message : String(error);
} finally {
  await RED.stop().catch(() => {});
}

// Deploys each example flow on its own tab. A node the runtime could not
// create, or an unexpected "invalid configuration" status, fails the smoke.
// Every adapter uses that one badge text for a configuration it cannot use
// (test/nodes-publishing.test.ts checks it).
// The display controller and the sony bravia and broadlink ir nodes need
// device hosts, the theatre state contract an area (it names topics and
// Home Assistant entities after it), and the ntfy sender a topic; the examples
// leave them for the user to fill in.
async function checkExamples() {
  const expectedInvalid = new Set(["home-theatre-display-controller", "home-device-sony-bravia", "home-device-broadlink-ir", "home-device-denon-avr", "home-theatre-state-contract", "home-alerts-ntfy"]);
  const examplesDir = join(dirname(require.resolve(`${packageName}/package.json`)), "examples");
  const statuses = new Map();
  RED.events.on("node-status", (event) => statuses.set(event.id, event.status));
  // A node's warning that a setting or wiring is on its way out (a
  // deprecation, a Broker 7.0 requires, a renamed type): an example must
  // show the current way, so none may say one.
  const outgoing = [];
  const handler = new EventEmitter();
  handler.on("log", (entry) => {
    if (entry.level === RED.log.WARN && entry.id && /deprecated|7\.0|renamed/i.test(String(entry.msg))) outgoing.push(entry);
  });
  RED.log.addHandler(handler);
  const problems = [];
  for (const file of readdirSync(examplesDir).filter((name) => name.endsWith(".json")).sort()) {
    // The example's broker never connects (no network here): its nodes
    // register with it, and it drops what they publish.
    const flow = JSON.parse(readFileSync(join(examplesDir, file), "utf8"))
      .map((node) => (node.type === "mqtt-broker" ? {...node, autoConnect: false} : node));
    const tab = {id: "smoke0example0tab", type: "tab", label: file};
    statuses.clear();
    outgoing.length = 0;
    // Config nodes have no tab.
    await RED.runtime.flows.setFlows({flows: {flows: [tab, ...flow.map((node) => (node.type === "mqtt-broker" ? node : {...node, z: tab.id}))]}, deploymentType: "full"});
    await new Promise((done) => setTimeout(done, 200));
    // Each inject fired once, so what it sends is what the example teaches:
    // none of it may be a shape on its way out.
    for (const inject of flow.filter((node) => node.type === "inject")) RED.nodes.getNode(inject.id)?.receive({});
    await new Promise((done) => setTimeout(done, 300));
    const notCreated = flow.filter((node) => !RED.nodes.getNode(node.id)).map((node) => node.type);
    const invalid = flow.filter((node) => statuses.get(node.id)?.text === "invalid configuration").map((node) => node.type);
    const ids = new Set(flow.map((node) => node.id));
    const warned = outgoing.filter((entry) => ids.has(entry.id)).map((entry) => `${entry.type}: ${entry.msg}`);
    console.log(JSON.stringify({example: file, nodes: flow.length, notCreated, invalidConfiguration: invalid, outgoingWarnings: warned}));
    if (warned.length) problems.push(`${file}: warns of something on its way out: ${warned.join(" | ")}`);
    if (notCreated.length) problems.push(`${file}: not created: ${notCreated.join(", ")}`);
    const unexpected = invalid.filter((type) => !expectedInvalid.has(type));
    if (unexpected.length) problems.push(`${file}: invalid configuration: ${unexpected.join(", ")}`);
  }
  return problems.length ? problems.join("; ") : null;
}

// Since 7.0 a node that talks MQTT does so only through its Broker. A device
// node without one is an invalid configuration; a room set to publish
// without one keeps controlling its lights, publishing nothing, and says so
// on its status (E1).
async function checkBrokerRequired() {
  const tab = {id: "smoke0required0tab", type: "tab", label: "broker required"};
  const room = {id: "smoke0required0room", type: "home-lighting-room-controller", z: tab.id, name: "", area: "smoke",
    targets: "[{\"id\":\"main\"}]", homeAssistant: "state", broker: "", idScheme: "node", discoveryPrefix: "homeassistant", initialTransitionSeconds: 1,
    wires: [[], []]};
  const light = {id: "smoke0required0light", type: "home-device-z2m-light", z: tab.id, name: "", target: "main", baseTopic: "z2m", friendlyName: "smoke",
    broker: "", wires: [[]]};
  const statuses = new Map();
  const listener = (event) => statuses.set(event.id, event.status);
  RED.events.on("node-status", listener);
  try {
    await RED.runtime.flows.setFlows({flows: {flows: [tab, room, light]}, deploymentType: "full"});
    await new Promise((done) => setTimeout(done, 200));
    // The room's status shows its note once it has one to add it to: an intent.
    RED.nodes.getNode(room.id).receive({lighting: {kind: "intent", targets: ["main"], state: "ON", source: "smoke"}});
    await new Promise((done) => setTimeout(done, 200));
    const roomStatus = statuses.get(room.id)?.text;
    const lightStatus = statuses.get(light.id)?.text;
    console.log(JSON.stringify({brokerRequired: {room: roomStatus ?? null, light: lightStatus ?? null}}));
    if (lightStatus !== "invalid configuration") return `a device node without a Broker showed ${JSON.stringify(lightStatus)}, not invalid configuration`;
    if (!String(roomStatus ?? "").endsWith("not publishing: choose a Broker")) return `a room set to publish without a Broker showed ${JSON.stringify(roomStatus)}`;
    return null;
  } finally {
    RED.events.removeListener("node-status", listener);
  }
}

// A room that publishes through its broker (nodes/mqtt-broker-link.ts),
// pinned against this Node-RED's own mqtt-broker node, with no network: the
// broker node never connects (autoConnect off, an .invalid host). The check
// stands in only for its MQTT.js client, and calls the proxy's status as the
// broker node does on a connect (10-mqtt.js setStatusConnected). It checks
// that the room registers a proxy (so its own status stays its own), stores
// its subscription with the broker node, publishes through it once connected,
// announces again when Home Assistant comes back, and deregisters and clears
// when deleted.
async function checkBrokerLink() {
  const tab = {id: "smoke0link0tab", type: "tab", label: "broker link"};
  const brokerNode = {id: "smoke0link0broker", type: "mqtt-broker", name: "", broker: "broker.invalid", port: "1883", clientid: "", autoConnect: false,
    usetls: false, protocolVersion: "4", keepalive: "60", cleansession: true};
  const room = {id: "smoke0link0room", type: "home-lighting-room-controller", z: tab.id, name: "", area: "smoke", targets: "[{\"id\":\"main\"}]",
    homeAssistant: "discovery", broker: brokerNode.id, idScheme: "node", discoveryPrefix: "homeassistant", initialTransitionSeconds: 1, wires: [[], []]};
  const statuses = new Map();
  const listener = (event) => statuses.set(event.id, event.status);
  RED.events.on("node-status", listener);
  const settle = () => new Promise((done) => setTimeout(done, 200));
  const problems = [];
  try {
    await RED.runtime.flows.setFlows({flows: {flows: [tab, brokerNode, room]}, deploymentType: "full"});
    await settle();
    const broker = RED.nodes.getNode(brokerNode.id);
    const proxy = broker.users["smoke0link0room-home-automation"];
    if (!proxy || broker.users[room.id]) problems.push("the room didn't register a proxy of its own");
    const subscription = broker.subscriptions["homeassistant/status"]?.["smoke0link0room-home-automation"];
    if (!subscription) problems.push("the room's Home Assistant status subscription isn't stored with the broker node");
    // Its MQTT.js client, as connected; everything above it is the broker node's own.
    const published = [];
    // end: as the broker node closes, which a later check's deploy does.
    broker.client = {publish: (topic, payload, options, done) => { published.push([topic, String(payload), options.retain === true]); done?.(); },
      on() {}, removeListener() {}, subscribe() {}, unsubscribe() {}, end: (...args) => args.find((arg) => typeof arg === "function")?.()};
    broker.connected = true;
    proxy?.status({fill: "green", shape: "dot", text: "node-red:common.status.connected"});
    await settle();
    const wanted = ["homeassistant/sensor/nrha_smoke0link0room_main_control/config", "home/smoke/lighting/availability", "home/smoke/lighting/main/control"];
    if (!wanted.every((topic) => published.some(([sent, , retain]) => sent === topic && retain))) problems.push(`not announced on connect: ${JSON.stringify(published)}`);
    if (String(statuses.get(room.id)?.text ?? "").includes("connected")) problems.push("the broker's status reached the room");
    const announced = published.length;
    subscription?.callback("homeassistant/status", Buffer.from("online"), {retain: false});
    await settle();
    if (published.length <= announced) problems.push("not announced again when Home Assistant came back");
    // Deleted, with the broker node still running: it clears what it published, and deregisters.
    published.length = 0;
    await RED.runtime.flows.setFlows({flows: {flows: [tab, brokerNode]}, deploymentType: "nodes"});
    await settle();
    if (broker.users["smoke0link0room-home-automation"]) problems.push("the proxy wasn't deregistered");
    if (!published.some(([topic, payload]) => topic === "home/smoke/lighting/availability" && payload === "")) problems.push(`not cleared when deleted: ${JSON.stringify(published)}`);
    broker.connected = false;
    console.log(JSON.stringify({brokerLink: {proxy: Boolean(proxy), announced, problems: problems.length}}));
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  } finally {
    RED.events.removeListener("node-status", listener);
  }
  return problems.length ? `broker link: ${problems.join("; ")}` : null;
}

// A stock link call waits on a controller: link call → link in → the
// controller → its Answers output → a switch passing what carries
// msg._linkSource → link out in return mode. Only the final answer goes on
// the request's own message, so the link call's output gets that one, once,
// with the caller's fields: a scene's, answered at once, and a cover's,
// accepted first and done once the cover reports. A cover redeployed while
// a request is on its way has lost the request's message: its answer goes
// out on a new one, and the link call times out.
async function checkLinkCall() {
  const tab = {id: "smoke0call0tab", type: "tab", label: "link call"};
  const node = (id, type, wires, settings = {}) => ({id, type, z: tab.id, wires, ...settings});
  const route = (name, controller, answersPort, outputs) => {
    const wires = Array.from({length: outputs}, (_, port) => (port === answersPort ? [`smoke0call0${name}0switch`] : []));
    return [
      node(`smoke0call0${name}0call`, "link call", [[`smoke0call0${name}0sink`]], {links: [`smoke0call0${name}0in`], linkType: "static", timeout: "1"}),
      node(`smoke0call0${name}0in`, "link in", [[controller.id]], {links: []}),
      {...controller, z: tab.id, wires},
      node(`smoke0call0${name}0switch`, "switch", [[`smoke0call0${name}0out`]], {property: "_linkSource", propertyType: "msg", rules: [{t: "nnull"}], checkall: "true", outputs: 1}),
      node(`smoke0call0${name}0out`, "link out", [], {mode: "return", links: []}),
      node(`smoke0call0${name}0sink`, "debug", [], {active: false, tosidebar: false, console: false, complete: "true"})
    ];
  };
  const scene = {id: "smoke0call0scene", type: "home-lighting-scene", name: "Smoke", area: "", safetyHours: 0, homeAssistant: "off", broker: "",
    lights: "[{\"area\":\"smoke\",\"target\":\"main\",\"state\":\"ON\"}]"};
  const cover = {id: "smoke0call0cover", type: "home-cover-controller", name: "", area: "", homeAssistant: "off", broker: "", settleMs: 0};
  const returned = new Map();
  RED.hooks.add("onReceive.smokeLinkCall", (event) => {
    const id = event.destination.id;
    if (id.endsWith("0sink")) returned.set(id, [...(returned.get(id) ?? []), event.msg]);
  });
  const timeouts = [];
  const errors = new EventEmitter();
  errors.on("log", (entry) => {
    if (entry.level === RED.log.ERROR && entry.id === "smoke0call0cover0call") timeouts.push(String(entry.msg));
  });
  RED.log.addHandler(errors);
  const settle = () => new Promise((done) => setTimeout(done, 200));
  const problems = [];
  try {
    await RED.runtime.flows.setFlows({flows: {flows: [tab, ...route("scene", scene, 2, 4), ...route("cover", cover, 1, 3)]}, deploymentType: "full"});
    await settle();
    RED.nodes.getNode("smoke0call0scene0call").receive({payload: "go", mine: "scene", scene: {kind: "start", requestId: "smoke-1"}});
    RED.nodes.getNode("smoke0call0cover0call").receive({payload: 40, mine: "cover", coverRequestId: "smoke-2"});
    await settle();
    RED.nodes.getNode(cover.id).receive({cover: {kind: "observed", position: 40, motion: "stopped", observedAt: new Date(Date.now() + 1000).toISOString()}});
    await settle();
    const got = (name) => (returned.get(`smoke0call0${name}0sink`) ?? []).map((msg) => [msg.answer?.requestId, msg.answer?.outcome, msg.mine, "_linkSource" in msg]);
    const scenes = got("scene");
    const covers = got("cover");
    console.log(JSON.stringify({linkCall: {scene: scenes, cover: covers}}));
    if (JSON.stringify(scenes) !== JSON.stringify([["smoke-1", "done", "scene", false]])) problems.push(`the scene's link call returned ${JSON.stringify(scenes)}`);
    if (JSON.stringify(covers) !== JSON.stringify([["smoke-2", "done", "cover", false]])) problems.push(`the cover's link call returned ${JSON.stringify(covers)}`);

    // Redeployed with a request on its way: nothing comes back, and the link call times out.
    const flows = [tab, ...route("scene", scene, 2, 4), ...route("cover", {...cover, name: "redeployed"}, 1, 3)];
    RED.nodes.getNode("smoke0call0cover0call").receive({payload: 70, mine: "lost", coverRequestId: "smoke-3"});
    await settle();
    await RED.runtime.flows.setFlows({flows: {flows}, deploymentType: "nodes"});
    await settle();
    RED.nodes.getNode(cover.id).receive({cover: {kind: "observed", position: 70, motion: "stopped", observedAt: new Date(Date.now() + 2000).toISOString()}});
    await new Promise((done) => setTimeout(done, 1200));
    const afterRedeploy = got("cover").slice(1);
    console.log(JSON.stringify({linkCallRedeployed: {returned: afterRedeploy, errors: timeouts}}));
    if (afterRedeploy.length) problems.push(`after a redeploy the cover's link call returned ${JSON.stringify(afterRedeploy)}`);
    if (!timeouts.includes("timeout")) problems.push(`after a redeploy the cover's link call didn't time out: ${JSON.stringify(timeouts)}`);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  } finally {
    RED.hooks.remove("onReceive.smokeLinkCall");
    RED.log.removeHandler(errors);
  }
  return problems.length ? `link call: ${problems.join("; ")}` : null;
}

// A request node behind a link call: the link call's message, with the
// request set on it, reaches a scene, whose final answer comes back to the
// link call on that same message, named after the message's own ID and the
// node's name, with what the caller put on it still there.
async function checkRequestCall() {
  const tab = {id: "smoke0request0tab", type: "tab", label: "request node"};
  const node = (id, type, wires, settings = {}) => ({id, type, z: tab.id, wires, ...settings});
  const flows = [tab,
    node("smoke0request0call", "link call", [["smoke0request0sink"]], {links: ["smoke0request0in"], linkType: "static", timeout: "1"}),
    node("smoke0request0in", "link in", [["smoke0request0request"]], {links: []}),
    node("smoke0request0request", "home-request", [["smoke0request0scene"]], {name: "Smoke start", controller: "home-lighting-scene", action: "start", args: {}}),
    node("smoke0request0scene", "home-lighting-scene", [[], [], ["smoke0request0switch"], []], {name: "Smoke request", area: "", safetyHours: 0, homeAssistant: "off",
      broker: "", lights: "[{\"area\":\"smoke\",\"target\":\"main\",\"state\":\"ON\"}]"}),
    node("smoke0request0switch", "switch", [["smoke0request0out"]], {property: "_linkSource", propertyType: "msg", rules: [{t: "nnull"}], checkall: "true", outputs: 1}),
    node("smoke0request0out", "link out", [], {mode: "return", links: []}),
    node("smoke0request0sink", "debug", [], {active: false, tosidebar: false, console: false, complete: "true"})];
  const returned = [];
  RED.hooks.add("onReceive.smokeRequest", (event) => { if (event.destination.id === "smoke0request0sink") returned.push(event.msg); });
  const problems = [];
  try {
    await RED.runtime.flows.setFlows({flows: {flows}, deploymentType: "full"});
    await new Promise((done) => setTimeout(done, 200));
    RED.nodes.getNode("smoke0request0call").receive({payload: "go", mine: "kept"});
    await new Promise((done) => setTimeout(done, 300));
    const got = returned.map((msg) => ({requestId: msg.answer?.requestId, outcome: msg.answer?.outcome, mine: msg.mine, msgid: msg._msgid}));
    console.log(JSON.stringify({requestCall: got}));
    const [answer] = got;
    if (got.length !== 1) problems.push(`the link call got ${got.length} messages back`);
    else if (answer.outcome !== "done" || answer.mine !== "kept" || !answer.requestId?.startsWith(`${answer.msgid}.smoke_start.`)) problems.push(`the link call got back ${JSON.stringify(answer)}`);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  } finally {
    RED.hooks.remove("onReceive.smokeRequest");
  }
  return problems.length ? `request node: ${problems.join("; ")}` : null;
}

// A routine with Report answers on, its requests going to a scene and a
// cover, whose answers outputs go through a switch to a link out set to
// return: each final answer comes back to the routine through Node-RED's own
// link out, as to a link call, and its status counts them.
async function checkRoutineReport() {
  const tab = {id: "smoke0report0tab", type: "tab", label: "routine report"};
  const node = (id, type, wires, settings = {}) => ({id, type, z: tab.id, wires, ...settings});
  const flows = [tab,
    node("smoke0report0routine", "home-routine", [["smoke0report0scene"], ["smoke0report0cover"]], {name: "Smoke report", reportAnswers: true, homeAssistant: "off",
      broker: "", area: "", outputs: 2, targets: [{id: "t1", name: "Scene", type: "home-lighting-scene"}, {id: "t2", name: "Cover", type: "home-cover-controller"}],
      requests: [{target: "t1", action: "start", args: {}}, {target: "t2", action: "position", args: {position: 40}}]}),
    node("smoke0report0scene", "home-lighting-scene", [[], [], ["smoke0report0switch"], []], {name: "Smoke report scene", area: "", safetyHours: 0, homeAssistant: "off",
      broker: "", lights: "[{\"area\":\"smoke\",\"target\":\"main\",\"state\":\"ON\"}]"}),
    node("smoke0report0cover", "home-cover-controller", [[], ["smoke0report0switch"], []], {name: "", area: "", homeAssistant: "off", broker: "", settleMs: 0}),
    node("smoke0report0switch", "switch", [["smoke0report0out"]], {property: "_linkSource", propertyType: "msg", rules: [{t: "nnull"}], checkall: "true", outputs: 1}),
    node("smoke0report0out", "link out", [], {mode: "return", links: []})];
  const statuses = [];
  const listener = (event) => { if (event.id === "smoke0report0routine") statuses.push(String(event.status?.text ?? "")); };
  RED.events.on("node-status", listener);
  const settle = () => new Promise((done) => setTimeout(done, 200));
  const problems = [];
  try {
    await RED.runtime.flows.setFlows({flows: {flows}, deploymentType: "full"});
    await settle();
    RED.nodes.getNode("smoke0report0routine").receive({});
    await settle();
    const before = statuses.at(-1) ?? "";
    RED.nodes.getNode("smoke0report0cover").receive({cover: {kind: "observed", position: 40, motion: "stopped", observedAt: new Date(Date.now() + 1000).toISOString()}});
    await settle();
    const after = statuses.at(-1) ?? "";
    console.log(JSON.stringify({routineReport: {before, after}}));
    if (!/· done 1\/2 · 1 sent$/.test(before)) problems.push(`before the cover reported, the routine showed ${JSON.stringify(before)}`);
    if (!/· done 2\/2$/.test(after)) problems.push(`once the cover reported, the routine showed ${JSON.stringify(after)}`);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  } finally {
    RED.events.removeListener("node-status", listener);
  }
  return problems.length ? `routine report: ${problems.join("; ")}` : null;
}

if (failure) {
  console.error(`Node-RED smoke failed: ${failure}`);
  process.exit(1);
}
console.log(`Node-RED smoke passed: ${expected.length} node sets loaded, example flows deployed, a Broker required for device nodes and noted on a room, the broker link pinned, a link call answered, a request node's answer returned, a routine's report returned.`);
process.exit(0);
