"use strict";

// The Shelly Gen1 temperature add-on probe: its library and its node,
// through the fake broker with simulated Gen1 topics (made-up ids).

import assert from "node:assert/strict";
import test from "node:test";
import {normaliseShellyGen1TemperatureConfig, shellyGen1TemperatureTopics, transitionShellyGen1Temperature, type ShellyGen1TemperatureState} from "../lib/shelly-gen1-temperature";
import registerShellyGen1Temperature from "../nodes/shelly-gen1-temperature";
import {fakeBroker} from "./helpers/fake-broker";
import {builtNodes, close, receive, runtime, settle} from "./helpers/node-runtime";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 12, minutes));
// Made-up probe hardware IDs (16 hex characters), built so none is written out whole.
const hw = (n: number) => "28fa" + "0".repeat(11) + String(n);

test("settings: an MQTT id and a probe by index (0-4) or hardware ID; its topics are only the probe's and its availability", () => {
  assert.deepEqual(normaliseShellyGen1TemperatureConfig({deviceId: "shelly1-0123ab", probe: "2"}), {deviceId: "shelly1-0123ab", probe: {index: 2}, unit: "celsius"});
  assert.deepEqual(normaliseShellyGen1TemperatureConfig({deviceId: " boiler-probe ", probe: hw(1).toUpperCase()}),
    {deviceId: "boiler-probe", probe: {hwId: hw(1)}, unit: "celsius"});
  assert.deepEqual(normaliseShellyGen1TemperatureConfig({deviceId: "x"}).probe, {index: 0}, "probe 0 when not set");
  // A multi-level id: a custom MQTT id may have several levels (#379).
  assert.deepEqual(normaliseShellyGen1TemperatureConfig({deviceId: "house/boiler/probe", probe: "0"}).deviceId, "house/boiler/probe");
  for (const bad of [{probe: "0"}, {deviceId: "a+"}, {deviceId: "a/#"}, {deviceId: "a b"}, {deviceId: "/a"}, {deviceId: "a/"}, {deviceId: "a//b"},
    {deviceId: "ok", probe: "5"}, {deviceId: "ok", probe: "28fa"}]) {
    assert.throws(() => normaliseShellyGen1TemperatureConfig(bad), Error, JSON.stringify(bad));
  }
  assert.deepEqual(shellyGen1TemperatureTopics({deviceId: "d1", probe: {index: 0}, unit: "celsius"}), {base: "shellies/d1", online: "shellies/d1/online", value: "shellies/d1/ext_temperature/0"});
  assert.equal(shellyGen1TemperatureTopics({deviceId: "d1", probe: {hwId: hw(1)}, unit: "celsius"}).value, "shellies/d1/ext_temperatures");
});

test("readings: celsius as the readings contract, at arrival time; a retained one, another topic or a non-number isn't passed on", () => {
  const config = normaliseShellyGen1TemperatureConfig({deviceId: "d1", probe: "0"});
  let state: Partial<ShellyGen1TemperatureState> | undefined;
  const step = (minutes: number, topic: string | null, payload?: unknown, retain = false) => {
    const result = transitionShellyGen1Temperature(state, topic === null ? {kind: "start"} : {kind: "message", topic, payload, retain}, config, at(minutes));
    state = result.state;
    return result;
  };
  step(0, null);
  assert.deepEqual(step(0, "shellies/d1/ext_temperature/0", "50.6", true).readings, [], "retained: from before");
  assert.deepEqual(step(1, "shellies/d1/ext_temperature/0", "50.6").readings,
    [{source: "temperature", payload: 50.6, unit: "celsius", observedAt: at(1).toISOString()}]);
  assert.equal(step(2, "shellies/d1/ext_temperature/0", "50.4").readings[0]!.observedAt, at(2).toISOString());
  assert.deepEqual(step(3, "shellies/d1/ext_temperature_f/0", "122.7").readings, [], "°F isn't read");
  assert.deepEqual(step(3, "shellies/d1/relay/0", "on").readings, []);
  const refused = step(4, "shellies/d1/ext_temperature/0", "not-a-temp");
  assert.deepEqual([refused.readings, refused.refusals], [[], [{reason: "not-a-number", detail: '"not-a-temp"'}]]);
  assert.deepEqual(step(5, "shellies/d1/online", "false").readings, [{source: "temperature", payload: null, available: false, observedAt: at(5).toISOString()}]);
  assert.deepEqual(step(6, "shellies/d1/online", "true").readings, [{source: "temperature", payload: null, available: true, observedAt: at(6).toISOString()}]);
  // A restart: waiting again until the next reading, which carries its own time.
  step(7, null);
  assert.equal(step(8, "shellies/d1/ext_temperature/0", "50").readings[0]!.observedAt, at(8).toISOString());
});

test("by hardware ID: the probe found in ext_temperatures wherever it's plugged in; one not listed is refused", () => {
  const config = normaliseShellyGen1TemperatureConfig({deviceId: "d1", probe: hw(2)});
  const list = JSON.stringify({"0": {hwID: hw(1), tC: 20.1}, "1": {hwID: hw(2).toUpperCase(), tC: 51.2}});
  const result = transitionShellyGen1Temperature(undefined, {kind: "message", topic: "shellies/d1/ext_temperatures", payload: list}, config, at(0));
  assert.deepEqual(result.readings.map((reading) => reading.payload), [51.2]);
  const missing = transitionShellyGen1Temperature(undefined, {kind: "message", topic: "shellies/d1/ext_temperatures", payload: JSON.stringify({"0": {hwID: hw(1), tC: 20}})}, config, at(0));
  assert.deepEqual([missing.readings, missing.refusals], [[], [{reason: "probe-not-listed", detail: hw(2)}]]);
});

