"use strict";

// The routine's editor: one output, and its name its own among routines,
// marked with a message Node-RED shows.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";

type Node = Record<string, unknown> & {id: string; type: string};
type Validate = (this: Node, value: unknown, opt?: unknown) => true | false | string;
interface Definition {
  defaults: Record<string, {value: unknown; validate?: Validate}>;
  outputs: number;
}

test("a name another routine has, compared as in its topics, is marked with a message Node-RED shows", () => {
  const nodes: Node[] = [{id: "r1", type: "home-routine", name: "Good night"}, {id: "r2", type: "home-routine", name: "All off"}, {id: "s1", type: "home-lighting-scene", name: "Film night"}];
  let definition: Definition | undefined;
  const RED = {nodes: {registerType: (_type: string, value: Definition) => { definition = value; }, eachNode: (each: (node: Node) => void) => nodes.forEach(each)}};
  const html = readFileSync(resolve(__dirname, "../nodes/routine.html"), "utf8");
  new Function("RED", "$", /<script type="text\/javascript">([\s\S]*?)<\/script>/.exec(html)![1]!)(RED, () => ({length: 0}));
  assert.equal(definition!.outputs, 1);
  const validate = definition!.defaults.name!.validate!;
  // Node-RED 5.0.10 shows a check's message only from one taking (value, opt).
  assert.equal(validate.length, 2);
  const name = (id: string, value: string) => validate.call({id, type: "home-routine"}, value, {});
  assert.equal(name("r2", "All off"), true, "its own name");
  assert.equal(name("r2", "GOOD NIGHT"), "another routine has this name");
  assert.equal(name("r3", "good_night"), "another routine has this name");
  assert.equal(name("r3", "Film night"), true, "another kind of node's name");
  assert.equal(name("r3", "--"), false, "no letter or digit");
});
