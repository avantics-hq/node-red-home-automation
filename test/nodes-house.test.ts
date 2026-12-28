"use strict";

// House-wide nodes: the house schedule and its MQTT node, the home location,
// the time window, and the shared deadline timer.

import registerHeating from "../nodes/heating";
import registerHotWater from "../nodes/hot-water";
import registerZ2mHeating from "../nodes/z2m-heating";
import {heatingRetainedTopics} from "../lib/heating-reporting";
import {restoreCommand} from "../lib/heating-controls";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {resolve} from "node:path";
import test from "node:test";
import type {Node, NodeDef, NodeInitializer} from "node-red";
import {deadlineTimer, type DeadlineTimer} from "../nodes/deadline-timer";
import registerRoom from "../nodes/room-controller";
import registerCircadian from "../nodes/circadian-policy";
import registerHouse from "../nodes/house-schedule";
import registerHomeLocation, {type HomeLocation} from "../nodes/home-location";
import registerZ2mLight from "../nodes/z2m-light";
import registerHouseMqtt from "../nodes/house-schedule-mqtt";
import registerWled from "../nodes/wled";
import registerScene from "../nodes/scene";
import registerTimeWindow from "../nodes/time-window";
import {fakeBroker} from "./helpers/fake-broker";
import {onFlowsStarted} from "../nodes/flows-started";
import type {SharedSchedule} from "../lib/house-schedule";
import {RuntimeNode, SendEnvelope, STORE, builtNodes, runtime, receive, close, withBroker, mqttOut, settle, stopped, traces, wait, londonLocation} from "./helpers/node-runtime";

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

test("a time window at its house schedule's wake time follows each change at once: a change, not a start; nothing before the flows start, nothing once closed", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: new Date(2026, 6, 1, 6, 0).getTime()});
  const house = new (runtime(registerHouse).Constructor)({id: "house-window", name: "house", wakeTime: "07:00", bedTime: "23:00"}) as RuntimeNode & SharedSchedule;
  const windowRuntime = runtime(registerTimeWindow);
  // On start "nothing": a schedule change still sends, as it isn't a start.
  const morning = new windowRuntime.Constructor({id: "morning-window", name: "morning", onKind: "schedule", onScheduleTime: "wake", offTime: "09:00",
    houseSchedule: "house-window", days: "mon,tue,wed,thu,fri,sat,sun", onStart: "nothing"});
  t.after(() => close(morning));
  assert.deepEqual(morning.errors, []);
  const payloads = () => (morning.sent as Array<{payload: unknown}>).map(({payload}) => payload);
  const status = () => (morning.statuses.at(-1) as {text: string} | undefined)?.text;
  // Before the flows start: the times change, nothing is sent.
  house.change({kind: "schedule", wakeTime: "05:30"});
  assert.deepEqual(payloads(), []);
  windowRuntime.events.emit("flows:started");
  assert.deepEqual(payloads(), [], "On start nothing, inside the window");
  assert.equal(status(), "open until 09:00");
  // While open, a wake time that puts now outside: it closes at once.
  house.change({kind: "schedule", wakeTime: "06:30"});
  assert.deepEqual(payloads(), [false]);
  assert.equal(status(), "closed until 06:30");
  // Before its On, the On moves: nothing now, the new time then.
  house.change({kind: "schedule", wakeTime: "06:15"});
  assert.deepEqual(payloads(), [false]);
  t.mock.timers.tick(15 * 60_000);
  assert.deepEqual(payloads(), [false, true]);
  // Open, moved but still inside: nothing; then put now outside and back.
  house.change({kind: "schedule", wakeTime: "06:00"});
  assert.deepEqual(payloads(), [false, true]);
  house.change({kind: "schedule", wakeTime: "08:00"});
  house.change({kind: "schedule", wakeTime: "06:00"});
  assert.deepEqual(payloads(), [false, true, false, true]);
  t.mock.timers.tick(2 * 3_600_000 + 45 * 60_000);
  assert.deepEqual(payloads(), [false, true, false, true, false], "closed at 09:00");
  // The wake time meets the Off: it doesn't open, and says why.
  house.change({kind: "schedule", wakeTime: "09:00"});
  assert.equal(status(), "closed · On and Off meet at 09:00");
  // Closed (redeployed or deleted): it no longer listens, even to a change that would open it.
  await close(morning);
  t.mock.timers.setTime(new Date(2026, 6, 2, 8, 0).getTime());
  house.change({kind: "schedule", wakeTime: "07:00"});
  assert.equal(payloads().length, 5);
});

test("a start-only time window at wake time: a start moved later on a day it has started doesn't start again; moved to before now, before that day's start, starts at once", (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: new Date(2026, 6, 1, 6, 0).getTime()});
  const house = new (runtime(registerHouse).Constructor)({id: "house-start", name: "house", wakeTime: "07:00", bedTime: "23:00"}) as RuntimeNode & SharedSchedule;
  const windowRuntime = runtime(registerTimeWindow);
  const end = new windowRuntime.Constructor({id: "bedtime-end", name: "end bedtime", mode: "start", onKind: "schedule", onScheduleTime: "wake",
    houseSchedule: "house-start", days: "mon,tue,wed,thu,fri,sat,sun"});
  t.after(() => close(end));
  windowRuntime.events.emit("flows:started");
  const starts = () => (end.sent as Array<{window: {at: string}}>).map(({window}) => window.at);
  t.mock.timers.tick(3_600_000);
  assert.deepEqual(starts(), [new Date(2026, 6, 1, 7, 0).toISOString()]);
  // At 08:00 the wake time moves to 09:00: today's start is done, so tomorrow's.
  t.mock.timers.tick(3_600_000);
  house.change({kind: "schedule", wakeTime: "09:00"});
  assert.match((end.statuses.at(-1) as {text: string}).text, /^next start 09:00 [A-Z][a-z]{2}$/, "tomorrow's");
  t.mock.timers.tick(3_600_000);
  assert.equal(starts().length, 1, "no second start today");
  // Tomorrow at 08:00, before its 09:00 start, moved into the past (07:30): it starts now, once; the next is the day after at 07:30.
  t.mock.timers.setTime(new Date(2026, 6, 2, 8, 0).getTime());
  house.change({kind: "schedule", wakeTime: "07:30"});
  assert.deepEqual(starts().slice(1), [new Date(2026, 6, 2, 8, 0).toISOString()]);
  assert.match((end.statuses.at(-1) as {text: string}).text, /^next start 07:30 [A-Z][a-z]{2}$/);
  t.mock.timers.tick(new Date(2026, 6, 3, 7, 30).getTime() - Date.now());
  assert.deepEqual(starts().slice(2), [new Date(2026, 6, 3, 7, 30).toISOString()]);
  // That day's start sent, moved earlier at 08:00: no second start.
  t.mock.timers.tick(30 * 60_000);
  house.change({kind: "schedule", wakeTime: "07:00"});
  assert.equal(starts().length, 3);
});

test("a start-only time window's start missed to a restart isn't sent by a later schedule change", (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: new Date(2026, 6, 1, 8, 0).getTime()});
  const house = new (runtime(registerHouse).Constructor)({id: "house-restart", name: "house", wakeTime: "07:00", bedTime: "23:00"}) as RuntimeNode & SharedSchedule;
  const windowRuntime = runtime(registerTimeWindow);
  // Started at 08:00, after today's 07:00: nothing, as a restart never starts again.
  const end = new windowRuntime.Constructor({id: "bedtime-end-restart", name: "end bedtime", mode: "start", onKind: "schedule", onScheduleTime: "wake",
    houseSchedule: "house-restart", days: "mon,tue,wed,thu,fri,sat,sun"});
  t.after(() => close(end));
  windowRuntime.events.emit("flows:started");
  assert.deepEqual(end.sent, []);
  // Its 07:00 was already past: moving it to 06:30 doesn't send it now.
  house.change({kind: "schedule", wakeTime: "06:30"});
  assert.deepEqual(end.sent, []);
});