test("the node through its Broker: unknown at start, a reading and its status, °F and relay ignored, a non-number refused once, offline and online, never a publish", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 4).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-shelly-gen1", broker);
  const node = new (runtime(registerShellyGen1Temperature).Constructor)({id: "probe-1", deviceId: "boiler-probe", probe: "0", broker: "broker-shelly-gen1"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["shellies/boiler-probe/ext_temperature/0", "shellies/boiler-probe/online"], "never its relay, input or °F");
  broker.connect();
  await settle();
  const status = () => node.statuses.at(-1) as {fill: string; shape: string; text: string};
  assert.deepEqual(status(), {fill: "grey", shape: "ring", text: "waiting for a reading"});
  // A retained reading, from before: still unknown.
  broker.deliver("shellies/boiler-probe/ext_temperature/0", "49.0", true);
  assert.deepEqual([node.sent.length, status().text], [0, "waiting for a reading"]);
  broker.deliver("shellies/boiler-probe/ext_temperature/0", "50.6");
  const sent = () => (node.sent as Array<Array<Array<Record<string, unknown>>>>).flatMap((envelope) => envelope[0] ?? []);
  assert.deepEqual(sent().at(-1), {topic: "boiler-probe", source: "temperature", payload: 50.6, unit: "celsius", observedAt: new Date().toISOString()});
  assert.deepEqual(status(), {fill: "green", shape: "dot", text: "50.6°C at 12:04"});
  // Topics it doesn't follow never reach it.
  broker.deliver("shellies/boiler-probe/ext_temperature_f/0", "123.1");
  broker.deliver("shellies/boiler-probe/relay/0", "on");
  broker.deliver("shellies/boiler-probe/input/0", "1");
  assert.equal(sent().length, 1);
  // Not a number: refused, said once.
  broker.deliver("shellies/boiler-probe/ext_temperature/0", "n/a");
  broker.deliver("shellies/boiler-probe/ext_temperature/0", "n/a");
  assert.equal(sent().length, 1);
  assert.equal(node.warnings.filter((warning) => /not a temperature/.test(String(warning))).length, 1);
  // Offline, then online again.
  broker.deliver("shellies/boiler-probe/online", "false", true);
  assert.deepEqual(sent().at(-1), {topic: "boiler-probe", source: "temperature", payload: null, available: false, observedAt: new Date().toISOString()});
  // (The refusal's note stays on the status, as every refusal's does.)
  assert.deepEqual([status().fill, status().shape], ["red", "ring"]);
  assert.match(status().text, /^offline · last 50\.6°C at 12:04/);
  broker.deliver("shellies/boiler-probe/online", "true", true);
  assert.equal(sent().at(-1)!.available, true);
  // Never a publish, and input refused.
  assert.deepEqual(broker.published, []);
  await receive(node, {payload: 1});
  assert.equal(node.warnings.filter((warning) => /takes no input/.test(String(warning))).length, 1);
});

test("in fahrenheit: the probe's °C converted, sent with unit fahrenheit and shown in °F; still only its °C topic and availability, never a publish (7.8)", async (t) => {
  assert.equal(normaliseShellyGen1TemperatureConfig({deviceId: "d1", probe: "0", unit: "fahrenheit"}).unit, "fahrenheit");
  assert.throws(() => normaliseShellyGen1TemperatureConfig({deviceId: "d1", probe: "0", unit: "kelvin"}), Error);
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 20, 12, 4).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-shelly-f", broker);
  const node = new (runtime(registerShellyGen1Temperature).Constructor)({id: "probe-f", deviceId: "boiler-probe", probe: "0", unit: "fahrenheit", broker: "broker-shelly-f"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["shellies/boiler-probe/ext_temperature/0", "shellies/boiler-probe/online"]);
  broker.connect();
  await settle();
  broker.deliver("shellies/boiler-probe/ext_temperature/0", "50.6");
  const sent = (node.sent as Array<Array<Array<Record<string, unknown>>>>).flatMap((envelope) => envelope[0] ?? []);
  assert.deepEqual(sent.at(-1), {topic: "boiler-probe", source: "temperature", payload: 123.08, unit: "fahrenheit", observedAt: new Date().toISOString()});
  assert.equal((node.statuses.at(-1) as {text: string}).text, "123.08°F at 12:04");
  assert.deepEqual(broker.published, []);
});

test("a multi-level MQTT id: its probe and online topics under every level, read and online as for one level (#379)", async (t) => {
  t.mock.timers.enable({apis: ["Date"], now: new Date(2026, 11, 22, 12, 4).getTime()});
  const broker = fakeBroker();
  builtNodes.set("broker-shelly-levels", broker);
  const node = new (runtime(registerShellyGen1Temperature).Constructor)({id: "probe-levels", deviceId: "house/boiler/probe", probe: "0", broker: "broker-shelly-levels"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  assert.deepEqual([...broker.subscriptions.keys()].sort(), ["shellies/house/boiler/probe/ext_temperature/0", "shellies/house/boiler/probe/online"]);
  broker.connect();
  await settle();
  broker.deliver("shellies/house/boiler/probe/ext_temperature/0", "51.5");
  broker.deliver("shellies/house/boiler/probe/online", "false", true);
  const sent = (node.sent as Array<Array<Array<Record<string, unknown>>>>).flatMap((envelope) => envelope[0] ?? []);
  assert.deepEqual(sent.map(({topic, payload, available}) => [topic, payload, available]), [["house/boiler/probe", 51.5, undefined], ["house/boiler/probe", null, false]]);
  assert.deepEqual(broker.published, []);
});
