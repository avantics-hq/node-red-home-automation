"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {normaliseWledConfig, readWledState, transitionWled, type WledMessage, type WledState} from "../lib/wled";

const config = normaliseWledConfig({deviceTopic: "home/test/light/strip", target: "backlight"});
const at = (seconds: number) => new Date(Date.parse("2026-11-28T10:00:00Z") + seconds * 1000);
const apply = (state: Partial<WledState> | undefined, msg: WledMessage, seconds = 0) => transitionWled(state, msg, config, at(seconds));
const observe = {light: {kind: "observe", target: "backlight", refresh: true}} as WledMessage;

test("WLED settings: its device topic, which has no default, and its Target, required since 7.0", () => {
  assert.deepEqual(normaliseWledConfig({deviceTopic: " /wled/strip/ ", target: " backlight "}), {deviceTopic: "wled/strip", host: null, target: "backlight", onPreset: null});
  assert.deepEqual(normaliseWledConfig({deviceTopic: "wled/strip", host: " 192.0.2.10 ", target: "backlight"}),
    {deviceTopic: "wled/strip", host: "192.0.2.10", target: "backlight", onPreset: null});
  assert.equal(normaliseWledConfig({deviceTopic: "wled/strip", host: "192.0.2.7:8080", target: "b"}).host, "192.0.2.7:8080");
  assert.throws(() => normaliseWledConfig({deviceTopic: "wled/strip", host: "http://wled", target: "b"}), /host must be a host or host:port/);
  assert.throws(() => normaliseWledConfig({target: "b"}), /device topic is required/);
  assert.throws(() => normaliseWledConfig({deviceTopic: "wled/#", target: "b"}), /\+ or #/);
  // A node saved for the backlighting device messages (removed in 7.0) has none.
  assert.throws(() => normaliseWledConfig({deviceTopic: "wled/strip"}), /its Target is required since 7\.0/);
});

test("WLED speaks the light contract: commands, a result, readings naming the command", () => {
  let result = apply(undefined, {light: {kind: "command", target: "backlight", state: "ON", id: "backlighting:2:1"}});
  assert.deepEqual(result.publications, [{topic: "home/test/light/strip", payload: "ON"}]);
  assert.deepEqual(result.lights, [{kind: "command_result", target: "backlight", id: "backlighting:2:1", ok: true}]);
  // Its report shows that command, and names it.
  result = apply(result.state, {topic: "home/test/light/strip/g", payload: Buffer.from("128")}, 1);
  assert.deepEqual(result.lights, [{kind: "observed", target: "backlight", on: true, fields: [], showsLast: true, observedAt: at(1).toISOString(), id: "backlighting:2:1"}]);
  // Switched off elsewhere (0 is off): a reading that names no command.
  result = apply(result.state, {topic: "home/test/light/strip/g", payload: "0"}, 2);
  assert.deepEqual(result.lights, [{kind: "observed", target: "backlight", on: false, fields: [], showsLast: false, observedAt: at(2).toISOString()}]);
  result = apply(result.state, {light: {kind: "command", target: "backlight", state: "OFF", id: "backlighting:3:1"}}, 3);
  assert.equal(result.publications[0]?.payload, "OFF");
  // Another light's command: not its own.
  assert.equal(apply(undefined, {light: {kind: "command", target: "lamp", state: "ON", id: "x"}}).traces.at(-1)?.reason, "other-target");
});

test("observe is answered from WLED's last report while it is online; before any, and offline, it isn't", () => {
  let result = apply(undefined, observe);
  assert.deepEqual(result.lights, [], "no report since start");
  result = apply(result.state, {topic: "home/test/light/strip/g", payload: "200"}, 1);
  result = apply(result.state, observe, 5);
  assert.deepEqual(result.lights.map(({kind}) => kind), ["observed"]);
  result = apply(result.state, {topic: "home/test/light/strip/status", payload: "offline"}, 7);
  assert.deepEqual(result.lights, [{kind: "availability", target: "backlight", online: false}]);
  assert.deepEqual(apply(result.state, observe, 8).lights, []);
  result = apply(result.state, {light: {kind: "command", target: "backlight", state: "ON", id: "backlighting:3:1"}}, 9);
  assert.deepEqual([result.publications, result.lights], [[], [{kind: "command_result", target: "backlight", id: "backlighting:3:1", ok: false, reason: "unavailable"}]]);
  result = apply(result.state, {topic: "home/test/light/strip/status", payload: "online"}, 10);
  assert.equal(result.state.online, true);
});

test("other topics are ignored; a bad brightness is an error; a backlighting command (removed in 7.0) is ignored, traced", () => {
  const result = apply(undefined, {topic: "home/test/light/strip/c", payload: "#ff0000"});
  assert.equal(result.traces[0]?.reason, "other-topic");
  assert.throws(() => apply(undefined, {topic: "home/test/light/strip/g", payload: "bright"}), /brightness/);
  const removed = apply(undefined, {backlightingCommand: {operation: "set_power", generation: 3, power: "on"}});
  assert.deepEqual([removed.publications, removed.lights, removed.traces.map(({reason}) => reason)], [[], [], ["backlighting-command-removed"]]);
});

const withHost = normaliseWledConfig({deviceTopic: "home/test/light/strip", host: "192.0.2.10", target: "backlight"});
const applyHost = (state: Partial<WledState> | undefined, msg: WledMessage, seconds = 0) => transitionWled(state, msg, withHost, at(seconds));

test("with a Host, an observe with no report yet asks for an HTTP read, and its answer is the reading (#268)", () => {
  let result = applyHost(undefined, observe);
  assert.equal(result.read, true);
  assert.deepEqual(result.lights, []);
  result = applyHost(result.state, {wledState: {on: true, bri: 140}}, 1);
  assert.deepEqual(result.lights.map(({kind}) => kind), ["observed"]);
  assert.equal(result.state.power, "on");
  // Once it has a reading, an observe answers from it: no read.
  result = applyHost(result.state, observe, 2);
  assert.equal(result.read, false);
  assert.equal(result.lights.length, 1);
  // Off: on false, or brightness 0.
  for (const state of [{on: false, bri: 140}, {on: true, bri: 0}]) {
    assert.equal(applyHost(undefined, {wledState: state}, 3).state.power, "off");
  }
});

test("a WLED report that arrives while the HTTP read is in flight wins; without a Host nothing is read (#268)", () => {
  let result = applyHost(undefined, observe);
  result = applyHost(result.state, {topic: "home/test/light/strip/g", payload: "0"}, 1);
  result = applyHost(result.state, {wledState: {on: true, bri: 140}}, 2);
  assert.equal(result.state.power, "off");
  assert.deepEqual(result.lights, []);
  assert.equal(result.traces.at(-1)?.reason, "reported-meanwhile");
  const plain = apply(undefined, observe);
  assert.equal(plain.read, false);
  assert.equal(plain.traces.at(-1)?.reason, "no-report");
  // Offline over MQTT: not read, as before.
  assert.equal(applyHost({online: false}, observe).read, false);
});

test("WLED's JSON API: GET /json/state, read for on and bri; a bad answer is a coded failure (#268)", async () => {
  const urls: string[] = [];
  const answer = (body: string, status = 200) => (async (url: string | URL | Request) => {
    urls.push(String(url));
    return new Response(body, {status});
  }) as typeof globalThis.fetch;
  assert.deepEqual(await readWledState("192.0.2.10", answer(JSON.stringify({on: true, bri: 128, transition: 7, seg: []}))), {on: true, bri: 128});
  assert.deepEqual(urls, ["http://192.0.2.10/json/state"]);
  await assert.rejects(readWledState("192.0.2.10", answer("{}", 500)), {code: "http_500"});
  await assert.rejects(readWledState("192.0.2.10", answer("not json")), {code: "invalid_json"});
  await assert.rejects(readWledState("192.0.2.10", answer(JSON.stringify({on: "yes"}))), {code: "invalid_state"});
});

test("an On preset: turning on applies that WLED preset through its JSON API over MQTT; off is just off; the setting is a preset id", () => {
  const tree = normaliseWledConfig({deviceTopic: "home/test/light/tree", target: "tree", onPreset: " 3 "});
  assert.equal(tree.onPreset, 3);
  const on = transitionWled(undefined, {light: {kind: "command", target: "tree", state: "ON", id: "scene:1"}}, tree, at(0));
  assert.deepEqual(on.publications, [{topic: "home/test/light/tree/api", payload: JSON.stringify({on: true, ps: 3})}]);
  assert.deepEqual(on.lights, [{kind: "command_result", target: "tree", id: "scene:1", ok: true}]);
  assert.equal(on.state.lightPreset, 3);
  // Its report confirms the command as before: a brightness above 0 is on.
  const seen = transitionWled(on.state, {topic: "home/test/light/tree/g", payload: "200"}, tree, at(1));
  assert.deepEqual((seen.lights as Array<{kind: string; on?: boolean; showsLast?: boolean}>).map(({kind, on: lit, showsLast}) => [kind, lit, showsLast]),
    [["observed", true, true]]);
  const off = transitionWled(seen.state, {light: {kind: "command", target: "tree", state: "OFF", id: "scene:2"}}, tree, at(2));
  assert.deepEqual(off.publications, [{topic: "home/test/light/tree", payload: "OFF"}]);
  assert.equal(off.state.lightPreset, null);
  // Empty is no preset; anything else must be a WLED preset id, 1-250.
  assert.equal(normaliseWledConfig({deviceTopic: "t", target: "x", onPreset: ""}).onPreset, null);
  assert.equal(normaliseWledConfig({deviceTopic: "t", target: "x", onPreset: 250}).onPreset, 250);
  for (const bad of ["0", "251", "2.5", "festive", -1]) {
    assert.throws(() => normaliseWledConfig({deviceTopic: "t", target: "x", onPreset: bad}), /On preset must be a WLED preset id, 1 to 250, or empty/, String(bad));
  }
});
