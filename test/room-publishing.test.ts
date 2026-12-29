"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {transitionRoom, type RoomConfig} from "../lib/room-controller";
import {publishRoom, roomAnnouncement, roomLightRequest, roomLightSetTopics, roomRetainedTopics, roomStartingOutputs} from "../lib/room-publishing";
import {houseRetainedTopics} from "../lib/house-schedule-publishing";

const config: RoomConfig & {topicRoot: string} = {
  topicRoot: "home",
  area: "kitchen",
  displayName: "Kitchen",
  targets: [{id: "cooking"}],
  initialTransitionSeconds: 1
};
const now = new Date("2026-06-21T12:00:00Z");
test("the room controller decides about lights only; publishing adds the topics", () => {
  const decided = transitionRoom(undefined, {lighting: {kind: "startup"}}, config, now);
  assert.deepEqual(decided.outputs, [], "no topics from the controller itself");
  assert.deepEqual(decided.controlChanged, []);
  // Its light entities cleared, as Home Assistant lights are off.
  assert.deepEqual(publishRoom(undefined, {lighting: {kind: "startup"}}, config, now).outputs.map(({topic, payload}) => (payload === "" ? "clear " : "") + topic), [
    "homeassistant/sensor/kitchen_cooking_control/config",
    "clear homeassistant/light/kitchen_cooking_light/config",
    "clear homeassistant/light/kitchen_lights/config",
    "home/kitchen/lighting/availability",
    "home/kitchen/lighting/cooking/control"
  ]);
  // The controller reports which lights' control changed; publishing names the topic.
  const overridden = transitionRoom(undefined, {lighting: {kind: "intent", state: "ON", targets: ["cooking"], owner: "theatre"}}, config, now);
  assert.deepEqual(overridden.controlChanged, ["cooking"]);
  assert.deepEqual(overridden.outputs, [], "its light command goes to the light's adapter, not to MQTT");
  assert.deepEqual(overridden.commands.map(({kind, target}) => [kind, target]), [["command", "cooking"]]);
});

test("as the flows start, the room announces its entries, then its availability; never the circadian policy's", () => {
  const topics = (settings: typeof config & {discovery?: boolean; publishState?: boolean; idScheme?: "node"; nodeId?: string}) =>
    roomStartingOutputs(settings).map(({topic, payload}) => (payload === "" ? "clear " : "") + topic);
  assert.deepEqual(topics(config), ["homeassistant/sensor/kitchen_cooking_control/config", "clear homeassistant/light/kitchen_cooking_light/config",
    "clear homeassistant/light/kitchen_lights/config", "home/kitchen/lighting/availability"]);
  // Discovery off: its entries are removed only at the startup message.
  assert.deepEqual(topics({...config, discovery: false}), ["home/kitchen/lighting/availability"]);
  assert.ok(publishRoom(undefined, {lighting: {kind: "startup"}}, {...config, discovery: false}, now).outputs
    .some(({topic, payload}) => topic === "homeassistant/sensor/kitchen_cooking_control/config" && payload === ""));
  assert.deepEqual(topics({...config, publishState: false, discovery: false}), []);
  assert.deepEqual(topics({...config, area: ""}), []);
});

test("the circadian lighting policy's state topics are never the room's", () => {
  assert.ok(!publishRoom(undefined, {lighting: {kind: "startup"}}, config, now).outputs.some(({topic}) => /\/(circadian|sleep|wake-time|bed-time)\/state$/.test(topic)));
});

test("a house and a room of the same name don't share topics: the room's clear leaves the house's alone", () => {
  const room = {...config, area: "hall"};
  const cleared = publishRoom(undefined, {lighting: {kind: "startup"}}, room, now).outputs.filter(({payload}) => payload === "").map(({topic}) => topic);
  const houseTopics = houseRetainedTopics({topicRoot: "home", area: "hall", publishState: true, discovery: true, discoveryPrefix: "homeassistant", nodeId: "house1", idScheme: "node"});
  assert.ok(houseTopics.includes("home/hall/schedule/wake-time/state"), houseTopics.join());
  assert.deepEqual(cleared.filter((topic) => houseTopics.includes(topic)), []);
});

