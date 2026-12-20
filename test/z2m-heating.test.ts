"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {duration, heatingStatus, normaliseZ2mHeatingConfig, readableProperties, reportingSummary, transitionZ2mHeating, type Z2mHeatingEvent, type Z2mHeatingState} from "../lib/z2m-heating";

const config = normaliseZ2mHeatingConfig({baseTopic: "z2m", friendlyName: "boiler/receiver"});
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 12, 0) + minutes * 60_000);
const message = (topic: string, payload: unknown, retain = false): Z2mHeatingEvent => ({kind: "message", topic, payload: JSON.stringify(payload), retain});
const report = (payload: Record<string, unknown>, retain = false) => message("z2m/boiler/receiver", payload, retain);
// A two-channel receiver as Zigbee2MQTT lists it, its properties suffixed by endpoint: 7 = read, write, get; 5 = read, get.
const climate = (endpoint: string, withTemperature = true) => ({type: "climate", endpoint, features: [
  ...(withTemperature ? [{name: "local_temperature", property: `local_temperature_${endpoint}`, access: 5}] : []),
  {name: "occupied_heating_setpoint", property: `occupied_heating_setpoint_${endpoint}`, access: 7},
  {name: "system_mode", property: `system_mode_${endpoint}`, access: 7},
  {name: "running_state", property: `running_state_${endpoint}`, access: 5}
]});
const devices = (exposes: unknown[]) => message("z2m/bridge/devices", [
  {friendly_name: "Coordinator", type: "Coordinator"},
  {friendly_name: "boiler/receiver", ieee_address: "0xfake000000000001", definition: {exposes: [...exposes, {type: "numeric", property: "linkquality", access: 1}]}}
]);

function runner() {
  let state: Partial<Z2mHeatingState> | undefined;
  return (minutes: number, event: Z2mHeatingEvent) => {
    const result = transitionZ2mHeating(state, event, config, at(minutes));
    state = result.state;
    return result;
  };
}

