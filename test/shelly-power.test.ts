"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {normaliseShellyPowerConfig, transitionShellyPower, type ShellyPowerMessage, type ShellyPowerState} from "../lib/shelly-power";

// Written from Shelly's Gen2 Switch and Notifications documentation.
const config = normaliseShellyPowerConfig({topicPrefix: "shellyplus1pm-test", channel: 1});
const at = (seconds: number) => new Date(Date.parse("2026-11-28T10:00:00Z") + seconds * 1000);
const apply = (state: Partial<ShellyPowerState> | undefined, msg: ShellyPowerMessage, seconds = 0) => transitionShellyPower(state, msg, config, at(seconds));
const status = (fields: Record<string, unknown>) =>
  ({topic: "shellyplus1pm-test/status/switch:1", payload: JSON.stringify({id: 1, output: true, voltage: 231.2, ...fields})});
const notify = (change: Record<string, unknown>, component = "switch:1") =>
  ({topic: "shellyplus1pm-test/events/rpc", payload: {src: "shellyplus1pm-test", method: "NotifyStatus", params: {ts: 1, [component]: {id: 1, ...change}}}});
const watts = (result: ReturnType<typeof apply>) => result.readings.map(({power}) => power.watts);

test("Shelly power settings: no default device; the channel defaults to 0", () => {
  assert.throws(() => normaliseShellyPowerConfig({topicPrefix: ""}), /topic prefix is required/);
  assert.throws(() => normaliseShellyPowerConfig({topicPrefix: "a/#"}), /\+ or #/);
  assert.throws(() => normaliseShellyPowerConfig({topicPrefix: "a", channel: -1}), /channel/);
  assert.deepEqual(normaliseShellyPowerConfig({topicPrefix: " /shellyplus1pm-x/ "}), {topicPrefix: "shellyplus1pm-x", channel: 0});
  assert.equal(normaliseShellyPowerConfig({topicPrefix: "a", channel: "1"}).channel, 1);
});

test("a read asks for the switch's status; every full status is a reading, even unchanged, as it answers a read", () => {
  let result = apply(undefined, {power: {kind: "read"}});
  assert.deepEqual(result.publications, [{topic: "shellyplus1pm-test/command/switch:1", payload: "status_update"}]);
  result = apply(result.state, status({apower: 2.1}), 1);
  assert.deepEqual(result.readings, [{power: {kind: "observed", watts: 2.1, observedAt: at(1).toISOString()}}]);
  result = apply(result.state, status({apower: 2.1}), 2);
  assert.deepEqual(watts(result), [2.1], "a steady draw still answers");
});

test("a change notification is a reading only when the power changed; other channels and keys aren't", () => {
  let result = apply(undefined, status({apower: 140}), 1);
  result = apply(result.state, notify({apower: 141.5}), 2);
  assert.deepEqual(watts(result), [141.5]);
  result = apply(result.state, notify({apower: 141.5}), 3);
  assert.deepEqual(watts(result), [], "unchanged");
  result = apply(result.state, notify({temperature: {tC: 41}}), 4);
  assert.deepEqual(watts(result), [], "another key");
  result = apply(result.state, notify({apower: 3}, "switch:0"), 5);
  assert.deepEqual(watts(result), [], "another channel");
  assert.equal(result.state.watts, 141.5);
});

test("a retained status, a channel without metering, or anything not watts is never a reading", () => {
  let result = apply(undefined, {...status({apower: 1.2}), retain: true}, 1);
  assert.deepEqual([watts(result), result.traces[0]?.reason], [[], "retained"]);
  result = apply(result.state, status({}), 2);
  assert.deepEqual([watts(result), result.traces[0]?.reason], [[], "not-metered"]);
  result = apply(result.state, status({apower: "lots"}), 3);
  assert.deepEqual([watts(result), result.traces[0]?.reason], [[], "not-watts"]);
  result = apply(result.state, {topic: "shellyplus1pm-test/online", payload: "false"}, 4);
  assert.deepEqual([result.state.online, watts(result)], [false, []]);
  result = apply(result.state, {power: {kind: "observed", watts: 5}});
  assert.equal(result.traces[0]?.reason, "not-a-read-request");
});
