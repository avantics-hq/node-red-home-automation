"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {deviceHealthSummary, normaliseDeviceHealthConfig, reconcileDeviceHealth, transitionDeviceHealth, type DeviceHealthState, type HealthInput} from "../lib/device-health-policy";

const config = normaliseDeviceHealthConfig({});
const at = (minutes: number) => new Date(Date.parse("2026-12-06T12:00:00Z") + minutes * 60_000);
const ieee = (n: number) => `0xfake0000000000${String(n).padStart(2, "0")}`;
const health = (n: number, fields: Partial<HealthInput> = {}): HealthInput => ({kind: "device", id: `zigbee:${ieee(n)}`, ieee: ieee(n), name: `hall/contact ${n}`,
  batteryPowered: true, online: true, battery: null, batteryLow: null, ...fields});
const run = (state: Partial<DeviceHealthState> | undefined, readings: HealthInput[], cfg = config, minutes = 0) => {
  const alerts = [];
  for (const reading of readings) {
    const result = transitionDeviceHealth(state, reading, cfg, at(minutes));
    state = result.state;
    alerts.push(...result.alerts);
  }
  return {state: state as DeviceHealthState, alerts};
};

test("device health settings: all devices by default, warning; include or exclude needs a list; area never defaults", () => {
  assert.deepEqual(config, {area: "", filter: "all", devices: [], severity: "warning"});
  assert.deepEqual(normaliseDeviceHealthConfig({area: " Hall ", filter: "exclude", devices: "garden/*\n0xfake000000000001, ", severity: "urgent"}),
    {area: "Hall", filter: "exclude", devices: ["garden/*", "0xfake000000000001"], severity: "urgent"});
  assert.throws(() => normaliseDeviceHealthConfig({filter: "include"}), /list the devices to include/);
  assert.throws(() => normaliseDeviceHealthConfig({filter: "some"}), /all, include or exclude/);
  assert.throws(() => normaliseDeviceHealthConfig({severity: "loud"}), /info, warning or urgent/);
});

test("first start: eleven devices already offline raise eleven alerts, once each; a restart with its context raises nothing", () => {
  const readings = Array.from({length: 15}, (_, n) => health(n, {online: n < 11 ? false : true}));
  const first = run(undefined, readings);
  assert.equal(first.alerts.length, 11);
  assert.deepEqual(first.alerts[0], {kind: "raised", id: `zigbee:${ieee(0)}/offline`, severity: "warning", title: "hall/contact 0 offline",
    message: "hall/contact 0 is offline: Zigbee2MQTT hasn't heard from it within its timeout, by default 25 hours for a battery device.",
    area: null, since: at(0).toISOString(), source: "device-health"});
  assert.ok(first.alerts.every((alert) => alert.message.length < 255));
  // The same readings again (the network health node's retained availability after a restart): nothing new.
  assert.deepEqual(run(first.state, readings, config, 60).alerts, []);
  assert.deepEqual(deviceHealthSummary(first.state), {fill: "yellow", text: "11 offline"});
  // One comes back: cleared, with the time it was raised.
  const back = run(first.state, [health(3, {online: true})], config, 90);
  assert.deepEqual(back.alerts.map(({kind, id, since, message}) => [kind, id, since, message]),
    [["cleared", `zigbee:${ieee(3)}/offline`, at(0).toISOString(), "hall/contact 3 is back online"]]);
});

test("flapping availability: each change raises or clears once, never twice; not knowing yet says nothing", () => {
  let state: DeviceHealthState | undefined;
  const kinds: string[] = [];
  for (let minute = 0; minute < 60; minute += 5) {
    const result = run(state, [health(1, {online: minute % 10 === 0 ? false : true}), health(1, {online: minute % 10 === 0 ? false : true})], config, minute);
    state = result.state;
    kinds.push(...result.alerts.map(({kind}) => kind));
  }
  assert.deepEqual(kinds, Array.from({length: 12}, (_, n) => n % 2 === 0 ? "raised" : "cleared"));
  assert.deepEqual(run(undefined, [health(2, {online: null})]).alerts, []);
});

