"use strict";

// Every node's editor checks, as Node-RED 5's validateNodeProperty reads
// them: one that can return a message must take (value, opt), as only those
// messages are shown and any other string is taken as valid; and a node that
// can't do its work without a Broker is marked without one.

import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";

type Validate = ((this: Record<string, unknown>, value: unknown, opt?: unknown) => unknown) & {length: number};
interface Property {
  value?: unknown;
  type?: string;
  required?: boolean;
  label?: string;
  validate?: Validate;
}
interface Definition {
  defaults?: Record<string, Property>;
}

// Outside an open edit dialog jQuery finds nothing: any call on it gives
// another such empty result.
const nothing: unknown = new Proxy(function () {}, {
  get: (_target, key) => key === "length" ? 0 : key === "val" ? () => undefined : nothing,
  apply: () => nothing
});

// The flows the editor's checks see: another node (set per check), and the
// one broker node there is, "b1".
const flows = {other: {} as Record<string, unknown>};
const RED = {
  nodes: {
    eachNode: (visit: (node: unknown) => void) => visit(flows.other),
    filterNodes: () => [flows.other],
    node: (id: unknown) => id === "b1" ? {id: "b1", type: "mqtt-broker"} : null,
    getType: (type: unknown) => type === "mqtt-broker" ? {category: "config"} : null
  },
  validators: {number: () => (_value: unknown, _opt: unknown) => true},
  _: (key: string, values?: Record<string, unknown>) => `${values?.prop ?? ""}: ${key}`,
  events: {on: () => undefined}
};

// Every node type's editor definition, from the editors Node-RED loads.
function editors(): {file: string; type: string; defaults: Record<string, Property>}[] {
  const dir = resolve(__dirname, "../nodes");
  return readdirSync(dir).filter((name) => name.endsWith(".html")).flatMap((file) => {
    const html = readFileSync(resolve(dir, file), "utf8");
    return [...html.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g)].flatMap(([, script]) => {
      const found: {file: string; type: string; defaults: Record<string, Property>}[] = [];
      const registering = {...RED, nodes: {...RED.nodes, registerType: (type: string, {defaults = {}}: Definition) => found.push({file, type, defaults})}};
      new Function("RED", "$", script!)(registering, nothing);
      return found;
    });
  });
}

const savedNode = (type: string, defaults: Record<string, Property>, saved: Record<string, unknown>) =>
  ({...Object.fromEntries(Object.entries(defaults).map(([key, {value}]) => [key, value])), ...saved, id: "node-1", type});

// Whether Node-RED 5.0's editor (validateNodeProperty, the same from 5.0.0
// to 5.0.12) takes a config-node property's value as valid.
function editorAccepts(property: Property, node: Record<string, unknown>, value: unknown): boolean {
  if (property.required && value === "") return false;
  if (property.required === false && value === "") return true;
  if (property.validate) {
    const result = property.validate.call(node, value, {});
    return property.validate.length === 2 && typeof result === "string" ? false : Boolean(result);
  }
  if (!value || value === "_ADD_") return "required" in property && !property.required;
  return RED.nodes.node(value) !== null;
}

const values: unknown[] = [undefined, null, "", " ", "_ADD_", "x", "Good night", "--", "0", "-1", "1", "100", "07:00", "25:99", "{}", "[]", "[\"a\"]",
  "{\"a\":1}", "not json", 0, -1, 1, 1e9, true, false, {}, []];

test("an editor check that can return a message takes (value, opt), so the editor shows it", () => {
  const messages: string[] = [];
  const wrong: string[] = [];
  for (const {file, type, defaults} of editors()) {
    const node = savedNode(type, defaults, {});
    for (const [key, {validate}] of Object.entries(defaults)) {
      if (typeof validate !== "function") continue;
      const said = values.flatMap((value) => {
        // Each check also meets another node of its type with the value it
        // is given, as a name another node already has.
        flows.other = {...node, id: "node-2", [key]: value};
        try {
          const result = validate.call({...node}, value, {});
          return typeof result === "string" ? [result] : [];
        } catch {
          return [];
        }
      });
      if (said.length === 0) continue;
      messages.push(`${type}.${key}`);
      if (validate.length !== 2) wrong.push(`${file}: ${type}.${key} says ${JSON.stringify(said[0])} but takes ${validate.length} parameter(s)`);
    }
  }
  assert.ok(messages.includes("home-lighting-scene.name"), "the scene's name check is among those found");
  assert.deepEqual(wrong, []);
});

// Nodes that do nothing useful without a Broker: each device adapter reads
// and commands its device over MQTT only through it (its runtime refuses to
// start without one), and the two that always publish exist for their MQTT
// side.
const BROKER_ALWAYS = ["home-device-apollo-r-pro-1", "home-device-everything-presence-one", "home-device-shelly-cover", "home-device-shelly-gen1-temperature",
  "home-device-shelly-power", "home-device-shelly-switch", "home-device-wled", "home-device-z2m-button", "home-device-z2m-cover", "home-device-z2m-heating",
  "home-device-z2m-light", "home-device-z2m-network-health", "home-device-z2m-power", "home-device-z2m-sensor", "home-house-schedule-mqtt",
  "home-theatre-state-contract"];
// Nodes that need one only to publish (Publish on): without one they still do
// their work, publishing nothing.
const BROKER_TO_PUBLISH = ["home-alerts-hub", "home-cover-comfort-policy", "home-cover-controller", "home-house-heating", "home-house-hot-water",
  "home-lighting-circadian-policy", "home-lighting-motion-policy", "home-lighting-occupancy", "home-lighting-room-controller", "home-lighting-scene",
  "home-routine", "home-theatre-avr-controller"];

test("a node that can't do its work without a Broker is marked without one, saved or new; one that needs it only to publish, while it publishes", () => {
  const withBroker = editors().filter(({defaults}) => defaults.broker);
  assert.deepEqual(withBroker.map(({type}) => type).sort(), [...BROKER_ALWAYS, ...BROKER_TO_PUBLISH].sort(), "every node with a Broker is in one list");
  const accepted: string[] = [];
  for (const {type, defaults} of withBroker) {
    const broker = defaults.broker!;
    const publishes = BROKER_ALWAYS.includes(type) ? [undefined, "off", "state", "discovery"] : ["state", "discovery"];
    for (const homeAssistant of publishes) {
      // A node new from the palette, and one saved without the setting
      // (the editor gives a saved node no defaults: its missing keys are
      // undefined).
      for (const [saved, value] of [["new", ""], ["saved without it", undefined], ["left on Add new", "_ADD_"], ["its broker gone", "gone"]] as const) {
        if (editorAccepts(broker, savedNode(type, defaults, {homeAssistant}), value)) accepted.push(`${type} (${homeAssistant}) ${saved}`);
      }
      assert.equal(editorAccepts(broker, savedNode(type, defaults, {homeAssistant}), "b1"), true, `${type} with a broker`);
    }
    if (BROKER_TO_PUBLISH.includes(type)) {
      for (const homeAssistant of ["off", undefined]) assert.equal(editorAccepts(broker, savedNode(type, defaults, {homeAssistant}), ""), true, `${type} not publishing`);
    }
  }
  assert.deepEqual(accepted, []);
});