test("heating receiver settings: its friendly name, no default; the base topic zigbee2mqtt unless changed", () => {
  assert.deepEqual(normaliseZ2mHeatingConfig({friendlyName: " boiler "}), {baseTopic: "zigbee2mqtt", friendlyName: "boiler"});
  assert.throws(() => normaliseZ2mHeatingConfig({}), /friendly name is required/);
  assert.throws(() => normaliseZ2mHeatingConfig({friendlyName: "boiler/#"}), /\+ or #/);
});

test("on start it reads only the channel properties Zigbee2MQTT lists as readable for it: a get, never a set", () => {
  assert.deepEqual(readableProperties([climate("heat"), climate("water", false)]),
    ["local_temperature_heat", "occupied_heating_setpoint_heat", "occupied_heating_setpoint_water", "running_state_heat", "running_state_water", "system_mode_heat", "system_mode_water"]);
  const run = runner();
  run(0, {kind: "start"});
  const read = run(0, devices([climate("heat")]));
  assert.deepEqual(read.publications, [{topic: "z2m/boiler/receiver/get",
    payload: JSON.stringify({local_temperature_heat: "", occupied_heating_setpoint_heat: "", running_state_heat: "", system_mode_heat: ""})}]);
  // Once per connect: the list again asks nothing; a reconnect reads again.
  assert.deepEqual(run(1, devices([climate("heat")])).publications, []);
  run(2, {kind: "connect"});
  assert.equal(run(2, devices([climate("heat")])).publications.length, 1);
  // A property it can only report (access 1: no get bit), as some receivers expose running_state: never in the get.
  const reportOnly = {type: "climate", endpoint: "heat", features: [
    {name: "local_temperature", property: "local_temperature_heat", access: 5},
    {name: "running_state", property: "running_state_heat", access: 1}
  ]};
  assert.deepEqual(readableProperties([reportOnly]), ["local_temperature_heat"]);
  const fresh = runner();
  fresh(0, {kind: "start"});
  assert.deepEqual(fresh(0, devices([reportOnly])).publications.map(({payload}) => JSON.parse(String(payload))), [{local_temperature_heat: ""}]);
  // Not in the list, or nothing readable: nothing asked.
  const other = runner();
  other(0, {kind: "start"});
  assert.equal(other(0, message("z2m/bridge/devices", [{friendly_name: "lamp"}])).traces.at(-1)?.reason, "not-listed");
  assert.equal(other(0, devices([{type: "numeric", property: "linkquality", access: 1}])).traces.at(-1)?.reason, "nothing-readable");
});

test("reports become each channel's reading: heat and water apart, on change and the first since start; a retained one isn't", () => {
  const run = runner();
  run(0, {kind: "start"});
  let result = run(0, report({local_temperature_heat: 19.5, occupied_heating_setpoint_heat: 20, system_mode_heat: "heat", running_state_heat: "heat",
    system_mode_water: "auto", running_state_water: "idle", linkquality: 80}));
  assert.deepEqual(result.readings, [
    {kind: "observed", channel: "heat", temperatureC: 19.5, setpointC: 20, mode: "heat", running: true, observedAt: at(0).toISOString()},
    {kind: "observed", channel: "water", temperatureC: null, setpointC: null, mode: "auto", running: false, observedAt: at(0).toISOString()}
  ]);
  // The same again: nothing new, but it reported. Only the heat changes: only heat.
  assert.deepEqual(run(5, report({local_temperature_heat: 19.5, running_state_heat: "heat"})).readings, [{kind: "reported", channel: "heat", observedAt: at(5).toISOString()}]);
  result = run(10, report({running_state_heat: "idle"}));
  assert.deepEqual(result.readings.map((r) => [r.channel, r.kind === "observed" && r.running, r.kind === "observed" && r.temperatureC]), [["heat", false, 19.5]]);
  // A retained report is old: not a reading, not a report.
  assert.deepEqual(run(11, report({running_state_heat: "heat"}, true)).readings, []);
  // A heat-only receiver: output 2 silent.
  const heatOnly = runner();
  heatOnly(0, {kind: "start"});
  assert.deepEqual(heatOnly(0, report({local_temperature_heat: 18, running_state_heat: "idle"})).readings.map((r) => r.channel), ["heat"]);
  assert.throws(() => run(12, message("z2m/boiler/receiver", "not json")), /must carry the receiver's state object/);
});

test("availability on both channels; how often it reports since start: the last, the typical (median) and the longest gap", () => {
  const run = runner();
  run(0, {kind: "start"});
  assert.deepEqual(run(0, message("z2m/boiler/receiver/availability", {state: "offline"})).readings.map((r) => [r.kind, r.channel, r.kind === "availability" && r.online]),
    [["availability", "heat", false], ["availability", "water", false]]);
  assert.equal(heatingStatus(run(0, message("z2m/boiler/receiver/availability", "online")).state, () => "").text, "waiting for a report");
  // Reports at 0, 5, 10, 32 and 37 minutes: gaps 5, 5, 22, 5.
  let state: Z2mHeatingState | undefined;
  for (const minutes of [0, 5, 10, 32, 37]) state = run(minutes, report({local_temperature_heat: 19 + minutes / 100, occupied_heating_setpoint_heat: 20, running_state_heat: "heat"})).state;
  assert.deepEqual(reportingSummary(state!), {typicalMs: 5 * 60_000, longestMs: 22 * 60_000});
  assert.equal(heatingStatus(state!, () => "12:37").text, "heat on 19.37°C → 20°C · last 12:37 · typical 5m, longest 22m");
  // A start measures afresh.
  const started = run(40, {kind: "start"}).state;
  assert.deepEqual([started.reports, reportingSummary(started).typicalMs], [0, null]);
  assert.equal(heatingStatus(run(41, message("z2m/boiler/receiver/availability", "offline")).state, () => "").text, "offline");
  assert.deepEqual([duration(45_000), duration(12 * 60_000), duration(125 * 60_000)], ["45s", "12m", "2h 5m"]);
});