test("battery: low below 15% or battery_low; cleared at 20%; an unknown battery after a restart keeps it; drifting doesn't repeat it", () => {
  let result = run(undefined, [health(1, {battery: 14})]);
  assert.deepEqual(result.alerts.map(({kind, id, title, message}) => [kind, id, title, message]),
    [["raised", `zigbee:${ieee(1)}/battery`, "hall/contact 1 battery low", "hall/contact 1's battery is at 14%: replace it soon."]]);
  // 12%, 16%, 19%, unknown: still the same alert, nothing new.
  for (const battery of [12, 16, 19, null]) {
    result = run(result.state, [health(1, {battery})]);
    assert.deepEqual(result.alerts, [], String(battery));
  }
  result = run(result.state, [health(1, {battery: 20})]);
  assert.deepEqual(result.alerts.map(({kind, message}) => [kind, message]), [["cleared", "hall/contact 1's battery is at 20%"]]);
  // 16% from fresh isn't low.
  assert.deepEqual(run(undefined, [health(1, {battery: 16})]).alerts, []);
  // battery_low where that's all it has.
  result = run(undefined, [health(2, {batteryLow: true})]);
  assert.deepEqual(result.alerts.map(({message}) => message), ["hall/contact 2 reports a low battery: replace it soon."]);
  assert.deepEqual(run(result.state, [health(2, {batteryLow: false})]).alerts.map(({kind}) => kind), ["cleared"]);
});

test("a rename keeps the id, raised again with its new title; a removed device clears; the filter judges by name or address", () => {
  let result = run(undefined, [health(1, {online: false})]);
  result = run(result.state, [health(1, {online: false, name: "porch/contact"})]);
  assert.deepEqual(result.alerts.map(({kind, id, title}) => [kind, id, title]), [["raised", `zigbee:${ieee(1)}/offline`, "porch/contact offline"]]);
  assert.deepEqual(run(result.state, [health(1, {online: false, name: "porch/contact"})]).alerts, []);
  const removed = run(result.state, [{kind: "removed", id: `zigbee:${ieee(1)}`, ieee: ieee(1), name: "porch/contact"}]);
  assert.deepEqual(removed.alerts.map(({kind, message}) => [kind, message]), [["cleared", "porch/contact was removed from Zigbee2MQTT"]]);
  const garden = normaliseDeviceHealthConfig({filter: "exclude", devices: "garden/*", area: "Outside"});
  assert.deepEqual(run(undefined, [health(1, {online: false, name: "garden/lamp"})], garden).alerts, []);
  assert.deepEqual(run(undefined, [health(2, {online: false})], garden).alerts.map(({area}) => area), ["Outside"]);
  const only = normaliseDeviceHealthConfig({filter: "include", devices: ieee(3)});
  assert.deepEqual(run(undefined, [health(3, {online: false}), health(4, {online: false})], only).alerts.map(({id}) => id), [`zigbee:${ieee(3)}/offline`]);
  assert.throws(() => run(undefined, [{kind: "observed"} as HealthInput]), /msg\.health must be a device's health/);
});

test("a restart judges what it raised again: an exclusion clears it, a watched device keeps it, legacy entries are judged by id and title", () => {
  const raised = run(undefined, [health(1, {online: false}), health(2, {online: false, battery: 9})]).state;
  const offline = `zigbee:${ieee(1)}/offline`;
  const device2Offline = `zigbee:${ieee(2)}/offline`;
  const battery = `zigbee:${ieee(2)}/battery`;
  assert.deepEqual(Object.keys(raised.raised), [offline, device2Offline, battery]);
  const since = raised.raised[offline]!.since;

  // No exclusion since: everything it raised stays raised.
  const kept = reconcileDeviceHealth(raised, config);
  assert.deepEqual(kept.alerts, []);
  assert.deepEqual(kept.state.raised, raised.raised);

  // An exclusion added since: a device offline long enough sends no health
  // reading to clear by, so the restart itself clears what it raised for it.
  const excluded = normaliseDeviceHealthConfig({filter: "exclude", devices: `hall/contact 1, ${ieee(2)}`});
  const cleared = reconcileDeviceHealth(raised, excluded);
  assert.deepEqual(cleared.alerts.map(({kind, id, title, message, since: when}) => [kind, id, title, message, when]),
    [["cleared", offline, "hall/contact 1 offline", "hall/contact 1 is no longer watched", since],
     ["cleared", device2Offline, "hall/contact 2 offline", "hall/contact 2 is no longer watched", raised.raised[device2Offline]!.since],
     ["cleared", battery, "hall/contact 2 battery low", "hall/contact 2 is no longer watched", raised.raised[battery]!.since]]);
  assert.deepEqual(cleared.state.raised, {});

  // An entry raised before name and ieee were kept: its id and title say who.
  const legacy: Partial<DeviceHealthState> = {raised: {[offline]: {title: "hall/contact 1 offline", message: "x", since},
    [battery]: {title: "hall/contact 2 battery low", message: "y", since}}};
  assert.deepEqual(reconcileDeviceHealth(legacy, excluded).state.raised, {});
  // One with nothing to judge by (not a zigbee device) is left alone.
  const unknown: Partial<DeviceHealthState> = {raised: {"mqtt:shelly/office": {title: "office relay offline", message: "x", since}}};
  const lonely = reconcileDeviceHealth(unknown, excluded);
  assert.deepEqual(lonely.alerts, []);
  assert.deepEqual(lonely.state.raised, unknown.raised);
});
