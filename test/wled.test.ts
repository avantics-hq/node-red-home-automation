"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {normaliseWledConfig, readWledState, transitionWled, type WledMessage, type WledState} from "../lib/wled";

const config = normaliseWledConfig({deviceTopic: "home/test/light/strip"});
const at = (seconds: number) => new Date(Date.parse("2026-11-28T10:00:00Z") + seconds * 1000);
const apply = (state: Partial<WledState> | undefined, msg: WledMessage, seconds = 0) => transitionWled(state, msg, config, at(seconds));

test("WLED settings: its device topic, which has no default", () => {
  assert.deepEqual(normaliseWledConfig({deviceTopic: " /wled/strip/ "}), {deviceTopic: "wled/strip", host: null, target: null});
  assert.deepEqual(normaliseWledConfig({deviceTopic: "wled/strip", host: " 192.0.2.10 "}), {deviceTopic: "wled/strip", host: "192.0.2.10", target: null});
  assert.equal(normaliseWledConfig({deviceTopic: "wled/strip", host: "192.0.2.7:8080"}).host, "192.0.2.7:8080");
  assert.throws(() => normaliseWledConfig({deviceTopic: "wled/strip", host: "http://wled"}), /host must be a host or host:port/);
  assert.throws(() => normaliseWledConfig({}), /device topic is required/);
  assert.throws(() => normaliseWledConfig({deviceTopic: "wled/#"}), /\+ or #/);
});

test("set_power becomes WLED's ON or OFF, and its brightness reports become the controller's readings", () => {
  let result = apply(undefined, {backlightingCommand: {operation: "set_power", generation: 3, power: "on"}});
  assert.deepEqual(result.publications, [{topic: "home/test/light/strip", payload: "ON"}]);
  assert.deepEqual(result.readings, [{backlighting: {kind: "command_result", generation: 3, ok: true}}]);
  result = apply(result.state, {topic: "home/test/light/strip/g", payload: Buffer.from("128")}, 1);
  assert.deepEqual(result.readings, [{backlighting: {kind: "observed", generation: 3, power: "on", observedAt: at(1).toISOString()}}]);
  // Anyone's change is read the same: 0 is off.
  result = apply(result.state, {topic: "home/test/light/strip/g", payload: "0"}, 2);
  assert.equal(result.readings[0]?.backlighting.kind === "observed" && result.readings[0].backlighting.power, "off");
  result = apply(result.state, {backlightingCommand: {operation: "set_power", generation: 4, power: "off"}}, 3);
  assert.equal(result.publications[0]?.payload, "OFF");
});

test("observe is answered from WLED's last report while it is online; before any, and offline, it isn't", () => {
  let result = apply(undefined, {backlightingCommand: {operation: "observe", generation: 1}});
  assert.deepEqual(result.readings, [], "no report since start");
  result = apply(result.state, {topic: "home/test/light/strip/g", payload: "200"}, 1);
  result = apply(result.state, {backlightingCommand: {operation: "observe", generation: 2}}, 5);
  assert.deepEqual(result.readings, [{backlighting: {kind: "observed", generation: 2, power: "on", observedAt: at(5).toISOString()}}]);
  // The recovery probe's observe (generation 0) is answered the same way.
  result = apply(result.state, {backlightingCommand: {operation: "observe", generation: 0}}, 6);
  assert.equal(result.readings[0]?.backlighting.generation, 0);
  result = apply(result.state, {topic: "home/test/light/strip/status", payload: "offline"}, 7);
  result = apply(result.state, {backlightingCommand: {operation: "observe", generation: 3}}, 8);
  assert.deepEqual(result.readings, []);
  result = apply(result.state, {backlightingCommand: {operation: "set_power", generation: 3, power: "on"}}, 9);
  assert.deepEqual([result.publications, result.readings],
    [[], [{backlighting: {kind: "command_result", generation: 3, ok: false, reason: "unavailable"}}]]);
  result = apply(result.state, {topic: "home/test/light/strip/status", payload: "online"}, 10);
  assert.equal(result.state.online, true);
});

test("a report before the controller's first command passes nothing on; other topics are ignored", () => {
  let result = apply(undefined, {topic: "home/test/light/strip/g", payload: "64"});
  assert.deepEqual([result.readings, result.state.power], [[], "on"]);
  result = apply(result.state, {topic: "home/test/light/strip/c", payload: "#ff0000"});
  assert.equal(result.traces[0]?.reason, "other-topic");
  assert.throws(() => apply(undefined, {topic: "home/test/light/strip/g", payload: "bright"}), /brightness/);
});

const withHost = normaliseWledConfig({deviceTopic: "home/test/light/strip", host: "192.0.2.10"});
const applyHost = (state: Partial<WledState> | undefined, msg: WledMessage, seconds = 0) => transitionWled(state, msg, withHost, at(seconds));

test("with a Host, an observe with no report yet asks for an HTTP read, and its answer is the reading (#268)", () => {
  let result = applyHost(undefined, {backlightingCommand: {operation: "observe", generation: 2}});
  assert.equal(result.read, true);
  assert.deepEqual(result.readings, []);
  result = applyHost(result.state, {wledState: {on: true, bri: 140}}, 1);
  assert.deepEqual(result.readings, [{backlighting: {kind: "observed", generation: 2, power: "on", observedAt: at(1).toISOString()}}]);
  assert.equal(result.state.power, "on");
  // Once it has a reading, an observe answers from it: no read.
  result = applyHost(result.state, {backlightingCommand: {operation: "observe", generation: 3}}, 2);
  assert.equal(result.read, false);
  assert.equal(result.readings.length, 1);
  // Off: on false, or brightness 0.
  for (const state of [{on: false, bri: 140}, {on: true, bri: 0}]) {
    const off = applyHost({generation: 4}, {wledState: state}, 3);
    assert.equal(off.state.power, "off");
  }
});

test("a WLED report that arrives while the HTTP read is in flight wins; without a Host nothing is read (#268)", () => {
  let result = applyHost(undefined, {backlightingCommand: {operation: "observe", generation: 2}});
  result = applyHost(result.state, {topic: "home/test/light/strip/g", payload: "0"}, 1);
  result = applyHost(result.state, {wledState: {on: true, bri: 140}}, 2);
  assert.equal(result.state.power, "off");
  assert.deepEqual(result.readings, []);
  assert.equal(result.traces.at(-1)?.reason, "reported-meanwhile");
  const plain = apply(undefined, {backlightingCommand: {operation: "observe", generation: 2}});
  assert.equal(plain.read, false);
  assert.equal(plain.traces.at(-1)?.reason, "no-report");
  // Offline over MQTT: not read, as before.
  const offline = applyHost({online: false}, {backlightingCommand: {operation: "observe", generation: 2}});
  assert.equal(offline.read, false);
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

const asLight = normaliseWledConfig({deviceTopic: "home/test/light/strip", target: "backlight"});
const applyLight = (state: Partial<WledState> | undefined, msg: WledMessage, seconds = 0) => transitionWled(state, msg, asLight, at(seconds));

test("with a Target, WLED speaks the light contract too: commands, a result, readings naming the command (6.8)", () => {
  let result = applyLight(undefined, {light: {kind: "command", target: "backlight", state: "ON", id: "backlighting:2:1"}});
  assert.deepEqual(result.publications, [{topic: "home/test/light/strip", payload: "ON"}]);
  assert.deepEqual(result.lights, [{kind: "command_result", target: "backlight", id: "backlighting:2:1", ok: true}]);
  // Its report shows that command, and names it.
  result = applyLight(result.state, {topic: "home/test/light/strip/g", payload: "128"}, 1);
  assert.deepEqual(result.lights, [{kind: "observed", target: "backlight", on: true, fields: [], showsLast: true, observedAt: at(1).toISOString(), id: "backlighting:2:1"}]);
  // Switched off elsewhere: a reading that names no command.
  result = applyLight(result.state, {topic: "home/test/light/strip/g", payload: "0"}, 2);
  assert.deepEqual(result.lights, [{kind: "observed", target: "backlight", on: false, fields: [], showsLast: false, observedAt: at(2).toISOString()}]);
  // An observe is answered from that report.
  result = applyLight(result.state, {light: {kind: "observe", target: "backlight", refresh: true} as WledMessage["light"]}, 3);
  assert.equal(result.lights[0]?.kind, "observed");
  // Offline: refused, and why; availability passed on.
  result = applyLight(result.state, {topic: "home/test/light/strip/status", payload: "offline"}, 4);
  assert.deepEqual(result.lights, [{kind: "availability", target: "backlight", online: false}]);
  result = applyLight(result.state, {light: {kind: "command", target: "backlight", state: "ON", id: "backlighting:3:1"}}, 5);
  assert.deepEqual([result.publications, result.lights], [[], [{kind: "command_result", target: "backlight", id: "backlighting:3:1", ok: false, reason: "unavailable"}]]);
  // Another light's command, or none without a Target: not its own.
  assert.equal(applyLight(undefined, {light: {kind: "command", target: "lamp", state: "ON", id: "x"}}).traces.at(-1)?.reason, "other-target");
  assert.equal(apply(undefined, {light: {kind: "command", target: "backlight", state: "ON", id: "x"}}).traces.at(-1)?.reason, "no-target");
});
