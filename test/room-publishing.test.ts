"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {transitionRoom, type RoomConfig} from "../lib/room-controller";
import {publishRoom, roomStartingOutputs} from "../lib/room-publishing";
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
  assert.deepEqual(publishRoom(undefined, {lighting: {kind: "startup"}}, config, now).outputs.map(({topic, payload}) => (payload === "" ? "clear " : "") + topic), [
    "homeassistant/sensor/kitchen_cooking_control/config",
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
  assert.deepEqual(topics(config), ["homeassistant/sensor/kitchen_cooking_control/config", "home/kitchen/lighting/availability"]);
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
