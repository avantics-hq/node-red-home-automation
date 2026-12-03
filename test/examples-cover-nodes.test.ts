"use strict";

// The Flow Library scorecard's "Nodes have examples" check (node-red-dev
// CLI, N02): every node type the package registers, config nodes aside,
// appears as a node's type in some examples/*.json. Mirrored here so a new
// node can't ship without one.
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";

const root = resolve(__dirname, "../..");

test("every node type the package registers, config nodes aside, is in an example (the Flow Library's N02)", () => {
  const manifest = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {"node-red": {nodes: Record<string, string>}};
  const types: string[] = [];
  for (const file of Object.values(manifest["node-red"].nodes)) {
    const html = readFileSync(resolve(root, file.replace(/^dist\//, "").replace(/\.js$/, ".html")), "utf8");
    for (const match of html.matchAll(/registerType\(\s*["']([^"']+)["']\s*,\s*\{([\s\S]*?)category:\s*["']([^"']+)["']/g)) {
      if (match[3] !== "config") types.push(match[1]!);
    }
  }
  assert.ok(types.length > 20, "the node types were found");
  const used = new Set<string>();
  for (const file of readdirSync(resolve(root, "examples")).filter((name) => name.endsWith(".json"))) {
    for (const node of JSON.parse(readFileSync(resolve(root, "examples", file), "utf8")) as Array<{type: string}>) used.add(node.type);
  }
  assert.deepEqual(types.filter((type) => !used.has(type)).sort(), [], "node types with no example");
});

// 7.0's shapes, so an example can't ship a path 7.0 removed.
test("every example is on 7.0's shapes: a Broker on every node that talks MQTT, no MQTT in, out or Status nodes, no removed settings", () => {
  // Node types that always talk MQTT, and publishing nodes, which do when set to publish.
  const devices = ["home-z2m-light", "home-z2m-cover", "home-shelly-cover", "home-shelly-switch", "home-wled", "home-z2m-button",
    "home-z2m-sensor", "home-z2m-power", "home-shelly-power", "home-everything-presence-one", "home-apollo-r-pro-1",
    "home-house-schedule-mqtt", "home-theatre-state-contract"];
  const problems: string[] = [];
  for (const file of readdirSync(resolve(root, "examples")).filter((name) => name.endsWith(".json"))) {
    for (const node of JSON.parse(readFileSync(resolve(root, "examples", file), "utf8")) as Array<Record<string, unknown> & {type: string; id: string}>) {
      const say = (what: string) => problems.push(`${file}: ${node.type} ${node.id}: ${what}`);
      if (["mqtt in", "mqtt out", "status"].includes(node.type)) say("MQTT in, out or Status node");
      const publishes = node.homeAssistant === "state" || node.homeAssistant === "discovery";
      if ((devices.includes(node.type) || (node.type.startsWith("home-") && publishes)) && !node.broker) say("no Broker");
      if (node.type === "home-avr-controller" && node.receiverCommands !== "neutral") say("Receiver commands not neutral");
      if (node.type === "home-display-mode-controller") {
        if (node.projectorPower !== "set-power") say("Projector power not set power");
        for (const host of ["tvHost", "screenHost", "projectorPowerMeterHost", "projectorMeterHost"]) if (node[host]) say(`${host} set`);
        if (((node.wires as string[][] | undefined)?.[0] ?? []).length) say("output 1 wired (unused since 7.0)");
      }
      if (node.type === "home-backlighting-controller" && node.drives !== "light") say("Drives not a light");
      if (node.type === "home-wled" && !node.target) say("no Target");
    }
  }
  assert.deepEqual(problems, []);
});