test("a light's availability is shown on its control state and counted in the status, and changes nothing else", () => {
  const publishing = {...config, publishState: true};
  const lit = publishRoom(undefined, {lighting: {kind: "intent", state: "ON", targets: ["cooking"], source: "wall", manual: true}}, publishing, now).state;
  const offline = publishRoom(lit, {light: {kind: "availability", target: "cooking", online: false}}, publishing, now);
  assert.deepEqual(offline.outputs, [{topic: "home/kitchen/lighting/cooking/control", payload: {state: "manual", owner: null, available: false}, retain: true}]);
  assert.deepEqual(offline.commands, [], "no command");
  assert.deepEqual([offline.status.offlineCount, offline.state.control, offline.state.desired], [1, lit.control, lit.desired]);
  // The same again: nothing to publish.
  assert.deepEqual(publishRoom(offline.state, {light: {kind: "availability", target: "cooking", online: false}}, publishing, now).outputs, []);
  const back = publishRoom(offline.state, {light: {kind: "availability", target: "cooking", online: true}}, publishing, now);
  assert.deepEqual([back.status.offlineCount, (back.outputs[0]!.payload as {available: boolean}).available], [0, true]);
});

test("Home Assistant lights: a light entity for each light and one for the room, on and off only; off, only empty clears of them", () => {
  const room = {...config, targets: [{id: "cooking"}, {id: "dining"}], discoveryPrefix: "homeassistant", publishState: true, discovery: true};
  const startup = (settings: typeof room & {lightEntities?: boolean}) => publishRoom(undefined, {lighting: {kind: "startup"}}, settings, now).outputs;
  const lights = startup({...room, lightEntities: true}).filter(({topic}) => topic.startsWith("homeassistant/light/"));
  assert.deepEqual(lights.map(({topic}) => topic), [
    "homeassistant/light/kitchen_cooking_light/config", "homeassistant/light/kitchen_dining_light/config", "homeassistant/light/kitchen_lights/config"]);
  const [cooking, , whole] = lights.map(({payload}) => payload as Record<string, unknown>);
  assert.deepEqual([cooking!.command_topic, cooking!.state_topic, cooking!.json_attributes_topic, cooking!.availability_topic],
    ["home/kitchen/lighting/cooking/set", "home/kitchen/lighting/cooking/state", "home/kitchen/lighting/cooking/control", "home/kitchen/lighting/availability"]);
  assert.deepEqual([whole!.name, whole!.command_topic, whole!.state_topic], ["Kitchen lights", "home/kitchen/lighting/set", "home/kitchen/lighting/state"]);
  // On and off only: nothing for brightness, colour or transition.
  assert.ok(!Object.keys(cooking!).some((key) => /bright|color|colour|transition|effect|schema/.test(key)), Object.keys(cooking!).join());
  // Off (unset), discovery on: the same entries as empty clears, nothing kept; no state topics, no set topics.
  const off = startup(room);
  assert.deepEqual(off.filter(({topic}) => topic.startsWith("homeassistant/light/")).map(({payload, retain}) => [payload, retain]), [["", true], ["", true], ["", true]]);
  assert.ok(!off.some(({topic}) => /\/(state|set)$/.test(topic)), off.map(({topic}) => topic).join());
  assert.ok(!roomRetainedTopics(room).some((topic) => topic.endsWith("/state")));
  assert.deepEqual(roomLightSetTopics(room), []);
  assert.deepEqual(roomLightSetTopics({...room, lightEntities: true}), ["home/kitchen/lighting/cooking/set", "home/kitchen/lighting/dining/set", "home/kitchen/lighting/set"]);
  // With discovery off but state on: set and state topics, the entities removed.
  const stateOnly = {...room, discovery: false, lightEntities: true};
  assert.ok(startup(stateOnly).filter(({topic}) => topic.startsWith("homeassistant/light/")).every(({payload}) => payload === ""));
  assert.equal(roomLightSetTopics(stateOnly).length, 3);
});