test("a time window at a house schedule time: without its schedule, or with one that isn't running, invalid; a clock-time window ignores a dead reference", (t) => {
  const windowRuntime = runtime(registerTimeWindow);
  const config = {name: "morning", onKind: "schedule", onScheduleTime: "wake", offTime: "09:00", days: "mon"};
  const none = new windowRuntime.Constructor({...config, id: "window-no-schedule"});
  t.after(() => close(none));
  assert.match(String(none.errors.at(-1)), /choose its Schedule, a house schedule configuration node/);
  const gone = new windowRuntime.Constructor({...config, id: "window-gone-schedule", houseSchedule: "deleted-schedule"});
  t.after(() => close(gone));
  assert.match(String(gone.errors.at(-1)), /its house schedule isn't running/);
  const clock = new windowRuntime.Constructor({id: "window-clock-dead", onTime: "07:00", offTime: "09:00", days: "mon", houseSchedule: "deleted-schedule"});
  t.after(() => close(clock));
  assert.deepEqual(clock.errors, []);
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

test("house schedule: circadian lighting policies using it follow it, at the flow start and at every change, and stop when they close", async (t) => {
  const house = new (runtime(registerHouse).Constructor)({id: "house1", name: "house", wakeTime: "07:00", bedTime: "23:00"}) as RuntimeNode & SharedSchedule;
  assert.deepEqual(house.errors, []);
  // With a context store, as reading a closed node's state and redeploying
  // it with its saved state need one.
  const policies = runtime(registerCircadian, {}, STORE);
  const {config: brokerConfig, broker} = withBroker({});
  const policy = (id: string) => {
    const node = new policies.Constructor({...brokerConfig, id, area: id, homeAssistant: "discovery", wakeTime: "08:00", bedTime: "22:00", houseSchedule: "house1"});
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
  const own = new policies.Constructor({...brokerConfig, id: "study", area: "study", homeAssistant: "discovery", wakeTime: "08:00", bedTime: "23:00", houseSchedule: ""});
  t.after(() => close(own));
  // Its deploy starts the flows again; its start runs then, not on the connect (#287).
  policies.events.emit("flows:started");
  await settle();
  assert.deepEqual(schedule(own), {wakeTime: "08:00", bedTime: "23:00"});
  assert.ok(mqttOut(broker, from).some(({topic, payload}) => topic === "home/study/wake-time/state" && payload === "08:00:00"));
});

test("house schedule: a circadian lighting policy whose schedule is missing keeps its own times and says so", async (t) => {
  const policies = runtime(registerCircadian);
  const {config, broker} = withBroker({id: "orphan", area: "orphan", homeAssistant: "discovery", wakeTime: "08:00", bedTime: "22:00", houseSchedule: "deleted-schedule"});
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

test("heating and hot water from a zigbee2mqtt heating node: readings passed on, Home Assistant's last reported and reporting problem, offline; nothing written to the receiver", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-heating-house", broker);
  const receiver = new (runtime(registerZ2mHeating).Constructor)({id: "receiver", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-heating-house"});
  const heating = new (runtime(registerHeating).Constructor)({id: "heating", area: "House", homeAssistant: "discovery", broker: "broker-heating-house"});
  const water = new (runtime(registerHotWater).Constructor)({id: "hot-water", area: "House", homeAssistant: "discovery", broker: "broker-heating-house"});
  for (const node of [receiver, heating, water]) t.after(() => close(node));
  assert.deepEqual([receiver.errors, heating.errors, water.errors], [[], [], []]);
  broker.connect();
  await new Promise((resolve) => setImmediate(resolve));
  // The device node's outputs, wired: output 1 to heating, output 2 to hot water.
  // What each node passes on, as receive returns it.
  const passedOn = new Map<RuntimeNode, Array<Record<string, unknown>>>([[heating, []], [water, []]]);
  const pump = async () => {
    for (const envelope of receiver.sent.splice(0) as Array<Array<Array<Record<string, unknown>> | null>>) {
      for (const [port, node] of [[0, heating], [1, water]] as const) {
        for (const msg of envelope[port] ?? []) passedOn.get(node)!.push(...(await receive<Record<string, unknown>>(node, msg)));
      }
    }
  };
  const retained = (topic: string) => broker.published.filter((message) => message.topic === topic).at(-1)?.payload;
  assert.ok(broker.published.some(({topic}) => topic === "homeassistant/sensor/nrha_heating_heating_last_reported/config"));
  assert.ok(broker.published.some(({topic}) => topic === "homeassistant/binary_sensor/nrha_hot-water_hot_water_reporting/config"));
  assert.equal(retained("home/house/heating/last-reported/state"), "None");
  broker.deliver("z2m/boiler/receiver", JSON.stringify({local_temperature_heat: 19.5, occupied_heating_setpoint_heat: 20, system_mode_heat: "heat",
    running_state_heat: "heat", system_mode_water: "auto", running_state_water: "idle"}));
  await pump();
  assert.equal(retained("home/house/heating/last-reported/state"), new Date(2026, 11, 20, 12, 0).toISOString());
  assert.deepEqual([retained("home/house/heating/reporting/state"), retained("home/house/hot-water/reporting/state")], ["OFF", "OFF"]);
  assert.deepEqual(heating.statuses.at(-1), {fill: "yellow", shape: "dot", text: "on 19.5°C · target 20°C · reported 12:00"});
  assert.deepEqual(water.statuses.at(-1), {fill: "green", shape: "dot", text: "off (auto) · reported 12:00"});
  // Passed on: the heating's readings, and the hot water's mode and on or off only.
  const out = (node: RuntimeNode) => (passedOn.get(node)! as Array<{heating: Record<string, unknown>}>).map(({heating: reading}) => reading);
  assert.deepEqual(out(heating).at(-1), {kind: "observed", channel: "heat", temperatureC: 19.5, setpointC: 20, targetOff: false, mode: "heat", running: true, hold: null, holdDurationMin: null, displayMode: null, boost: false, boostMinutesLeft: null, thenMode: null, thenSetpointC: null, observedAt: new Date(2026, 11, 20, 12, 0).toISOString()});
  assert.deepEqual(out(water).at(-1), {kind: "observed", channel: "water", mode: "auto", running: false, hold: null, holdDurationMin: null, displayMode: null, boost: false, boostMinutesLeft: null, thenMode: null, thenSetpointC: null, observedAt: new Date(2026, 11, 20, 12, 0).toISOString(),
    cylinderTemperatureC: null, cylinderObservedAt: null, cylinderAvailable: null});
  // Five minutes on, the same report: nothing passed on, but Last reported moves.
  t.mock.timers.setTime(new Date(2026, 11, 20, 12, 5).getTime());
  const passed = passedOn.get(heating)!.length;
  broker.deliver("z2m/boiler/receiver", JSON.stringify({local_temperature_heat: 19.5, running_state_heat: "heat"}));
  await pump();
  assert.equal(passedOn.get(heating)!.length, passed);
  assert.equal(retained("home/house/heating/last-reported/state"), new Date(2026, 11, 20, 12, 5).toISOString());
  // Offline: both nodes say so, and both reporting sensors are on.
  broker.deliver("z2m/boiler/receiver/availability", JSON.stringify({state: "offline"}));
  await pump();
  assert.deepEqual([retained("home/house/heating/reporting/state"), retained("home/house/hot-water/reporting/state")], ["ON", "ON"]);
  // It ran from 12:00 to 12:05: today's on-time says so (7.8).
  assert.deepEqual(heating.statuses.at(-1), {fill: "red", shape: "ring", text: "offline · 5m on today, 0 cycles · reported 12:05"});
  // Nothing ever written to the receiver: its topics are only read, but for the device node's get.
  assert.ok(broker.published.every(({topic}) => !topic.startsWith("z2m/") || topic === "z2m/boiler/receiver/get"), JSON.stringify(broker.published.map(({topic}) => topic)));
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
  // Wired to the wrong output, or anything else: refused, said once.
  for (let i = 0; i < 2; i += 1) await receive(water, {heating: {kind: "observed", channel: "heat", observedAt: new Date().toISOString()}});
  assert.equal(water.warnings.filter((warning) => /takes the water channel, not heat/.test(String(warning))).length, 1);
  for (let i = 0; i < 2; i += 1) await receive(heating, {payload: "on"});
  assert.equal(heating.warnings.filter((warning) => /takes msg\.heating/.test(String(warning))).length, 1);
  // Publishing needs an area.
  const nameless = new (runtime(registerHeating).Constructor)({id: "heating-nameless", homeAssistant: "state", broker: "broker-heating-house"});
  t.after(() => close(nameless));
  assert.equal(nameless.errors.length, 1);
});

test("a boost from the receiver reaches the heating node's status and Home Assistant's Mode, Boost and Boost minutes left; never a set (#8)", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-heating-boost", broker);
  const receiver = new (runtime(registerZ2mHeating).Constructor)({id: "receiver-boost", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-heating-boost"});
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-boost", area: "House", homeAssistant: "state", broker: "broker-heating-boost"});
  for (const node of [receiver, heating]) t.after(() => close(node));
  assert.deepEqual([receiver.errors, heating.errors], [[], []]);
  broker.connect();
  await settle();
  const pump = async () => {
    for (const envelope of receiver.sent.splice(0) as Array<Array<Array<Record<string, unknown>> | null>>) {
      for (const msg of envelope[0] ?? []) await receive(heating, msg);
    }
  };
  const retained = (topic: string) => broker.published.filter((message) => message.topic === topic).at(-1)?.payload;
  assert.deepEqual(["mode", "boost", "boost-minutes-left"].map((name) => retained(`home/house/heating/${name}/state`)), ["None", "None", "None"]);
  broker.deliver("z2m/boiler/receiver", JSON.stringify({local_temperature_heat: 19.5, occupied_heating_setpoint_heat: 22, system_mode_heat: "emergency_heating",
    running_state_heat: "heat", temperature_setpoint_hold_heat: true, temperature_setpoint_hold_duration_heat: 30}));
  await pump();
  assert.deepEqual(heating.statuses.at(-1), {fill: "yellow", shape: "dot", text: "on 19.5°C · boost 22°C until 12:30 · reported 12:00"});
  assert.deepEqual(["mode", "boost", "boost-minutes-left"].map((name) => retained(`home/house/heating/${name}/state`)), ["heat", "ON", "30"]);
  // The boost ends: back to the schedule.
  broker.deliver("z2m/boiler/receiver", JSON.stringify({system_mode_heat: "heat", running_state_heat: "idle", temperature_setpoint_hold_heat: false,
    temperature_setpoint_hold_duration_heat: 0}));
  await pump();
  assert.deepEqual(["mode", "boost", "boost-minutes-left"].map((name) => retained(`home/house/heating/${name}/state`)), ["auto", "OFF", "None"]);
  // Back on auto with no schedule known: no target to show (auto's comes from the schedule).
  assert.match(String((heating.statuses.at(-1) as {text?: string}).text), /^off 19\.5°C · reported/);
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
  assert.ok(broker.published.every(({topic}) => !topic.startsWith("z2m/") || topic === "z2m/boiler/receiver/get"));
});

test("the hot water node's cylinder temperature: from a probe on its input, passed on, shown with its time, in Home Assistant; wrong input refused; unwired, as before (#9)", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-cylinder", broker);
  const water = new (runtime(registerHotWater).Constructor)({id: "hot-water-cylinder", area: "House", homeAssistant: "discovery", broker: "broker-cylinder"});
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-cylinder", area: "House", homeAssistant: "discovery", broker: "broker-cylinder"});
  for (const node of [water, heating]) t.after(() => close(node));
  assert.deepEqual([water.errors, heating.errors], [[], []]);
  broker.connect();
  await settle();
  const retained = (topic: string) => broker.published.filter((message) => message.topic === topic).at(-1)?.payload;
  // Its sensor, announced with the rest, unknown until the first reading; the heating node has none.
  const sensor = broker.published.find(({topic}) => topic === "homeassistant/sensor/nrha_hot-water-cylinder_hot_water_cylinder_temperature/config");
  assert.ok(sensor);
  assert.deepEqual((({name, device_class, unit_of_measurement, state_topic}) => [name, device_class, unit_of_measurement, state_topic])(JSON.parse(sensor!.payload)),
    ["Cylinder temperature", "temperature", "°C", "home/house/hot-water/cylinder-temperature/state"]);
  assert.equal(retained("home/house/hot-water/cylinder-temperature/state"), "None");
  assert.ok(!broker.published.some(({topic}) => topic.includes("heating-cylinder") && topic.includes("cylinder_temperature")));
  // Unwired: the receiver's reading passes on with no cylinder, and the status is as before.
  const reading = {kind: "observed", channel: "water", mode: "auto", running: false, hold: false, holdDurationMin: 0, displayMode: "auto", boost: false,
    boostMinutesLeft: null, temperatureC: 60, observedAt: new Date().toISOString()};
  let out = await receive<{heating: Record<string, unknown>}>(water, {heating: reading});
  assert.deepEqual([out[0]!.heating.cylinderTemperatureC, out[0]!.heating.cylinderObservedAt, out[0]!.heating.temperatureC], [null, null, undefined],
    "the receiver's water temperature is never passed on, nor taken as the cylinder's");
  assert.deepEqual(water.statuses.at(-1), {fill: "green", shape: "dot", text: "off (auto) · reported 12:00"});
  // A probe's reading at 12:04.
  t.mock.timers.setTime(new Date(2026, 11, 20, 12, 4).getTime());
  out = await receive<{heating: Record<string, unknown>}>(water, {source: "temperature", payload: 52.5});
  assert.deepEqual(out.map(({heating: h}) => [h.kind, h.channel, h.mode, h.running, h.cylinderTemperatureC, h.cylinderObservedAt]),
    [["observed", "water", "auto", false, 52.5, new Date(2026, 11, 20, 12, 4).toISOString()]]);
  // Ready at isn't set: no readiness is said (7.8).
  assert.deepEqual(water.statuses.at(-1), {fill: "green", shape: "dot", text: "off (auto) · cylinder 52.5°C at 12:04 · reported 12:00"});
  assert.equal(retained("home/house/hot-water/cylinder-temperature/state"), "52.5");
  // A plain number is one too; and the next receiver reading carries the cylinder's.
  await receive(water, {payload: 51});
  out = await receive<{heating: Record<string, unknown>}>(water, {heating: {...reading, running: true}});
  assert.deepEqual([out[0]!.heating.running, out[0]!.heating.cylinderTemperatureC], [true, 51]);
  // Wrong input: refused, its status says so, a warning once per deploy; the value kept.
  for (let i = 0; i < 2; i += 1) await receive(water, {source: "temperature", payload: "hot"});
  for (let i = 0; i < 2; i += 1) await receive(water, {source: "humidity", payload: 40});
  assert.equal(water.warnings.filter((warning) => /must be a number of °C/.test(String(warning))).length, 1);
  assert.equal(water.warnings.filter((warning) => /not a humidity reading/.test(String(warning))).length, 1);
  assert.equal(retained("home/house/hot-water/cylinder-temperature/state"), "51");
  // The heating node takes no cylinder: a number is input it doesn't understand, said as before.
  await receive(heating, {payload: 51});
  assert.equal(heating.warnings.filter((warning) => /takes msg\.heating/.test(String(warning))).length, 1);
  // Never a set.
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
});

test("reporting freshness on the heating node (#5a): unknown at start, fresh on a report, stale on its own timer with no message, back on a report, offline; Home Assistant alike", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-stale", broker);
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-stale", area: "House", homeAssistant: "state", broker: "broker-stale", staleMinutes: "30"});
  t.after(() => close(heating));
  assert.deepEqual(heating.errors, []);
  broker.connect();
  await settle();
  const reporting = () => broker.published.filter(({topic}) => topic === "home/house/heating/reporting/state").at(-1)?.payload;
  const status = () => heating.statuses.at(-1) as {fill: string; shape: string; text: string};
  const at = () => new Date().toISOString();
  assert.deepEqual([reporting(), status().text], ["None", "waiting for a report"]);
  // A replayed or retained availability of online proves no report: still unknown.
  await receive(heating, {heating: {kind: "availability", channel: "heat", online: true, observedAt: at()}});
  assert.deepEqual([reporting(), status().text], ["None", "waiting for a report"]);
  await receive(heating, {heating: {kind: "reported", channel: "heat", observedAt: at(), lastSeenAt: null}});
  assert.deepEqual([reporting(), status()], ["OFF", {fill: "grey", shape: "dot", text: "reporting · reported 12:00"}]);
  // Silence: 29 minutes on, still fresh; at 30, stale, with no message at all.
  t.mock.timers.tick(29 * 60_000);
  assert.equal(reporting(), "OFF");
  t.mock.timers.tick(60_000);
  assert.deepEqual([reporting(), status()], ["ON", {fill: "red", shape: "ring", text: "not reporting · reported 12:00"}]);
  // A fresh report clears it; going offline raises it again.
  await receive(heating, {heating: {kind: "observed", channel: "heat", temperatureC: 19, setpointC: 20, mode: "heat", running: false, observedAt: at(), lastSeenAt: null}});
  assert.equal(reporting(), "OFF");
  assert.equal(status().fill, "green");
  await receive(heating, {heating: {kind: "availability", channel: "heat", online: false, observedAt: at()}});
  assert.deepEqual([reporting(), status().text], ["ON", "offline · reported 12:30"]);
  await receive(heating, {heating: {kind: "reported", channel: "heat", observedAt: at(), lastSeenAt: null}});
  assert.equal(reporting(), "OFF");
  // A cached state Zigbee2MQTT sends again, last heard long ago, doesn't refresh it.
  t.mock.timers.tick(31 * 60_000);
  assert.equal(reporting(), "ON");
  await receive(heating, {heating: {kind: "reported", channel: "heat", observedAt: at(), lastSeenAt: new Date(2026, 11, 20, 12, 30).toISOString()}});
  assert.equal(reporting(), "ON");
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
});

test("reporting freshness across a restart (#5a): a saved report within the setting is fresh and its timer goes on; one older is stale at once; 0 is never stale", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const {Constructor} = runtime(registerHeating, {}, STORE);
  const config = {id: "heating-restart", staleMinutes: 30};
  const before = new Constructor(config);
  await receive(before, {heating: {kind: "reported", channel: "heat", observedAt: new Date().toISOString(), lastSeenAt: null}});
  await close(before);
  // Back 10 minutes later: fresh, and stale at 12:30 without a message.
  t.mock.timers.tick(10 * 60_000);
  const after = new Constructor(config);
  t.after(() => close(after));
  assert.equal((after.statuses.at(-1) as {text: string}).text, "reporting · reported 12:00");
  t.mock.timers.tick(20 * 60_000);
  assert.equal((after.statuses.at(-1) as {text: string}).text, "not reporting · reported 12:00");
  await close(after);
  // Back an hour later: stale at once.
  t.mock.timers.tick(60 * 60_000);
  const later = new Constructor(config);
  t.after(() => close(later));
  assert.equal((later.statuses.at(-1) as {fill: string}).fill, "red");
  await close(later);
  // 0: never stale.
  const never = new Constructor({...config, staleMinutes: "0"});
  t.after(() => close(never));
  t.mock.timers.tick(24 * 60 * 60_000);
  assert.equal((never.statuses.at(-1) as {text: string}).text, "reporting · reported 12:00");
  // Not a number of minutes: an invalid setting, said.
  const wrong = new (runtime(registerHeating).Constructor)({id: "heating-wrong", staleMinutes: "-5"});
  t.after(() => close(wrong));
  assert.equal(wrong.errors.length, 1);
});

test("Stale after: a node without it, or with it empty, reads 70 minutes; one saved with 30 keeps 30", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const {Constructor} = runtime(registerHeating);
  const nodes = {absent: new Constructor({id: "stale-absent"}), empty: new Constructor({id: "stale-empty", staleMinutes: ""}),
    saved: new Constructor({id: "stale-saved", staleMinutes: "30"})};
  for (const node of Object.values(nodes)) {
    t.after(() => close(node));
    await receive(node, {heating: {kind: "reported", channel: "heat", observedAt: new Date().toISOString(), lastSeenAt: null}});
  }
  const stale = () => Object.fromEntries(Object.entries(nodes).map(([name, node]) => [name, (node.statuses.at(-1) as {text: string}).text.startsWith("not reporting")]));
  t.mock.timers.tick(30 * 60_000);
  assert.deepEqual(stale(), {absent: false, empty: false, saved: true});
  t.mock.timers.tick(39 * 60_000);
  assert.deepEqual(stale(), {absent: false, empty: false, saved: true});
  t.mock.timers.tick(60_000);
  assert.deepEqual(stale(), {absent: true, empty: true, saved: true});
});

test("a retained receiver state, or a replay of it, refreshes no reporting (#5a)", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-retained", broker);
  const receiver = new (runtime(registerZ2mHeating).Constructor)({id: "receiver-retained", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-retained"});
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-retained", area: "House", homeAssistant: "state", broker: "broker-retained"});
  for (const node of [receiver, heating]) t.after(() => close(node));
  broker.connect();
  await settle();
  broker.deliver("z2m/boiler/receiver", JSON.stringify({local_temperature_heat: 19, running_state_heat: "heat"}), true);
  broker.deliver("z2m/boiler/receiver/availability", JSON.stringify({state: "online"}), true);
  for (const envelope of receiver.sent.splice(0) as Array<Array<Array<Record<string, unknown>> | null>>) {
    for (const msg of envelope[0] ?? []) await receive(heating, msg);
  }
  assert.equal(broker.published.filter(({topic}) => topic === "home/house/heating/reporting/state").at(-1)?.payload, "None");
  assert.equal((heating.statuses.at(-1) as {text: string}).text, "waiting for a report");
});

test("the hot water node takes the readings contract: the reading's own time, another unit refused, unavailable then back (7.7)", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 10).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-readings", broker);
  const water = new (runtime(registerHotWater).Constructor)({id: "hot-water-readings", area: "House", homeAssistant: "state", broker: "broker-readings"});
  t.after(() => close(water));
  broker.connect();
  await settle();
  const cylinder = () => broker.published.filter(({topic}) => topic === "home/house/hot-water/cylinder-temperature/state").at(-1)?.payload;
  const status = () => (water.statuses.at(-1) as {text: string}).text;
  // Measured at 12:04, arriving at 12:10: shown as 12:04.
  let out = await receive<{heating: Record<string, unknown>}>(water, {source: "temperature", payload: 50.6, unit: "celsius", observedAt: new Date(2026, 11, 20, 12, 4).toISOString()});
  assert.deepEqual([out[0]!.heating.cylinderTemperatureC, out[0]!.heating.cylinderObservedAt, out[0]!.heating.cylinderAvailable],
    [50.6, new Date(2026, 11, 20, 12, 4).toISOString(), true]);
  assert.match(status(), /cylinder 50\.6°C at 12:04/);
  assert.equal(cylinder(), "50.6");
  // Fahrenheit: refused, said once, the value kept.
  // Another quantity's unit: refused, said once, the value kept.
  for (let i = 0; i < 2; i += 1) await receive(water, {source: "temperature", payload: 40, unit: "percent"});
  assert.equal(water.warnings.filter((warning) => /must be in celsius or fahrenheit .*not percent/.test(String(warning))).length, 1);
  assert.equal(cylinder(), "50.6");
  // Fahrenheit: converted, kept and published in °C (7.8).
  out = await receive<{heating: Record<string, unknown>}>(water, {source: "temperature", payload: 122, unit: "fahrenheit"});
  assert.equal(out[0]!.heating.cylinderTemperatureC, 50);
  assert.equal(cylinder(), "50");
  assert.match(status(), /cylinder 50°C at/);
  // The probe's device goes offline: no value shown as current.
  out = await receive<{heating: Record<string, unknown>}>(water, {source: "temperature", payload: null, available: false, observedAt: new Date(2026, 11, 20, 12, 10).toISOString()});
  assert.deepEqual([out[0]!.heating.cylinderTemperatureC, out[0]!.heating.cylinderAvailable], [null, false]);
  assert.equal(cylinder(), "None");
  assert.match(status(), /cylinder unavailable since 12:10/);
  // Back, then its next reading.
  await receive(water, {source: "temperature", payload: null, available: true});
  assert.equal(cylinder(), "None");
  await receive(water, {source: "temperature", payload: 49.9, unit: "celsius"});
  assert.equal(cylinder(), "49.9");
});

test("hot water ready (7.8): learned from real reheats, estimated on its status and in Home Assistant, ready at Ready at, unknown when not heating; the learning survives a restart", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 21, 6, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-ready", broker);
  const {Constructor} = runtime(registerHotWater, {}, STORE);
  const config = {id: "hot-water-ready", area: "House", homeAssistant: "discovery", broker: "broker-ready", readyAtC: "50"};
  let water = new Constructor(config);
  assert.deepEqual(water.errors, []);
  broker.connect();
  await settle();
  const now = () => new Date().toISOString();
  const running = (on: boolean) => receive(water, {heating: {kind: "observed", channel: "water", mode: "auto", running: on, observedAt: now(), lastSeenAt: null}});
  const probe = (c: number) => receive(water, {source: "temperature", payload: c, unit: "celsius"});
  // A reheat: 30 °C rising 0.5 °C a minute for 20 minutes, the probe every 30 s.
  async function reheat() {
    await running(true);
    for (let s = 0; s <= 40; s += 1) {
      await probe(30 + s / 4);
      t.mock.timers.tick(30_000);
    }
    await running(false);
    t.mock.timers.tick(60 * 60_000);
  }
  const status = () => (water.statuses.at(-1) as {text: string}).text;
  const retained = (topic: string) => broker.published.filter((message) => message.topic === topic).at(-1)?.payload;
  assert.ok(broker.published.some(({topic}) => topic.endsWith("hot_water_ready_at/config")));
  for (let run = 0; run < 2; run += 1) await reheat();
  // Two runs: still learning, so nothing estimated while heating.
  await running(true);
  await probe(35);
  assert.doesNotMatch(status(), /ready/);
  assert.equal(retained("home/house/hot-water/ready-at/state"), "None");
  assert.equal(retained("home/house/hot-water/ready/state"), "OFF");
  await running(false);
  t.mock.timers.tick(60 * 60_000);
  await reheat();
  // Learned: 0.5 °C a minute. Heating from 40 °C: ready in ~20 min.
  await running(true);
  await probe(40);
  // 20 minutes from the reading, to the minute (the clock is at half past a minute here, so 20 or 21).
  const readyAt = new Date(Math.round((Date.now() + 20 * 60_000) / 60_000) * 60_000).toISOString();
  assert.match(status(), new RegExp(`cylinder 40°C at \\d\\d:\\d\\d · ready in ~${Math.round((Date.parse(readyAt) - Date.now()) / 60_000)} min`));
  assert.equal(retained("home/house/hot-water/ready-at/state"), readyAt);
  // From 20 °C, 60 minutes: shown as a time.
  await probe(20);
  assert.match(status(), /ready at ~\d\d:\d\d/);
  // Ready at 50 °C.
  await probe(50);
  assert.match(status(), / · ready · /);
  assert.deepEqual([retained("home/house/hot-water/ready/state"), retained("home/house/hot-water/ready-at/state")], ["ON", "None"]);
  // Not heating and below: unknown, no estimate.
  await running(false);
  await probe(45);
  assert.doesNotMatch(status(), /ready/);
  assert.equal(retained("home/house/hot-water/ready-at/state"), "None");
  // The probe stops: after 10 minutes its reading is stale, on the node's own timer.
  await probe(55);
  assert.equal(retained("home/house/hot-water/ready/state"), "ON");
  t.mock.timers.tick(11 * 60_000);
  assert.equal(retained("home/house/hot-water/ready/state"), "None");
  // A restart keeps what it learned: the next reheat is estimated at once.
  await close(water);
  water = new Constructor(config);
  t.after(() => close(water));
  await running(true);
  await probe(45);
  assert.match(status(), /ready in ~1[01] min/);
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
});

test("hot water ready with Ready at unset (7.8): no readiness on its status, its ready sensors announced but blank, and it learns; set, it estimates at once", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 21, 6, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-ready-unset", broker);
  const {Constructor} = runtime(registerHotWater, {}, STORE);
  const config = {id: "hot-water-unset", area: "House", homeAssistant: "discovery", broker: "broker-ready-unset"};
  let water = new Constructor(config);
  assert.deepEqual(water.errors, []);
  broker.connect();
  await settle();
  const now = () => new Date().toISOString();
  const running = (on: boolean) => receive(water, {heating: {kind: "observed", channel: "water", mode: "auto", running: on, observedAt: now(), lastSeenAt: null}});
  const probe = (c: number) => receive<{heating: Record<string, unknown>}>(water, {source: "temperature", payload: c, unit: "celsius"});
  const status = () => (water.statuses.at(-1) as {text: string}).text;
  for (let run = 0; run < 3; run += 1) {
    await running(true);
    for (let s = 0; s <= 40; s += 1) {
      await probe(30 + s / 4);
      t.mock.timers.tick(30_000);
    }
    await running(false);
    t.mock.timers.tick(60 * 60_000);
  }
  // Unset: nothing said of readiness, whatever the temperature; its ready sensors announced, blank.
  await running(true);
  await probe(40);
  assert.doesNotMatch(status(), /ready/);
  await probe(60);
  assert.doesNotMatch(status(), /ready/);
  const last = (topic: string) => broker.published.filter((message) => message.topic === topic).at(-1)?.payload;
  for (const config of ["homeassistant/sensor/nrha_hot-water-unset_hot_water_ready_at/config", "homeassistant/binary_sensor/nrha_hot-water-unset_hot_water_ready/config"]) {
    assert.ok(last(config), `${config} announced`);
  }
  assert.deepEqual([last("home/house/hot-water/ready-at/state"), last("home/house/hot-water/ready/state")], ["None", "None"]);
  // It learned meanwhile: set Ready at, and the next heat is estimated at once.
  await close(water);
  water = new Constructor({...config, readyAtC: "50"});
  t.after(() => close(water));
  broker.connect();
  await settle();
  await probe(45);
  assert.match(status(), /ready in ~1[01] min/);
  assert.ok(broker.published.some(({topic}) => topic.endsWith("hot_water_ready_at/config")));
});

test("heating figures (7.8): the room temperature frozen after N hours frozen while reporting, by its timer; back on a 0.1 °C change; on-time and cycles; unknown offline; kept across a restart; off when empty", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: Date.parse("2026-12-22T06:00:00.000Z")});
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
  const broker = fakeBroker();
  builtNodes.set("broker-figures", broker);
  const {Constructor} = runtime(registerHeating, {}, STORE);
  const config = {id: "heating-figures", area: "House", homeAssistant: "discovery", broker: "broker-figures", staleMinutes: "120", frozenAfterHours: "2"};
  let heating = new Constructor(config);
  assert.deepEqual(heating.errors, []);
  broker.connect();
  await settle();
  const now = () => new Date().toISOString();
  const observed = (temperatureC: number, running: boolean) => receive(heating, {heating: {kind: "observed", channel: "heat", temperatureC, setpointC: 21,
    mode: "heat", running, observedAt: now(), lastSeenAt: null}});
  const reported = () => receive(heating, {heating: {kind: "reported", channel: "heat", observedAt: now(), lastSeenAt: null}});
  const last = (path: string) => broker.published.filter(({topic}) => topic === `home/house/heating/${path}/state`).at(-1)?.payload;
  const status = () => (heating.statuses.at(-1) as {text: string}).text;
  // Every entity announced, blank until known.
  for (const id of ["on_today", "on_7_days", "cycles_today", "room_temperature_frozen", "room_temperature_changed"]) {
    assert.ok(broker.published.some(({topic, payload}) => topic.endsWith(`heating_${id}/config`) && payload !== ""), id);
  }
  assert.deepEqual(["room-temperature-frozen", "room-temperature-changed", "on-today"].map(last), ["None", "None", "None"]);
  // 06:00 off at 18.42 °C, reporting every 20 minutes, the temperature frozen. Off, so no on-time
  // timer runs: only the link's own timer can say it's lost at 08:00, 2 hours after 06:00.
  await observed(18.42, false);
  assert.equal(last("room-temperature-frozen"), "OFF");
  for (let i = 0; i < 5; i += 1) {
    t.mock.timers.tick(20 * 60_000);
    await reported();
  }
  assert.equal(last("room-temperature-frozen"), "OFF", "07:40");
  t.mock.timers.tick(20 * 60_000);
  assert.equal(last("room-temperature-frozen"), "ON", "08:00, no message");
  assert.match(status(), /room temperature frozen/);
  // 06:30-style on-time: on from 08:00 for 90 minutes, one cycle, counted on the minute timer.
  await observed(18.42, true);
  assert.equal(last("cycles-today"), "1");
  t.mock.timers.tick(90 * 60_000);
  assert.equal(last("on-today"), "90");
  // A 0.1 °C change: back, and when it changed.
  await observed(18.52, true);
  assert.deepEqual([last("room-temperature-frozen"), last("room-temperature-changed")], ["OFF", "2026-12-22T09:30:00.000Z"]);
  // Offline: the link unknown; then back.
  await receive(heating, {heating: {kind: "availability", channel: "heat", online: false, observedAt: now()}});
  assert.equal(last("room-temperature-frozen"), "None");
  t.mock.timers.tick(10 * 60_000);
  await observed(18.52, false);
  assert.equal(last("room-temperature-frozen"), "OFF");
  // 08:00 to 09:30 on, offline after, off at 09:40: still 90 minutes (the offline 10 are unknown).
  assert.equal(last("on-today"), "90");
  // A restart keeps what it counted and the link's last change.
  await close(heating);
  heating = new Constructor(config);
  t.after(() => close(heating));
  broker.connect();
  await settle();
  assert.deepEqual([last("on-today"), last("cycles-today"), last("room-temperature-changed")], ["90", "1", "2026-12-22T09:30:00.000Z"]);
  // Empty Frozen after: the check off and blank, the figures still kept.
  await close(heating);
  const off = new Constructor({...config, frozenAfterHours: ""});
  t.after(() => close(off));
  broker.connect();
  await settle();
  assert.deepEqual(off.errors, []);
  assert.deepEqual([last("room-temperature-frozen"), last("on-today")], ["None", "90"]);
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
});

