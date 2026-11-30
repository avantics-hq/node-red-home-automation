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
