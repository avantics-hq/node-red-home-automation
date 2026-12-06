"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {networkHealthSummary, normaliseNetworkHealthConfig, transitionNetworkHealth, type NetworkHealthState} from "../lib/z2m-network-health";

const config = normaliseNetworkHealthConfig({baseTopic: " z2m/ "});
const at = new Date("2026-12-06T12:00:00Z");
const apply = (state: Partial<NetworkHealthState> | undefined, topic: string, payload: unknown) => transitionNetworkHealth(state, {topic, payload}, config, at);

// bridge/devices as Zigbee2MQTT documents it, with synthetic names and addresses.
const devices = (contactName = "hall/contact") => JSON.stringify([
  {ieee_address: "0xfake000000000001", friendly_name: "Coordinator", type: "Coordinator", disabled: false},
  {ieee_address: "0xfake000000000002", friendly_name: contactName, type: "EndDevice", power_source: "Battery", disabled: false},
  {ieee_address: "0xfake0000000000a3", friendly_name: "hall/plug", type: "Router", power_source: "Mains (single phase)", disabled: false},
  {ieee_address: "0xfake0000000000b4", friendly_name: "spare/sensor", type: "EndDevice", power_source: "Battery", disabled: true}
]);

test("network health settings: its base topic", () => {
  assert.deepEqual(config, {baseTopic: "z2m"});
  assert.throws(() => normaliseNetworkHealthConfig({baseTopic: ""}), /base topic is required/);
  assert.throws(() => normaliseNetworkHealthConfig({baseTopic: "z2m/#"}), /\+ or #/);
});

test("the device list: each device's availability, and battery devices' state; never the coordinator or a disabled device", () => {
  const result = apply(undefined, "z2m/bridge/devices", Buffer.from(devices()));
  assert.deepEqual(result.subscribe, ["z2m/hall/contact/availability", "z2m/hall/contact", "z2m/hall/plug/availability"]);
  assert.deepEqual(Object.keys(result.state.devices!), ["0xfake000000000002", "0xfake0000000000a3"]);
  assert.deepEqual(result.readings, [], "nothing known yet");
  assert.deepEqual(networkHealthSummary(result.state), {fill: "grey", text: "2 devices · no availability: is Zigbee2MQTT's availability on?"});
  assert.deepEqual(networkHealthSummary({devices: null}), {fill: "grey", text: "waiting for bridge/devices"});
  // The same list again (a restart, with a saved state): every topic again, for the node to subscribe to those it hasn't.
  assert.deepEqual(apply(result.state, "z2m/bridge/devices", devices()).subscribe, result.subscribe);
  assert.throws(() => apply(undefined, "z2m/bridge/devices", "{}"), /list of devices/);
});

test("availability, as JSON or older plain text: a reading on each change, keyed on the IEEE address", () => {
  let state = apply(undefined, "z2m/bridge/devices", devices()).state;
  let result = apply(state, "z2m/hall/plug/availability", "{\"state\":\"online\"}");
  assert.deepEqual(result.readings, [{kind: "device", id: "zigbee:0xfake0000000000a3", ieee: "0xfake0000000000a3", name: "hall/plug", batteryPowered: false,
    online: true, battery: null, batteryLow: null, observedAt: at.toISOString()}]);
  state = result.state;
  // The same again: no new reading.
  assert.deepEqual(apply(state, "z2m/hall/plug/availability", Buffer.from("{\"state\":\"online\"}")).readings, []);
  result = apply(state, "z2m/hall/contact/availability", "offline");
  assert.deepEqual(result.readings.map((reading) => [reading.id, reading.kind === "device" && reading.online]), [["zigbee:0xfake000000000002", false]]);
  assert.deepEqual(networkHealthSummary(result.state), {fill: "red", text: "2 devices · 1 offline"});
  assert.throws(() => apply(state, "z2m/hall/plug/availability", "{\"state\":\"maybe\"}"), /online or offline/);
});

test("battery: a percentage, or battery_low where that's all it has; a voltage alone isn't used; mains devices' state isn't read", () => {
  let state = apply(undefined, "z2m/bridge/devices", devices()).state;
  let result = apply(state, "z2m/hall/contact", "{\"contact\":true,\"battery\":12,\"voltage\":2700,\"linkquality\":90}");
  assert.deepEqual(result.readings.map((reading) => reading.kind === "device" && [reading.battery, reading.batteryLow]), [[12, null]]);
  state = result.state;
  state = apply(state, "z2m/hall/plug/availability", "online").state;
  assert.deepEqual(networkHealthSummary(state), {fill: "yellow", text: "2 devices · 1 battery low · 1 not reported"});
  assert.deepEqual(apply(state, "z2m/hall/contact", "{\"contact\":false,\"battery\":12}").readings, [], "unchanged");
  result = apply(state, "z2m/hall/contact", "{\"battery_low\":true,\"voltage\":2500}");
  assert.deepEqual(result.readings.map((reading) => reading.kind === "device" && [reading.battery, reading.batteryLow]), [[12, true]]);
  assert.deepEqual(apply(state, "z2m/hall/contact", "{\"voltage\":2400}").readings, []);
  // A mains device's state, and a disabled device's: not its topics.
  assert.equal(apply(state, "z2m/hall/plug", "{\"power\":5}").traces.at(-1)?.reason, "not-a-device");
  assert.equal(apply(state, "z2m/spare/sensor/availability", "offline").traces.at(-1)?.reason, "not-a-device");
});

test("a renamed device keeps its id, with its new name and topics; a removed one is said; the old name's topics are ignored", () => {
  let state = apply(undefined, "z2m/bridge/devices", devices()).state;
  state = apply(state, "z2m/hall/contact/availability", "online").state;
  let result = apply(state, "z2m/bridge/devices", devices("porch/contact"));
  assert.ok(result.subscribe.includes("z2m/porch/contact/availability"));
  assert.deepEqual(result.readings.map((reading) => [reading.id, reading.name, reading.kind === "device" && reading.online]),
    [["zigbee:0xfake000000000002", "porch/contact", true]]);
  state = result.state;
  assert.equal(apply(state, "z2m/hall/contact/availability", "offline").traces.at(-1)?.reason, "not-a-device");
  result = apply(state, "z2m/bridge/devices", JSON.stringify(JSON.parse(devices("porch/contact")).filter((entry: {friendly_name: string}) => entry.friendly_name !== "hall/plug")));
  assert.deepEqual(result.readings, [{kind: "removed", id: "zigbee:0xfake0000000000a3", ieee: "0xfake0000000000a3", name: "hall/plug", observedAt: at.toISOString()}]);
});