test("heating rates and the schedule (7.8): announced blank; the schedule from the receiver into the Target (on auto) and Next schedule change, on its timer; hygiene, today's range and the hours since on the hot water node; restart", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: Date.parse("2026-12-22T12:00:00.000Z")});
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
  const broker = fakeBroker();
  builtNodes.set("broker-rates", broker);
  const receiver = new (runtime(registerZ2mHeating).Constructor)({id: "receiver-rates", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-rates"});
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-rates", area: "House", homeAssistant: "discovery", broker: "broker-rates"});
  const {Constructor: HotWater} = runtime(registerHotWater, {}, STORE);
  const waterConfig = {id: "hot-water-rates", area: "House", homeAssistant: "discovery", broker: "broker-rates", hygieneAtC: "60"};
  let water = new HotWater(waterConfig);
  for (const node of [receiver, heating]) t.after(() => close(node));
  assert.deepEqual([receiver.errors, heating.errors, water.errors], [[], [], []]);
  broker.connect();
  await settle();
  const last = (name: string, path: string) => broker.published.filter(({topic}) => topic === `home/house/${name}/${path}/state`).at(-1)?.payload;
  for (const [name, paths] of [["heating", ["warm-up-rate", "target", "next-schedule-change"]],
    ["hot-water", ["last-hygiene-heat", "hours-since-hygiene-heat", "cool-down-rate", "cylinder-min-today", "cylinder-max-today"]]] as const) {
    for (const path of paths) assert.equal(last(name, path), "None", `${name} ${path}`);
  }
  // Tuesday 22 Dec: the receiver reports Tuesday's schedule. 21 °C from 06:30, 16 °C from 22:00.
  // On auto (heat with the hold off), so the Target follows the schedule.
  broker.deliver("z2m/boiler/receiver", JSON.stringify({running_state_heat: "idle", local_temperature_heat: 20, system_mode_heat: "heat", temperature_setpoint_hold_heat: false,
    weekly_schedule_heat: {days: ["tuesday"], transitions: [{heating_setpoint: 21, time: 390}, {heating_setpoint: 16, time: 1320}]}}));
  for (const envelope of receiver.sent.splice(0) as Array<Array<Array<Record<string, unknown>> | null>>) {
    for (const msg of envelope[0] ?? []) await receive(heating, msg);
  }
  assert.deepEqual([last("heating", "target"), last("heating", "next-schedule-change")], ["21", "2026-12-22T22:00:00.000Z"]);
  // To 21:59 (other timers, such as reporting going stale, fire on the way), then 22:00 with no message:
  // only the device node's schedule timer can say 16 °C, with nothing known after (no Wednesday).
  const pump = async () => {
    for (const envelope of receiver.sent.splice(0) as Array<Array<Array<Record<string, unknown>> | null>>) {
      for (const msg of envelope[0] ?? []) await receive(heating, msg);
    }
  };
  t.mock.timers.tick(10 * 3_600_000 - 60_000);
  await pump();
  assert.equal(last("heating", "target"), "21");
  t.mock.timers.tick(60_000);
  await pump();
  assert.deepEqual([last("heating", "target"), last("heating", "next-schedule-change")], ["16", "None"]);
  assert.ok(!broker.published.some(({topic}) => topic.includes("scheduled-setpoint") || topic.includes("scheduled_setpoint")), "no Scheduled setpoint: the Target covers it");
  // The cylinder: 62 °C at 22:00 (hygiene at 60), falling to 55 by 23:00; today's range.
  await receive(water, {source: "temperature", payload: 62, unit: "celsius"});
  t.mock.timers.tick(3_600_000);
  await receive(water, {source: "temperature", payload: 55, unit: "celsius"});
  assert.deepEqual([last("hot-water", "last-hygiene-heat"), last("hot-water", "hours-since-hygiene-heat")], ["2026-12-22T22:00:00.000Z", "1"]);
  assert.deepEqual([last("hot-water", "cylinder-min-today"), last("hot-water", "cylinder-max-today")], ["55", "62"]);
  // Midnight: today's range unknown until a reading; the hours since go on, with no message.
  t.mock.timers.tick(3_600_000);
  assert.deepEqual([last("hot-water", "cylinder-min-today"), last("hot-water", "hours-since-hygiene-heat")], ["None", "2"]);
  // A restart keeps the last hygiene heat.
  await close(water);
  water = new HotWater(waterConfig);
  t.after(() => close(water));
  broker.connect();
  await settle();
  assert.equal(last("hot-water", "last-hygiene-heat"), "2026-12-22T22:00:00.000Z");
  assert.ok(!broker.published.some(({topic}) => topic.endsWith("/set")));
});

