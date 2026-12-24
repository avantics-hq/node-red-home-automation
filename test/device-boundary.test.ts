"use strict";

// Generic logic depends on neutral contracts, never on a device's module:
// a second device family implements the contract, and nothing generic
// changes. Device modules are named after their family (z2m-light,
// shelly-cover, denon-avr, ...), so the set is derived from the file names,
// not kept by hand: every lib/ and nodes/ module whose name doesn't start
// with a family's prefix is generic, including any added later. A device
// module may use its own family's modules and generic ones, never another
// family's (a Shelly meter doesn't take its reading from a Zigbee2MQTT file).

import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {basename, resolve} from "node:path";
import test from "node:test";

const root = resolve(__dirname, "../..");
// Each device family, by its modules' name prefix. ESPHome's ready-made
// devices (the Apollo and Everything Presence nodes) are ESPHome's.
const FAMILIES: Record<string, RegExp> = {
  zigbee2mqtt: /^z2m-/,
  shelly: /^shelly-/,
  wled: /^wled/,
  esphome: /^(esphome-|apollo-|everything-presence-)/,
  sony: /^sony-/,
  denon: /^denon-/,
  broadlink: /^broadlink-/,
  awair: /^awair-/
};
// Generic modules that still depend on a device module, each with its
// reason. Any other is a failure.
const KNOWN: Record<string, string> = {
  // The receiver controller takes its dB range, rounding and reading
  // types from the Denon protocol: moving them to a neutral receiver
  // contract is its own change (#408).
  "lib/avr-controller.ts -> ./denon-protocol": "receiver contract",
  "lib/avr-publishing.ts -> ./denon-protocol": "receiver contract"
};

const family = (module: string) => Object.entries(FAMILIES).find(([, prefix]) => prefix.test(basename(module).replace(/\.ts$/, "")))?.[0] ?? null;
const modules = ["lib", "nodes"].flatMap((dir) => readdirSync(resolve(root, dir)).filter((name) => name.endsWith(".ts")).map((name) => `${dir}/${name}`));
const imports = (source: string) => [...source.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]!);

// Every import that crosses the boundary: generic to device, or one family to another.
function crossings(files: Array<[string, string]>): string[] {
  return files.flatMap(([file, source]) => {
    const own = family(file);
    return imports(source).filter((from) => {
      const to = family(from);
      return to !== null && to !== own;
    }).map((from) => `${file} -> ${from}`);
  });
}

test("generic modules import no device module, and no device family imports another's: the set derived from the file names", () => {
  // The derived sets are what they should be: the heating nodes generic, the receiver's device node Zigbee2MQTT's.
  const generic = modules.filter((file) => family(file) === null);
  for (const file of ["lib/heating-requests.ts", "lib/heating-policies.ts", "nodes/heating-channel.ts", "lib/room-controller.ts", "lib/leak.ts", "lib/cover-controller.ts",
    "lib/theatre-state.ts", "lib/avr-controller.ts"]) assert.ok(generic.includes(file), `${file} is generic`);
  assert.equal(family("lib/z2m-heating-requests.ts"), "zigbee2mqtt");
  assert.equal(family("nodes/everything-presence-one.ts"), "esphome");
  assert.ok(modules.filter((file) => family(file) !== null).length >= 20, "the device modules are found");
  const found = crossings(modules.map((file) => [file, readFileSync(resolve(root, file), "utf8")]));
  assert.deepEqual(found.filter((crossing) => !(crossing in KNOWN)), [], "a new dependency on a device module");
  // A known one fixed: take it off the list.
  assert.deepEqual(Object.keys(KNOWN).filter((crossing) => !found.includes(crossing)), [], "listed but no longer there");
});

test("the boundary scan's control: a generic or a device module importing another family's module fails it", () => {
  assert.deepEqual(crossings([["lib/new-policy.ts", 'import {x} from "./z2m-light";\nimport {y} from "./settings";']]), ["lib/new-policy.ts -> ./z2m-light"]);
  assert.deepEqual(crossings([["nodes/new-node.ts", 'import type {Z} from "../lib/shelly-gen2";']]), ["nodes/new-node.ts -> ../lib/shelly-gen2"]);
  assert.deepEqual(crossings([["lib/shelly-new.ts", 'import type {P} from "./z2m-power";']]), ["lib/shelly-new.ts -> ./z2m-power"]);
  // Its own family's, and generic ones, are fine.
  assert.deepEqual(crossings([["lib/z2m-new.ts", 'import {a} from "./z2m-light";\nimport {b} from "./power-reading";']]), []);
});