test("Home Assistant lights: each light's power as it reports it, and the room's ON while any is on; only changes are published", () => {
  const room = {...config, targets: [{id: "cooking"}, {id: "dining"}], publishState: true, lightEntities: true};
  const reading = (target: string, on: boolean) => ({light: {kind: "observed", target, on, fields: ["state"], observedAt: now.toISOString()}});
  const states = (outputs: Array<{topic: string; payload: unknown}>) => outputs.filter(({topic}) => topic.endsWith("/state")).map(({topic, payload}) => `${topic} ${String(payload)}`);
  // Nothing reported yet: no state.
  const started = publishRoom(undefined, {lighting: {kind: "startup"}}, room, now);
  assert.deepEqual(states(started.outputs), []);
  const cookingOn = publishRoom(started.state, reading("cooking", true), room, now);
  assert.deepEqual(states(cookingOn.outputs), ["home/kitchen/lighting/cooking/state ON", "home/kitchen/lighting/state ON"]);
  // Dining off: the room stays ON, unpublished.
  const diningOff = publishRoom(cookingOn.state, reading("dining", false), room, now);
  assert.deepEqual(states(diningOff.outputs), ["home/kitchen/lighting/dining/state OFF"]);
  // The same again: nothing.
  assert.deepEqual(states(publishRoom(diningOff.state, reading("dining", false), room, now).outputs), []);
  // Cooking off too: the room OFF.
  const allOff = publishRoom(diningOff.state, reading("cooking", false), room, now);
  assert.deepEqual(states(allOff.outputs), ["home/kitchen/lighting/cooking/state OFF", "home/kitchen/lighting/state OFF"]);
  // A startup (or a broker's connect) publishes them all again.
  assert.deepEqual(states(roomAnnouncement(room, allOff.state)), ["home/kitchen/lighting/cooking/state OFF", "home/kitchen/lighting/dining/state OFF", "home/kitchen/lighting/state OFF"]);
});

test("Home Assistant lights: a tap is a person's intent from Home Assistant with its request ID, for its light or the whole room; anything else isn't used", () => {
  const room = {...config, targets: [{id: "cooking"}, {id: "dining"}], publishState: true, lightEntities: true};
  assert.deepEqual(roomLightRequest(room, "home/kitchen/lighting/dining/set", "OFF", "ha-1-1"),
    {event: {kind: "intent", state: "OFF", person: true, source: "home-assistant", requestId: "ha-1-1", targets: ["dining"]}});
  assert.deepEqual(roomLightRequest(room, "home/kitchen/lighting/set", " on ", "ha-1-2"),
    {event: {kind: "intent", state: "ON", person: true, source: "home-assistant", requestId: "ha-1-2"}});
  for (const [topic, payload, reason] of [
    ["home/kitchen/lighting/set", "TOGGLE", "not-on-or-off"],
    ["home/kitchen/lighting/pantry/set", "ON", "unknown-set-topic"]
  ] as const) {
    const tap = roomLightRequest(room, topic, payload, "ha-1-3");
    assert.ok("traces" in tap && tap.traces[0]!.reason === reason, JSON.stringify(tap));
  }
  // The room's intent: all its lights, as a person's (a light an owner holds changes too).
  const held = transitionRoom(undefined, {lighting: {kind: "intent", state: "ON", targets: ["cooking"], owner: "theatre"}}, room, now).state;
  const tap = roomLightRequest(room, "home/kitchen/lighting/set", "OFF", "ha-1-4") as {event: Record<string, unknown>};
  const off = transitionRoom(held, {lighting: tap.event}, room, now);
  assert.deepEqual(off.commands.map((command) => [command.target, (command as {state?: string}).state, (command as {source?: string}).source]),
    [["cooking", "OFF", "home-assistant"], ["dining", "OFF", "home-assistant"]]);
  assert.equal(off.state.control.cooking, undefined, "out of the theatre's hold");
  assert.deepEqual(off.answers.map(({requestId, outcome}) => [requestId, outcome]), [["ha-1-4", "accepted"]]);
});