test("the heating write path: a Home Assistant control on the heating node becomes a request, the zigbee2mqtt heating node sets the receiver and confirms it from a read-back, and the result shows", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: Date.parse("2026-12-22T12:00:00.000Z")});
  const broker = fakeBroker();
  builtNodes.set("broker-write", broker);
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-write", area: "House", homeAssistant: "discovery", broker: "broker-write"});
  const device = new (runtime(registerZ2mHeating).Constructor)({id: "receiver-write", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-write"});
  t.after(() => close(heating));
  t.after(() => close(device));
  assert.deepEqual([heating.errors, device.errors], [[], []]);
  broker.connect();
  await settle();
  // Its controls, always announced: requests to the node itself, never to Zigbee2MQTT.
  const config = (path: string) => broker.published.filter(({topic, payload}) => topic.startsWith("homeassistant/") && topic.includes(path) && payload !== "")
    .map(({payload}) => JSON.parse(payload));
  assert.deepEqual(config("/select/").map(({name, command_topic, state_topic, options}) => [name, command_topic, state_topic, options]),
    [["Mode", "home/house/heating/mode/set", "home/house/heating/mode/state", ["auto", "heat", "off"]]]);
  assert.deepEqual(config("/number/").map(({name, command_topic, min, max, step}) => [name, command_topic, min, max, step]), [["Target", "home/house/heating/target/set", 5, 32, 0.5]]);
  assert.deepEqual(config("/button/").map(({name, payload_press}) => [name, payload_press]), [["End boost", "PRESS"]]);
  // The heating's old Boost buttons: no longer announced, their retained configs cleared.
  const cleared = broker.published.filter(({topic, payload, retain}) => /\/button\/.*heating_boost_(30|60)\/config$/.test(topic) && payload === "" && retain === true).map(({topic}) => topic);
  assert.deepEqual([...new Set(cleared)].sort(), ["homeassistant/button/nrha_heating-write_heating_boost_30/config", "homeassistant/button/nrha_heating-write_heating_boost_60/config"]);
  // The device node's readings into the heating node, as wired.
  const forward = async (from: number) => {
    for (const envelope of device.sent.slice(from) as Array<Array<Array<Record<string, unknown>> | null>>) {
      for (const msg of envelope[0] ?? []) await receive(heating, msg);
    }
  };
  let seen = device.sent.length;
  broker.deliver("z2m/boiler/receiver", JSON.stringify({system_mode_heat: "auto", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 19,
    running_state_heat: "idle", local_temperature_heat: 18.4}));
  await forward(seen);
  const sets = () => broker.published.filter(({topic}) => topic === "z2m/boiler/receiver/set").map(({payload}) => JSON.parse(payload));
  assert.deepEqual(sets(), [], "nothing set without a request");
  // A bare number isn't a heating boost: refused visibly, nothing asked .
  const bareBefore = heating.sent.length;
  broker.deliver("home/house/heating/boost/set", "30");
  await settle();
  assert.equal((heating.sent.slice(bareBefore) as Array<Array<unknown> | null>).filter((envelope) => Array.isArray(envelope) && envelope[1]).length, 0);
  assert.equal(heating.warnings.filter((warning) => /a heating boost is JSON \{"minutes": 1 to 360, "setpointC"/.test(String(warning))).length, 1);
  assert.match((heating.statuses.at(-1) as {text: string}).text, /control refused/);
  // Home Assistant asks for a boost of 30 minutes to 21 °C: a request on the heating node's second output.
  const sentBefore = heating.sent.length;
  broker.deliver("home/house/heating/boost/set", JSON.stringify({minutes: 30, setpointC: 21}));
  await settle();
  const requests = (heating.sent.slice(sentBefore) as Array<Array<Record<string, unknown> | null>>).map((envelope) => envelope[1]).filter(Boolean) as Array<{heating: Record<string, unknown>}>;
  assert.equal(requests.length, 1);
  assert.deepEqual({...requests[0]!.heating, id: "?", generation: "?"}, {kind: "request", channel: "heat", id: "?", generation: "?", origin: "control", boost: {minutes: 30, setpointC: 21}});
  assert.match((heating.statuses.at(-1) as {text: string}).text, /boost 30 min at 21°C: requested/);
  // Wired into the device node: one set, as Zigbee2MQTT documents it.
  const answered = await receive<Array<Array<Record<string, unknown>> | null>>(device, requests[0]!);
  for (const msg of answered.flatMap((envelope) => envelope[0] ?? [])) await receive(heating, msg);
  // The temperature the boost asked for, with its minutes.
  assert.deepEqual(sets(), [{system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: 1, temperature_setpoint_hold_duration_heat: 30, occupied_heating_setpoint_heat: 21}]);
  assert.match((heating.statuses.at(-1) as {text: string}).text, /boost 30 min at 21°C: sending/);
  // Its read-back 5 s later, the receiver's answer, and the judgement a poll after.
  seen = device.sent.length;
  t.mock.timers.tick(5000);
  assert.equal(broker.published.filter(({topic}) => topic === "z2m/boiler/receiver/get").length >= 1, true);
  // Its setpoint read back, and held for the settle time: confirmed.
  for (let reads = 0; reads < 3; reads++) {
    broker.deliver("z2m/boiler/receiver", JSON.stringify({system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: true,
      temperature_setpoint_hold_duration_heat: 30, occupied_heating_setpoint_heat: 21}));
    t.mock.timers.tick(5000);
  }
  await forward(seen);
  assert.match((heating.statuses.at(-1) as {text: string}).text, /boost 21°C until 12:30.*boost 30 min at 21°C: confirmed/);
  // Home Assistant's boost entity follows the reading.
  assert.equal(broker.published.filter(({topic}) => topic === "home/house/heating/boost/state").at(-1)?.payload, "ON");
  // A control that can't be a request: refused, said once, nothing sent.
  const before = heating.sent.length;
  broker.deliver("home/house/heating/mode/set", "boost");
  broker.deliver("home/house/heating/mode/set", "boost");
  await settle();
  assert.equal(heating.sent.length, before);
  assert.equal(heating.warnings.filter((warning) => /control was refused: a mode is auto, heat or off/.test(String(warning))).length, 1);
  assert.equal(sets().length, 1);
});

test("the hot water hygiene policy on the node: at the window's start a boost request on the second output, done once the probe reads Hygiene at; in dry run nothing sent", async (t) => {
  process.env.TZ = "Europe/London";
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 22, 1, 30).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-hygiene", broker);
  const settings = {area: "House", homeAssistant: "discovery", broker: "broker-hygiene", hygieneAtC: "60", hygieneEveryDays: "7", hygieneWindowStart: "02:00", hygieneWindowEnd: "05:00"};
  const water = new (runtime(registerHotWater).Constructor)({id: "water-hygiene", ...settings, dryRun: false});
  // Dry run is on for a node without the setting.
  const dry = new (runtime(registerHotWater).Constructor)({id: "water-dry", ...settings, area: "Annex"});
  t.after(() => close(water));
  t.after(() => close(dry));
  assert.deepEqual([water.errors, dry.errors], [[], []]);
  broker.connect();
  await settle();
  const now = () => new Date().toISOString();
  const reading = (boost: boolean, running: boolean) => ({heating: {kind: "observed", channel: "water", mode: boost ? "emergency_heating" : "auto", running, hold: boost,
    holdDurationMin: null, displayMode: boost ? "heat" : "auto", boost, boostMinutesLeft: null, observedAt: now(), lastSeenAt: null}});
  const requests: Array<Record<string, unknown>> = [];
  const collect = (sent: unknown[]) => {
    for (const envelope of sent) if (Array.isArray(envelope) && envelope[1]) requests.push((envelope[1] as {heating: Record<string, unknown>}).heating);
  };
  collect(await receive(water, reading(false, false)));
  await receive(dry, reading(false, false));
  // A current, cold probe reading: hygiene needs one to judge (#397).
  collect(await receive(water, {source: "temperature", payload: 45, unit: "celsius", observedAt: now()}));
  await receive(dry, {source: "temperature", payload: 45, unit: "celsius", observedAt: now()});
  const state = (area: string, path: string) => broker.published.filter(({topic}) => topic === `home/${area}/hot-water/${path}/state`).at(-1)?.payload;
  assert.deepEqual([state("house", "hygiene-policy"), state("house", "hygiene-due")], ["due", "ON"], "never heated: due, waiting for its window");
  assert.equal(requests.length, 0);
  // 02:00, on its own timer: a boost asked for.
  const before = water.sent.length;
  t.mock.timers.tick(30 * 60_000);
  collect(water.sent.slice(before));
  assert.equal(requests.length, 1);
  assert.deepEqual({...requests[0], id: "?", generation: "?", reason: "?"}, {kind: "request", channel: "water", id: "?", generation: "?", origin: "hygiene", reason: "?", boost: {minutes: 60}});
  assert.equal(state("house", "hygiene-policy"), "boosting");
  assert.match((water.statuses.at(-1) as {text: string}).text, /hygiene boosting · boost 60 min: requested/);
  // The dry run node said what it would do, and sent nothing.
  assert.equal(state("annex", "hygiene-policy"), "would boost");
  assert.ok(!dry.sent.some((envelope) => Array.isArray(envelope) && envelope[1]));
  assert.match((dry.statuses.at(-1) as {text: string}).text, /hygiene would boost/);
  // Confirmed and boosting, then the probe reads 60 °C: done; nothing more asked.
  collect(await receive(water, {heating: {kind: "result", channel: "water", id: requests[0]!.id, generation: requests[0]!.generation, request: "boost 60 min",
    outcome: "confirmed", reason: null, attempt: 1, observed: null, observedAt: now()}}));
  assert.equal(requests.length, 1, "confirmed before the receiver's reading says it boosts: not renewed");
  collect(await receive(water, reading(true, true)));
  t.mock.timers.tick(40 * 60_000);
  collect(await receive(water, {source: "temperature", payload: 60.5, unit: "celsius", observedAt: now()}));
  assert.deepEqual([state("house", "hygiene-policy"), state("house", "hygiene-due")], ["done", "OFF"]);
  // Reached during its own boost: that boost ended, once; then nothing more.
  assert.deepEqual(requests.slice(1).map((request) => ({...request, id: "?", generation: "?", reason: "?"})), [{kind: "request", channel: "water", id: "?", generation: "?", origin: "hygiene", reason: "?", endBoost: true}]);
  collect(await receive(water, reading(false, false)));
  assert.equal(requests.length, 2, "done: not renewed");
  // Every decision traced.
  assert.ok(traces(water).some((entry) => entry.event === "hygiene-policy" && entry.outcome === "asked"));
});

