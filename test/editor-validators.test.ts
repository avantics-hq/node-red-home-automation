"use strict";

// Every node's editor checks: one that can return a message must take
// (value, opt), as Node-RED 5's validateNodeProperty shows a check's message
// only from a check of two parameters, and takes any other string as valid.

import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";

type Validate = ((this: Record<string, unknown>, value: unknown, opt?: unknown) => unknown) & {length: number};
interface Definition {
  defaults?: Record<string, {value?: unknown; validate?: Validate}>;
}

// Outside an open edit dialog jQuery finds nothing: any call on it gives
// another such empty result.
const nothing: unknown = new Proxy(function () {}, {
  get: (_target, key) => key === "length" ? 0 : key === "val" ? () => undefined : nothing,
  apply: () => nothing
});

const values: unknown[] = [undefined, null, "", " ", "_ADD_", "x", "Good night", "--", "0", "-1", "1", "100", "07:00", "25:99", "{}", "[]", "[\"a\"]",
  "{\"a\":1}", "not json", 0, -1, 1, 1e9, true, false, {}, []];

test("an editor check that can return a message takes (value, opt), so the editor shows it", () => {
  const dir = resolve(__dirname, "../nodes");
  const messages: string[] = [];
  const wrong: string[] = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".html"))) {
    const html = readFileSync(resolve(dir, file), "utf8");
    for (const [, script] of html.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g)) {
      const definitions: [string, Definition][] = [];
      // Each check also meets another node of its type with the value it is
      // given, as a name another node already has.
      let other: Record<string, unknown> = {};
      const RED = {
        nodes: {registerType: (type: string, definition: Definition) => definitions.push([type, definition]), eachNode: (visit: (node: unknown) => void) => visit(other),
          filterNodes: () => [other], node: () => null, getType: () => null},
        validators: {number: () => (_value: unknown, _opt: unknown) => true},
        _: (key: string) => key,
        events: {on: () => undefined}
      };
      new Function("RED", "$", script!)(RED, nothing);
      for (const [type, {defaults = {}}] of definitions) {
        const node = {...Object.fromEntries(Object.entries(defaults).map(([key, {value}]) => [key, value])), id: "node-1", type};
        for (const [key, {validate}] of Object.entries(defaults)) {
          if (typeof validate !== "function") continue;
          const said = values.flatMap((value) => {
            other = {...node, id: "node-2", [key]: value};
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
    }
  }
  assert.ok(messages.includes("home-lighting-scene.name"), "the scene's name check is among those found");
  assert.deepEqual(wrong, []);
});