test("frost protection on the heating node: from the receiver's room temperature below the floor, a boost to a degree above it; Home Assistant's Frost protection always announced", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: Date.parse("2026-12-22T03:00:00.000Z")});
  const broker = fakeBroker();
  builtNodes.set("broker-frost", broker);
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-frost", area: "House", homeAssistant: "discovery", broker: "broker-frost", frostBelowC: "7", dryRun: false});
  const off = new (runtime(registerHeating).Constructor)({id: "heating-nofrost", area: "Annex", homeAssistant: "discovery", broker: "broker-frost"});
  t.after(() => close(heating));
  t.after(() => close(off));
  assert.deepEqual([heating.errors, off.errors], [[], []]);
  broker.connect();
  await settle();
  const announced = broker.published.filter(({topic}) => topic.startsWith("homeassistant/sensor/") && topic.includes("frost_protection")).map(({payload}) => JSON.parse(payload).name);
  assert.deepEqual(announced, ["Frost protection", "Frost protection"]);
  const state = (area: string) => broker.published.filter(({topic}) => topic === `home/${area}/heating/frost-protection/state`).at(-1)?.payload;
  assert.equal(state("annex"), "off");
  await receive(heating, {heating: {kind: "observed", channel: "heat", temperatureC: 18, setpointC: 5, mode: "heat", displayMode: "auto", running: false, hold: false, boost: false,
    observedAt: new Date().toISOString(), lastSeenAt: null}});
  assert.equal(state("house"), "ok");
  const sent = await receive<Array<{heating: Record<string, unknown>} | null>>(heating, {heating: {kind: "observed", channel: "heat", temperatureC: 6.5, setpointC: 5,
    mode: "heat", displayMode: "auto", running: false, hold: false, boost: false, observedAt: new Date().toISOString(), lastSeenAt: null}});
  const requests = sent.map((envelope) => (Array.isArray(envelope) ? envelope[1] : null)).filter(Boolean).map((msg) => msg!.heating);
  assert.deepEqual(requests.map((request) => ({...request, id: "?", generation: "?", reason: "?"})), [{kind: "request", channel: "heat", id: "?", generation: "?", origin: "frost", reason: "?", boost: {minutes: 60, setpointC: 8}}]);
  assert.equal(state("house"), "boosting");
  assert.ok(traces(heating).some((entry) => entry.event === "frost-policy" && entry.outcome === "asked"));
});

test("a receiver's 1 °C off never reaches the heating node's Home Assistant entities: the Target blank, the status off by schedule (#393)", async (t) => {
  process.env.TZ = "Europe/London";
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-off", broker);
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-off", area: "House", homeAssistant: "discovery", broker: "broker-off"});
  const device = new (runtime(registerZ2mHeating).Constructor)({id: "receiver-off", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-off"});
  t.after(() => close(heating));
  t.after(() => close(device));
  broker.connect();
  await settle();
  const forward = async (from: number) => {
    for (const envelope of device.sent.slice(from) as Array<Array<Array<Record<string, unknown>> | null>>) {
      for (const msg of envelope[0] ?? []) await receive(heating, msg);
    }
  };
  const seen = device.sent.length;
  // The schedule's off period, on auto: 1 °C, and a schedule with off periods.
  broker.deliver("z2m/boiler/receiver", JSON.stringify({system_mode_heat: "heat", temperature_setpoint_hold_heat: false, temperature_setpoint_hold_duration_heat: 0,
    occupied_heating_setpoint_heat: 1, running_state_heat: "idle", local_temperature_heat: 18.4,
    weekly_schedule_heat: {days: ["Sunday"], transitions: [{heating_setpoint: 1, time: 0}, {heating_setpoint: 20, time: 1020}, {heating_setpoint: 1, time: 1320}]}}));
  await forward(seen);
  const state = (path: string) => broker.published.filter(({topic}) => topic === `home/house/heating/${path}/state`).at(-1)?.payload;
  // On auto in the schedule's off period: the Target blank, never the receiver's 1 °C.
  assert.deepEqual([state("target"), state("mode")], ["None", "auto"]);
  assert.equal(state("next-schedule-change"), "2026-12-20T17:00:00.000Z", "when still said");
  // No device value anywhere in what it publishes for Home Assistant: no 1 °C setpoint, no Zigbee2MQTT words.
  const published = broker.published.filter(({topic}) => topic.startsWith("home/house/heating/"));
  assert.ok(!published.some(({topic, payload}) => /setpoint/.test(topic) && payload === "1"), "no 1 °C");
  assert.ok(published.filter(({topic}) => topic.endsWith("/target/state")).every(({payload}) => payload === "None"), "never the receiver's 1 °C");
  assert.ok(!published.some(({payload}) => /emergency_heating|occupied_heating|system_mode/.test(payload)));
  assert.match((heating.statuses.at(-1) as {text: string}).text, /^off 18\.4°C · off by schedule, next 17:00 → 20°C/);
});

test("the heating node's Target: in auto a change is a hold until the schedule's next change, which the zigbee2mqtt heating node sets as a boost of the minutes left; in heat a heat request; off refused; Heat with nothing known heats to Heat target", async (t) => {
  process.env.TZ = "Europe/London";
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 20, 12, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-target", broker);
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-target", area: "House", homeAssistant: "discovery", broker: "broker-target"});
  const device = new (runtime(registerZ2mHeating).Constructor)({id: "receiver-target", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-target"});
  t.after(() => close(heating));
  t.after(() => close(device));
  assert.deepEqual([heating.errors, device.errors], [[], []]);
  broker.connect();
  await settle();
  let seen = 0;
  const forward = async () => {
    for (const envelope of device.sent.slice(seen) as Array<Array<Array<Record<string, unknown>> | null>>) {
      for (const msg of envelope[0] ?? []) await receive(heating, msg);
    }
    seen = device.sent.length;
  };
  const report = async (fields: Record<string, unknown>) => {
    broker.deliver("z2m/boiler/receiver", JSON.stringify(fields));
    await forward();
  };
  const target = () => broker.published.filter(({topic}) => topic === "home/house/heating/target/state").at(-1)?.payload;
  const requests = () => (heating.sent as Array<Array<{heating: Record<string, unknown>} | null>>).map((envelope) => Array.isArray(envelope) ? envelope[1] : null)
    .filter(Boolean).map((msg) => msg!.heating);
  const press = async (path: string, payload: string) => {
    broker.deliver(`home/house/heating/${path}/set`, payload);
    await settle();
  };
  // No reading yet, so its mode isn't known: a Boost is refused, said, nothing sent (#405 M3).
  await press("boost", JSON.stringify({minutes: 30, setpointC: 21}));
  assert.equal(requests().length, 0);
  assert.ok(heating.warnings.some((warning) => /the channel's mode isn't known yet: wait for a reading/.test(String(warning))));
  // The device node too: a boost asked of it before any reading isn't written.
  const sets = broker.published.filter(({topic}) => topic.endsWith("/set")).length;
  await receive(device, {heating: {kind: "request", channel: "heat", id: "early", generation: 1, boost: {minutes: 30}}});
  assert.equal(broker.published.filter(({topic}) => topic.endsWith("/set")).length, sets);
  // Off, nothing known yet: Heat heats to Heat target, 20.5.
  await report({system_mode_heat: "off", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 1, running_state_heat: "idle", local_temperature_heat: 18});
  assert.equal(target(), "None");
  await press("target", "21");
  assert.equal(requests().length, 0);
  assert.equal(heating.warnings.filter((warning) => /heating is off/.test(String(warning))).length, 1);
  // A Boost in off: refused, said, nothing sent (#394).
  await press("boost", JSON.stringify({minutes: 30, setpointC: 21}));
  assert.equal(requests().length, 0);
  assert.ok(heating.warnings.some((warning) => /boost needs the channel on: it's off/.test(String(warning))));
  await press("mode", "heat");
  assert.deepEqual({...requests().at(-1), id: "?", generation: "?"}, {kind: "request", channel: "heat", id: "?", generation: "?", origin: "control", mode: "heat", setpointC: 20.5});
  // Manual heat at 20.5: the Target is it; a change asks heat at the new one.
  await report({system_mode_heat: "heat", temperature_setpoint_hold_heat: true, occupied_heating_setpoint_heat: 20.5});
  assert.equal(target(), "20.5");
  await press("target", "21.5");
  assert.deepEqual({...requests().at(-1), id: "?", generation: "?"}, {kind: "request", channel: "heat", id: "?", generation: "?", origin: "control", mode: "heat", setpointC: 21.5});
  // Auto with a schedule: 20 °C now, 16 °C from 16:30. A change is a hold until 16:30.
  await report({system_mode_heat: "heat", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 20,
    weekly_schedule_heat: {days: ["Sunday"], transitions: [{heating_setpoint: 20, time: 360}, {heating_setpoint: 16, time: 990}]}});
  assert.equal(target(), "20");
  assert.match((heating.statuses.at(-1) as {text: string}).text, /auto: schedule 20°C, next 16:30 → 16°C/);
  await press("target", "22");
  const hold = requests().at(-1)!;
  assert.deepEqual({...hold, id: "?", generation: "?"}, {kind: "request", channel: "heat", id: "?", generation: "?", origin: "control", hold: {setpointC: 22, until: new Date(2026, 11, 20, 16, 30).toISOString()}});
  // The zigbee2mqtt heating node sets it as a boost of the minutes to 16:30 (270), at 22 °C.
  const before = broker.published.length;
  await receive(device, {heating: hold});
  assert.deepEqual(broker.published.slice(before).filter(({topic}) => topic.endsWith("/set")).map(({payload}) => JSON.parse(payload)),
    [{system_mode_heat: "emergency_heating", temperature_setpoint_hold_heat: 1, temperature_setpoint_hold_duration_heat: 270, occupied_heating_setpoint_heat: 22}]);
  // The heating node never asked for a boost to override.
  assert.ok(!requests().some((request) => "boost" in request));
  // No schedule change known: refused, said.
  await report({weekly_schedule_heat: {days: ["Sunday"], transitions: [{heating_setpoint: 20, time: 360}]}});
  await report({system_mode_heat: "heat", temperature_setpoint_hold_heat: false});
  const count = requests().length;
  await press("target", "23");
  assert.equal(requests().length, count);
  assert.ok(heating.warnings.some((warning) => /control was refused/.test(String(warning))));
});

test("a deploy restarts hygiene's missed windows (#397)", async (t) => {
  // Hygiene: a saved count of missed windows is cleared on deploy.
  const {Constructor} = runtime(registerHotWater, {}, STORE);
  const config = {id: "water-missed", hygieneAtC: "60", hygieneEveryDays: "7", hygieneWindowStart: "02:00", hygieneWindowEnd: "05:00", dryRun: false};
  const first = new Constructor(config);
  first.context().set("state", {hygienePolicy: {state: {missedWindows: 2}, shown: {state: "failed", reason: "x", due: true}}});
  await close(first);
  const water = new Constructor(config);
  t.after(() => close(water));
  assert.equal((water.context().get("state") as {hygienePolicy: {state: {missedWindows: number}}}).hygienePolicy.state.missedWindows, 0);
});

test("a policy's decisions are events on the first output, on change only, dry run's included", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: Date.parse("2026-12-23T03:00:00.000Z")});
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-events", frostBelowC: "7"});
  t.after(() => close(heating));
  const events = () => (heating.sent as Array<unknown>).flatMap((envelope) => Array.isArray(envelope) ? [envelope[0]] : [envelope])
    .filter((msg): msg is {heating: Record<string, unknown>} => !!msg && (msg as {heating?: {kind?: unknown}}).heating?.kind === "policy").map(({heating: event}) => event);
  const room = async (temperatureC: number) => {
    const sent = await receive<unknown>(heating, {heating: {kind: "observed", channel: "heat", temperatureC, setpointC: 5, mode: "heat", displayMode: "auto",
      running: false, hold: false, boost: false, observedAt: new Date().toISOString(), lastSeenAt: null}});
    (heating.sent as unknown[]).push(...sent);
  };
  (heating.sent as unknown[]).push(...await receive<unknown[]>(heating, {heating: {kind: "observed", channel: "heat", temperatureC: 18, setpointC: 5, mode: "heat", displayMode: "auto",
    running: false, hold: false, boost: false, observedAt: new Date().toISOString(), lastSeenAt: null}}));
  await room(9);
  await room(9.5);
  await room(6);
  await room(5.5);
  await room(8.5);
  assert.deepEqual(events().map(({policy, channel, from, to}) => [policy, channel, from, to]),
    [["frost", "heat", null, "ok"], ["frost", "heat", "ok", "would boost"], ["frost", "heat", "would boost", "ok"]]);
  assert.match(String(events()[1]!.reason), /dry run: would boost heating to 8°C/);
  assert.equal(typeof events()[0]!.at, "string");
});

test("a request dropped while Node-RED was down: its result goes out just after start, once the flow's nodes exist; frost's override of off survives a redeploy with a store (#405 M2, M4)", async (t) => {
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: Date.parse("2026-12-23T03:00:00.000Z")});
  const broker = fakeBroker();
  builtNodes.set("broker-down", broker);
  const {Constructor: Device} = runtime(registerZ2mHeating, {}, STORE);
  const config = {id: "receiver-down", baseTopic: "z2m", friendlyName: "boiler/receiver", broker: "broker-down"};
  const first = new Device(config);
  broker.connect();
  await settle();
  broker.deliver("z2m/boiler/receiver", JSON.stringify({system_mode_heat: "heat", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 18}));
  await settle();
  await receive(first, {heating: {kind: "request", channel: "heat", id: "late", generation: 1, origin: "frost", boost: {minutes: 60, setpointC: 8}}});
  assert.ok(first.context().get("state"), "saved");
  await close(first);
  // Back two hours later.
  t.mock.timers.tick(2 * 3_600_000);
  const device = new Device(config);
  t.after(() => close(device));
  const results = () => (device.sent as Array<Array<Array<{heating?: {kind?: string; id?: string; outcome?: string}}> | null>>)
    .flatMap((envelope) => envelope?.[0] ?? []).map((msg) => msg.heating).filter((heating) => heating?.kind === "result");
  assert.deepEqual(results(), [], "nothing sent as it starts");
  t.mock.timers.tick(1);
  await settle();
  assert.deepEqual(results().map((result) => [result!.id, result!.outcome]), [["late", "failed"]]);

  // Frost's override, saved: a redeploy of the heating node keeps it, and restores off once warm.
  const {Constructor: Heating} = runtime(registerHeating, {}, STORE);
  const heatingConfig = {id: "heating-override", frostBelowC: "7", dryRun: false};
  const before = new Heating(heatingConfig);
  const reading = (mode: string, displayMode: string, setpointC: number | null, temperatureC: number) => ({heating: {kind: "observed", channel: "heat", temperatureC, setpointC, mode,
    displayMode, running: false, hold: displayMode === "heat", boost: false, targetOff: setpointC === null, observedAt: new Date().toISOString(), lastSeenAt: null}});
  await receive(before, reading("off", "off", null, 12));
  const requestsOf = (node: RuntimeNode, sent: unknown[]) => [...sent, ...(node.sent as unknown[])].map((envelope) => Array.isArray(envelope) ? envelope[1] : null)
    .filter((msg): msg is {heating: Record<string, unknown>} => (msg as {heating?: {kind?: unknown}} | null)?.heating?.kind === "request").map((msg) => msg.heating);
  const asked = requestsOf(before, await receive<unknown[]>(before, reading("off", "off", null, 5)));
  assert.deepEqual(asked.map(({mode, setpointC}) => [mode, setpointC]), [["heat", 8]]);
  await receive(before, {heating: {kind: "result", channel: "heat", id: asked[0]!.id, generation: asked[0]!.generation, outcome: "confirmed", at: new Date().toISOString()}});
  await receive(before, reading("heat", "heat", 8, 5));
  await close(before);
  const after = new Heating(heatingConfig);
  t.after(() => close(after));
  const restore = requestsOf(after, await receive<unknown[]>(after, reading("heat", "heat", 8, 8.5)));
  assert.deepEqual(restore.map(({mode}) => mode), ["off"]);
});

test("the heating node ends its own boost or hold the receiver didn't keep, once, with a request of its own; never shows it running; a wall-made boost is left alone (8.1.1)", async (t) => {
  process.env.TZ = "Europe/London";
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 24, 11, 25).getTime()});
  const reading = (fields: Record<string, unknown>) => ({heating: {kind: "observed", channel: "heat", temperatureC: 18, running: false, mode: "heat", hold: false,
    holdDurationMin: 0, displayMode: "auto", boost: false, boostMinutesLeft: null, setpointC: null, targetOff: true, observedAt: new Date().toISOString(), lastSeenAt: null,
    ...fields}});
  // Boosting from auto, as the device node says: auto follows.
  const boosting = (setpointC: number | null) => reading({mode: "emergency_heating", hold: true, holdDurationMin: 30, displayMode: "heat", boost: true, boostMinutesLeft: 30,
    setpointC, targetOff: setpointC === null, thenMode: "auto", thenSetpointC: null});
  const setup = async (id: string) => {
    const broker = fakeBroker();
    builtNodes.set(`broker-${id}`, broker);
    const heating = new (runtime(registerHeating).Constructor)({id, area: "House", homeAssistant: "discovery", broker: `broker-${id}`, dryRun: true});
    t.after(() => close(heating));
    assert.deepEqual(heating.errors, []);
    broker.connect();
    await settle();
    const requests = () => (heating.sent as Array<Array<{heating: Record<string, unknown>} | null> | Record<string, unknown>>)
      .map((envelope) => Array.isArray(envelope) ? envelope[1] : null).filter(Boolean).map((msg) => msg!.heating);
    const sendAll = async (msg: Record<string, unknown>) => (heating.sent as unknown[]).push(...await receive<unknown>(heating, msg));
    const override = () => broker.published.filter(({topic}) => topic.startsWith("home/house/heating/override")).reduce<Record<string, string>>((last, {topic, payload}) =>
      ({...last, [topic.split("/").slice(3).join("/")]: payload}), {});
    const boostState = () => broker.published.filter(({topic}) => topic === "home/house/heating/boost/state").at(-1)?.payload;
    return {broker, heating, requests, sendAll, override, boostState};
  };
  const result = (request: Record<string, unknown>, outcome: string, reason: string | null) =>
    ({heating: {kind: "result", channel: "heat", id: request.id, generation: request.generation, request: "boost", outcome, reason, observedAt: new Date().toISOString()}});

  // The incident: a boost to 21.5 °C, which the receiver took and then dropped to its off period's 1 °C; the device node fails it.
  const a = await setup("heating-kept-a");
  await a.sendAll(reading({}));
  a.broker.deliver("home/house/heating/boost/set", JSON.stringify({minutes: 30, setpointC: 21.5}));
  await settle();
  const boost = a.requests().at(-1)!;
  assert.deepEqual(boost.boost, {minutes: 30, setpointC: 21.5});
  await a.sendAll(boosting(21.5));
  await a.sendAll(boosting(null));
  // Not shown as a running boost at a temperature the receiver isn't holding.
  assert.deepEqual([a.override()["override/state"], a.override()["override/attributes"], a.boostState()], ["unknown", JSON.stringify({now: null, then: null, next: null}), "None"]);
  await a.sendAll(result(boost, "failed", "setpoint-not-kept"));
  const end = a.requests().at(-1)!;
  assert.deepEqual({...end, id: "?", generation: "?"}, {kind: "request", channel: "heat", id: "?", generation: "?", origin: "node", reason: "setpoint-not-kept", endBoost: true});
  assert.equal(a.heating.warnings.filter((warning) => /the receiver didn't keep the boost's 21.5 °C; ended/.test(String(warning))).length, 1);
  assert.match((a.heating.statuses.at(-1) as {text: string}).text, /boost not kept: ended/);
  // Once: more readings ask nothing more, and Override stays unknown until it's ended.
  await a.sendAll(boosting(null));
  assert.equal(a.requests().filter((request) => "endBoost" in request).length, 1);
  assert.equal(a.override()["override/state"], "unknown");
  await a.sendAll(reading({}));
  assert.equal(a.override()["override/state"], "schedule");

  // Confirmed, then later the receiver drops the setpoint: ended too. And a hold the same way.
  for (const ask of [{minutes: 30, setpointC: 22}, null]) {
    const b = await setup(`heating-kept-${ask ? "b" : "c"}`);
    await b.sendAll(reading({displayMode: "auto", targetOff: false, setpointC: 20}));
    if (ask) b.broker.deliver("home/house/heating/boost/set", JSON.stringify(ask));
    else {
      // The schedule's next change at 16:30: a Target change in auto is a hold until then.
      await b.sendAll({heating: {kind: "schedule", channel: "heat", observedAt: new Date().toISOString(), currentSetpointC: 20, nextSetpointC: 16,
        nextChangeAt: new Date(2026, 11, 24, 16, 30).toISOString(), currentOff: false, nextOff: false}});
      b.broker.deliver("home/house/heating/target/set", "22");
    }
    await settle();
    const own = b.requests().at(-1);
    assert.ok(own && (ask ? "boost" in own : "hold" in own), ask ? "the boost was asked" : "the hold was asked");
    await b.sendAll(boosting(22));
    await b.sendAll(result(own, "confirmed", null));
    assert.equal(b.override()["override/state"], "hold" in own ? "hold" : "boost");
    assert.equal(b.requests().filter((request) => "endBoost" in request).length, 0, "kept: nothing ended");
    // A person turns the wall thermostat to 23 °C during it: theirs, shown as read, never ended.
    await b.sendAll(boosting(23));
    assert.equal(b.requests().filter((request) => "endBoost" in request).length, 0, "a person's change: not ended");
    // Now: the person's 23 °C, from when the node asked; then: the schedule, as End boost, with what the node knows of it (the hold's schedule
    // reading: its target and next change; nothing for the boost's); next: not said.
    const kind = "hold" in own ? "hold" : "boost";
    const {now, then, next} = JSON.parse(b.override()["override/attributes"]!);
    assert.deepEqual([b.override()["override/state"], now.kind, now.target_c, now.off, now.from, then, next], [kind, kind, 23, false, new Date(2026, 11, 24, 11, 25).toISOString(),
      ask ? {kind: "schedule", target_c: null, off: null, from: null, until: null}
        : {kind: "schedule", target_c: 20, off: false, from: null, until: new Date(2026, 11, 24, 16, 30).toISOString()}, null]);
    // Back to the schedule's off: not kept, ended.
    await b.sendAll(boosting(null));
    assert.deepEqual(b.requests().filter((request) => "endBoost" in request).map(({origin, reason}) => [origin, reason]), [["node", "setpoint-not-kept"]]);
    assert.ok(b.heating.warnings.some((warning) => new RegExp(`didn't keep the ${"hold" in own ? "hold" : "boost"}'s 22 °C; ended`).test(String(warning))));
  }

  // A boost made on the wall, at 1 °C: reported as read, never ended.
  const d = await setup("heating-kept-d");
  await d.sendAll(reading({}));
  await d.sendAll(boosting(null));
  await d.sendAll(boosting(null));
  assert.equal(d.requests().length, 0);
  assert.equal(d.override()["override/state"], "boost");
});

test("a Boost repeated with the requestId of the boost in hand is the same request: not asked again, its end kept; after it ends or fails, or with another id or none, a new one (9.0)", async (t) => {
  process.env.TZ = "Europe/London";
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 26, 11, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-dup", broker);
  const {Constructor} = runtime(registerHeating, {}, STORE);
  const config = {id: "heating-dup", area: "House", homeAssistant: "discovery", broker: "broker-dup"};
  const start = async () => {
    const node = new Constructor(config);
    assert.deepEqual(node.errors, []);
    broker.connect();
    await settle();
    return node;
  };
  let heating = await start();
  const requests = () => (heating.sent as Array<Array<{heating: Record<string, unknown>} | null>>).map((envelope) => Array.isArray(envelope) ? envelope[1] : null)
    .filter(Boolean).map((msg) => msg!.heating);
  const send = async (msg: Record<string, unknown>) => (heating.sent as unknown[]).push(...await receive<unknown>(heating, msg));
  const boost = async (body: Record<string, unknown>, topic = "home/house/heating/boost/set") => {
    broker.deliver(topic, JSON.stringify(body));
    await settle();
  };
  const reading = (fields: Record<string, unknown> = {}) => ({heating: {kind: "observed", channel: "heat", temperatureC: 18, running: false, mode: "heat", hold: false,
    holdDurationMin: 0, displayMode: "auto", boost: false, boostMinutesLeft: null, setpointC: 20, targetOff: false, observedAt: new Date().toISOString(), lastSeenAt: null, ...fields}});
  const boosting = reading({mode: "emergency_heating", hold: true, displayMode: "heat", boost: true, boostMinutesLeft: 30, setpointC: 21.5, thenMode: "auto", thenSetpointC: null});
  const result = (request: Record<string, unknown>, outcome: string, reason: string | null = null) => ({heating: {kind: "result", channel: "heat", id: request.id,
    generation: request.generation, request: "boost 30 min at 21.5°C", outcome, reason, origin: "control", observedAt: new Date().toISOString()}});
  const lastRequest = () => JSON.parse(broker.published.filter(({topic}) => topic === "home/house/heating/request/state").at(-1)!.payload) as Record<string, unknown>;
  const ends = () => broker.published.filter(({topic}) => topic === "home/house/heating/override-ends/state").at(-1)?.payload;
  const duplicates = (node: typeof heating) => ((node.context().get("trace") ?? []) as Array<{outcome: string; details: {requestId?: string}}>)
    .filter(({outcome}) => outcome === "duplicate").map(({details}) => details.requestId);
  await send(reading());

  // Card X boosts; the same again while it's pending (asked, then sent): one request, one write. Its answer stays on Last request.
  await boost({minutes: 30, setpointC: 21.5, requestId: "card-x"});
  const first = requests().at(-1)!;
  await boost({minutes: 30, setpointC: 21.5, requestId: "card-x"});
  await send(result(first, "sent"));
  // Other minutes under the same id: the same request, the first stands.
  await boost({minutes: 90, setpointC: 22, requestId: "card-x"});
  assert.equal(requests().length, 1);
  assert.deepEqual([lastRequest().id, lastRequest().requestId, lastRequest().outcome], [first.id, "card-x", "sending"]);
  // Confirmed and running: still one, and its end unchanged, five minutes later.
  await send(result(first, "confirmed"));
  await send(boosting);
  const endsAt = ends();
  assert.equal(endsAt, new Date(2026, 11, 26, 11, 30).toISOString());
  t.mock.timers.tick(5 * 60_000);
  await boost({minutes: 30, setpointC: 21.5, requestId: "card-x"});
  assert.deepEqual([requests().length, ends(), lastRequest().outcome], [1, endsAt, "confirmed"]);
  // Said as a duplicate, never as a refusal.
  assert.deepEqual(duplicates(heating), ["card-x", "card-x", "card-x"]);
  assert.deepEqual(heating.warnings, []);

  // A redeploy keeps what's in hand, its ask kept with it: the same again is still the same request.
  const saved: unknown = heating.context().get("state");
  assert.ok(saved && typeof saved === "object" && "command" in saved);
  assert.equal(restoreCommand(saved.command)?.ask, "boost");
  await close(heating);
  heating = await start();
  t.after(() => close(heating));
  await boost({minutes: 30, setpointC: 21.5, requestId: "card-x"});
  assert.deepEqual([requests().length, duplicates(heating)], [0, ["card-x", "card-x", "card-x", "card-x"]]);

  // It ends (the receiver back on its schedule): the same id is a new boost.
  await send(reading());
  await boost({minutes: 30, setpointC: 21.5, requestId: "card-x"});
  assert.equal(requests().length, 1);
  // It fails: the same id again is a new boost.
  await send(result(requests().at(-1)!, "failed", "no-read-back"));
  await boost({minutes: 30, setpointC: 21.5, requestId: "card-x"});
  assert.equal(requests().length, 2);
  // Another id while that one's in hand: a new boost, which supersedes it.
  await boost({minutes: 30, setpointC: 21.5, requestId: "card-y"});
  assert.deepEqual([requests().length, lastRequest().requestId], [3, "card-y"]);
  // The same id on another control (a Mode carrying the boost's id): its own request.
  await boost({mode: "heat", requestId: "card-y"}, "home/house/heating/mode/set");
  assert.deepEqual([requests().length, "mode" in requests().at(-1)!], [4, true]);
  // No id, twice: two boosts, as before.
  await boost({minutes: 30, setpointC: 21.5});
  await boost({minutes: 30, setpointC: 21.5});
  assert.equal(requests().length, 6);
  assert.deepEqual(heating.warnings, []);

  // Hot water's Boost 60 the same way.
  const water = new (runtime(registerHotWater).Constructor)({id: "water-dup", area: "House", homeAssistant: "discovery", broker: "broker-dup"});
  t.after(() => close(water));
  await settle();
  const waterRequests = () => (water.sent as Array<Array<{heating: Record<string, unknown>} | null>>).map((envelope) => Array.isArray(envelope) ? envelope[1] : null)
    .filter(Boolean).map((msg) => msg!.heating);
  (water.sent as unknown[]).push(...await receive<unknown>(water, {heating: {kind: "observed", channel: "water", mode: "auto", running: false, hold: false, holdDurationMin: 0,
    displayMode: "auto", boost: false, boostMinutesLeft: null, observedAt: new Date().toISOString(), lastSeenAt: null}}));
  await boost({minutes: 60, requestId: "card-w"}, "home/house/hot-water/boost/set");
  await boost({minutes: 60, requestId: "card-w"}, "home/house/hot-water/boost/set");
  assert.deepEqual([waterRequests().length, duplicates(water), water.warnings], [1, ["card-w"], []]);
});

test("Last request: each channel's last request and its outcome, retained, for a frontend to wait on; refusals too; its requestId echoed; kept across a restart (8.1.1)", async (t) => {
  process.env.TZ = "Europe/London";
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 24, 13, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-last", broker);
  const {Constructor} = runtime(registerHeating, {}, STORE);
  const config = {id: "heating-last", area: "House", homeAssistant: "discovery", broker: "broker-last"};
  const heating = new Constructor(config);
  assert.deepEqual(heating.errors, []);
  broker.connect();
  await settle();
  const last = () => {
    const payload = broker.published.filter(({topic}) => topic === "home/house/heating/request/state").at(-1)?.payload;
    return payload === undefined || payload === "None" ? payload : JSON.parse(payload) as Record<string, unknown>;
  };
  // Announced, always, and None before any request.
  const entity = broker.published.filter(({topic}) => topic === "homeassistant/sensor/nrha_heating-last_heating_last_request/config").map(({payload}) => JSON.parse(payload)).at(-1);
  assert.deepEqual([entity?.name, entity?.state_topic, entity?.json_attributes_topic, entity?.unique_id],
    ["Last request", "home/house/heating/request/state", "home/house/heating/request/state", "nrha_heating-last_heating_last_request"]);
  assert.equal(last(), "None");
  const requests = () => (heating.sent as Array<Array<{heating: Record<string, unknown>} | null>>).map((envelope) => Array.isArray(envelope) ? envelope[1] : null)
    .filter(Boolean).map((msg) => msg!.heating);
  const send = async (msg: Record<string, unknown>) => (heating.sent as unknown[]).push(...await receive<unknown>(heating, msg));
  await send({heating: {kind: "observed", channel: "heat", temperatureC: 18, running: false, mode: "heat", hold: false, holdDurationMin: 0, displayMode: "auto",
    boost: false, boostMinutesLeft: null, setpointC: 20, targetOff: false, observedAt: new Date().toISOString(), lastSeenAt: null}});
  // A parse refusal: refused, what was sent, why; its requestId echoed.
  broker.deliver("home/house/heating/boost/set", JSON.stringify({minutes: 30, requestId: "card-1"}));
  await settle();
  assert.deepEqual({...last() as object, at: "?"}, {id: null, requestId: "card-1", request: 'boost {"minutes":30,"requestId":"card-1"}', origin: "control",
    outcome: "refused", reason: 'a heating boost is JSON {"minutes": 1 to 360, "setpointC": 5 to 32 °C in half degrees}: setpointC missing', at: "?"});
  // A requestId over 64 characters: refused, visibly.
  broker.deliver("home/house/heating/boost/set", JSON.stringify({minutes: 30, setpointC: 21.5, requestId: "x".repeat(65)}));
  await settle();
  assert.deepEqual([(last() as Record<string, unknown>).outcome, (last() as Record<string, unknown>).reason], ["refused", "a requestId is a string of 1 to 64 characters"]);
  assert.equal(requests().length, 0);
  // A boost with its requestId: requested, then each result for it, the id echoed throughout.
  broker.deliver("home/house/heating/boost/set", JSON.stringify({minutes: 30, setpointC: 21.5, requestId: "card-2"}));
  await settle();
  const asked = requests().at(-1)!;
  assert.deepEqual([(last() as Record<string, unknown>).outcome, (last() as Record<string, unknown>).requestId, (last() as Record<string, unknown>).request,
    (last() as Record<string, unknown>).id], ["requested", "card-2", "boost 30 min at 21.5°C", asked.id]);
  const result = (outcome: string, reason: string | null) => ({heating: {kind: "result", channel: "heat", id: asked.id, generation: asked.generation,
    request: "boost 30 min at 21.5°C", outcome, reason, origin: "control", observedAt: new Date().toISOString()}});
  await send(result("sent", null));
  assert.equal((last() as Record<string, unknown>).outcome, "sending");
  const publishedBefore = broker.published.length;
  await send(result("failed", "setpoint-not-kept"));
  // Its failure published, with the caller's requestId; then the node's own ending of it is the last request: origin node.
  const since = broker.published.slice(publishedBefore).filter(({topic}) => topic === "home/house/heating/request/state").map(({payload}) => JSON.parse(payload));
  assert.deepEqual(since.map(({outcome, reason, requestId, origin}) => [outcome, reason, requestId, origin]),
    [["failed", "setpoint-not-kept", "card-2", "control"], ["requested", null, null, "node"]]);
  const end = requests().at(-1)!;
  await send({heating: {kind: "result", channel: "heat", id: end.id, generation: end.generation, request: "end boost", outcome: "confirmed", reason: null, origin: "node",
    observedAt: new Date().toISOString()}});
  assert.deepEqual([(last() as Record<string, unknown>).outcome, (last() as Record<string, unknown>).requestId], ["confirmed", null]);
  // A device refusal (a hot water boost under 60 minutes on the hot water node) reaches the same way: as its result says.
  const {Constructor: Water} = runtime(registerHotWater);
  const water = new Water({id: "water-last", area: "House", homeAssistant: "discovery", broker: "broker-last"});
  t.after(() => close(water));
  await settle();
  await receive(water, {heating: {kind: "result", channel: "water", id: "w1", generation: 1, request: "boost 30 min", outcome: "refused",
    reason: "this receiver boosts hot water for exactly 60 minutes", origin: "flow", observedAt: new Date().toISOString()}});
  const waterLast = JSON.parse(broker.published.filter(({topic}) => topic === "home/house/hot-water/request/state").at(-1)!.payload);
  assert.deepEqual([waterLast.outcome, waterLast.reason, waterLast.origin], ["refused", "this receiver boosts hot water for exactly 60 minutes", "flow"]);
  // Kept across a restart (with a store): published again as it starts.
  await close(heating);
  const before = broker.published.length;
  const again = new Constructor(config);
  t.after(() => close(again));
  await settle();
  const republished = broker.published.slice(before).filter(({topic}) => topic === "home/house/heating/request/state").at(-1);
  assert.deepEqual([JSON.parse(republished!.payload).outcome, JSON.parse(republished!.payload).id], ["confirmed", end.id]);
  // Retained, so cleared with the rest.
  assert.ok(heatingRetainedTopics({topicRoot: "home", area: "House", name: "heating", label: "Heating", publishState: true, discovery: true,
    discoveryPrefix: "homeassistant", nodeId: "heating-last", idScheme: "node"}).includes("home/house/heating/request/state"));
});

test("the week through the heating node: a schedule reading's week is kept and published on schedule/state, retained; None before (8.2)", async (t) => {
  const broker = fakeBroker();
  builtNodes.set("broker-week", broker);
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-week", area: "House", homeAssistant: "discovery", broker: "broker-week"});
  t.after(() => close(heating));
  assert.deepEqual(heating.errors, []);
  broker.connect();
  await settle();
  const published = () => broker.published.filter(({topic}) => topic === "home/house/heating/schedule/state").at(-1);
  assert.deepEqual([published()?.payload, published()?.retain], ["None", true]);
  const day = (name: string) => ({day: name, steps: [{from: "00:00", setpointC: null, off: true}, {from: "06:30", setpointC: 20, off: false}]});
  const week = {source: "receiver", days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(day), readAt: "2026-12-24T11:59:00.000Z"};
  await receive(heating, {heating: {kind: "schedule", channel: "heat", currentSetpointC: 20, nextSetpointC: null, nextChangeAt: null, currentOff: false, nextOff: null,
    week, observedAt: "2026-12-24T11:59:00.000Z"}});
  assert.deepEqual(JSON.parse(published()!.payload), week);
  // A reading after: still kept, not dropped from the node's state.
  await receive(heating, {heating: {kind: "reported", channel: "heat", observedAt: new Date().toISOString(), lastSeenAt: null}});
  assert.deepEqual(JSON.parse(published()!.payload), week);
});

test("every control takes a requestId as JSON, echoed on its Last request: a Target in auto becomes a hold carrying it to setpoint-not-kept; plain forms unchanged (8.2.1)", async (t) => {
  process.env.TZ = "Europe/London";
  t.mock.timers.enable({apis: ["Date", "setTimeout"], now: new Date(2026, 11, 24, 16, 0).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-ids", broker);
  const heating = new (runtime(registerHeating).Constructor)({id: "heating-ids", area: "House", homeAssistant: "discovery", broker: "broker-ids"});
  t.after(() => close(heating));
  assert.deepEqual(heating.errors, []);
  broker.connect();
  await settle();
  const history = () => broker.published.filter(({topic, payload}) => topic === "home/house/heating/request/state" && payload !== "None").map(({payload}) => JSON.parse(payload));
  const last = () => history().at(-1)!;
  const requests = () => (heating.sent as Array<Array<{heating: Record<string, unknown>} | null>>).map((envelope) => Array.isArray(envelope) ? envelope[1] : null)
    .filter(Boolean).map((msg) => msg!.heating);
  const send = async (msg: Record<string, unknown>) => (heating.sent as unknown[]).push(...await receive<unknown>(heating, msg));
  const press = async (path: string, payload: string) => {
    broker.deliver(`home/house/heating/${path}/set`, payload);
    await settle();
  };
  const result = (request: Record<string, unknown>, outcome: string, reason: string | null) => ({heating: {kind: "result", channel: "heat", id: request.id,
    generation: request.generation, request: "?", outcome, reason, origin: "control", observedAt: new Date().toISOString()}});
  // On auto, with the schedule's next change at 22:00.
  await send({heating: {kind: "observed", channel: "heat", temperatureC: 18, running: false, mode: "heat", hold: false, holdDurationMin: 0, displayMode: "auto",
    boost: false, boostMinutesLeft: null, setpointC: 20, targetOff: false, observedAt: new Date().toISOString(), lastSeenAt: null}});
  await send({heating: {kind: "schedule", channel: "heat", observedAt: new Date().toISOString(), currentSetpointC: 20, nextSetpointC: 16,
    nextChangeAt: new Date(2026, 11, 24, 22, 0).toISOString(), currentOff: false, nextOff: false}});
  // A Target as JSON: a hold until 22:00, its requestId on the request's Last request.
  await press("target", JSON.stringify({target: 21.5, requestId: "t-1"}));
  const hold = requests().at(-1)!;
  assert.ok("hold" in hold);
  assert.deepEqual([last().requestId, last().outcome, last().id], ["t-1", "requested", hold.id]);
  // The receiver didn't keep it: failed, setpoint-not-kept, still with its id.
  await send(result(hold, "failed", "setpoint-not-kept"));
  assert.ok(history().some((entry) => entry.id === hold.id && entry.outcome === "failed" && entry.reason === "setpoint-not-kept" && entry.requestId === "t-1"));
  // Mode as JSON, confirmed, with its id; then plain text, as before, with none.
  await press("mode", JSON.stringify({mode: "auto", requestId: "m-1"}));
  const mode = requests().at(-1)!;
  assert.deepEqual(mode.mode, "auto");
  await send(result(mode, "confirmed", null));
  assert.deepEqual([last().outcome, last().requestId], ["confirmed", "m-1"]);
  await press("mode", "auto");
  assert.deepEqual([last().outcome, last().requestId], ["requested", null]);
  // End boost as JSON and as PRESS.
  await press("end-boost", JSON.stringify({requestId: "e-1"}));
  assert.deepEqual(["endBoost" in requests().at(-1)!, last().requestId], [true, "e-1"]);
  await press("end-boost", "PRESS");
  assert.deepEqual(["endBoost" in requests().at(-1)!, last().requestId], [true, null]);
  // Refused at parse, with its id where it can be read; an over-long id refused without one.
  const asked = requests().length;
  await press("target", JSON.stringify({target: 21.3, requestId: "t-2"}));
  assert.deepEqual([last().outcome, last().requestId, last().reason], ["refused", "t-2", "a target is 5 to 32 °C in half degrees, not \"21.3\""]);
  await press("mode", JSON.stringify({mode: "auto", requestId: "x".repeat(65)}));
  assert.deepEqual([last().outcome, last().requestId, last().reason], ["refused", null, "a requestId is a string of 1 to 64 characters"]);
  assert.equal(requests().length, asked, "nothing asked for either");
});
