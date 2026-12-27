"use strict";

import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";
import {runInNewContext} from "node:vm";

// Each node reference page (docs-src/pages, "node" in its settings) must
// match the node's editor definition, so a setting added, renamed or
// re-defaulted in the editor can't leave its page behind.

const root = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

interface EditorDefinition {
  category?: string;
  outputs?: number;
  defaults: Record<string, {value?: unknown; type?: string}>;
  credentials?: Record<string, unknown>;
}

const nodeFiles = (JSON.parse(read("package.json")) as {"node-red": {nodes: Record<string, string>}})["node-red"].nodes;

// The definition the editor registers, from the node's HTML, with the
// editor's globals stubbed out: the first it registers (a renamed node's new
// type, before its name before 7.0). `type` is the node's set in
// package.json.
function editorDefinition(type: string): EditorDefinition {
  const html = read(`dist/nodes/${nodeFiles[type]!.split("/").pop()!.replace(/\.js$/, ".html")}`);
  let definition: EditorDefinition | undefined;
  const stub: unknown = new Proxy(function () {}, {get: () => stub, apply: () => stub});
  const RED = new Proxy({}, {
    get: (_, key) => key === "nodes"
      ? {registerType: (_registered: string, value: EditorDefinition) => { if (!definition) definition = value; }}
      : stub
  });
  for (const [, script] of html.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g)) {
    runInNewContext(script!, {RED, $: stub, jQuery: stub, window: stub, document: stub, HomeRenamed: stub});
  }
  assert.ok(definition, `${type} registers no editor definition`);
  return definition;
}

interface ReferencePage {file: string; node: string; text: string}

function referencePages(): ReferencePage[] {
  return readdirSync(resolve(root, "docs-src/pages"))
    .map((file) => {
      const text = read(`docs-src/pages/${file}`);
      const settings = JSON.parse(/^<!--([\s\S]*?)-->/.exec(text)![1]!) as {node?: string};
      return {file, node: settings.node ?? "", text};
    })
    .filter((page) => page.node);
}

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

test("each reference page's meta line gives its node's outputs, and its outputs table a row per port", () => {
  const problems: string[] = [];
  for (const page of referencePages()) {
    const outputs = editorDefinition(page.node).outputs ?? 0;
    const meta = /<div class="meta">([\s\S]*?)<\/div>/.exec(page.text)![1]!;
    const count = Number(/(\d+) outputs?\b/.exec(meta)?.[1] ?? 0);
    // A cover group's outputs follow its members, and a routine's its targets.
    const varies = /per (member|target)/.test(meta);
    if (count !== outputs && !varies) problems.push(`${page.file}: the meta line says ${count} outputs, the node has ${outputs}`);
    const table = /<section id="outputs">[\s\S]*?<\/section>/.exec(page.text)?.[0] ?? "";
    const ports = [...table.matchAll(/<tr><td>(\d+) · /g)].map(([, port]) => Number(port));
    if (ports.length && !varies && ports.join() !== Array.from({length: outputs}, (_, port) => port + 1).join()) {
      problems.push(`${page.file}: the outputs table's ports are ${ports.join(", ")}, the node has ${outputs}`);
    }
  }
  assert.deepEqual(problems, []);
});

test("every node the package registers has a reference page", () => {
  const documented = new Set(referencePages().map((page) => page.node));
  assert.deepEqual(Object.keys(nodeFiles).filter((type) => !documented.has(type)), []);
});

test("each reference page documents every editor setting of its node, and no others", () => {
  for (const page of referencePages()) {
    const definition = editorDefinition(page.node);
    const keys = [...Object.keys(definition.defaults), ...Object.keys(definition.credentials ?? {})];
    const rows = new Map([...page.text.matchAll(/<tr><td>[^<]*<span class="field">([\w]+) · [^<]*<\/span><\/td><td>([\s\S]*?)<\/td>/g)]
      .map(([, key, cell]) => [key!, plain(cell!)]));
    for (const key of keys) {
      assert.ok(rows.has(key) || new RegExp(`<code>${key}\\b`).test(page.text), `${page.file}: ${key} is not documented`);
    }
    for (const key of rows.keys()) {
      assert.ok(keys.includes(key), `${page.file}: the settings table lists ${key}, which ${page.node} doesn't have`);
    }
    for (const [key, cell] of rows) {
      const value = definition.defaults[key]?.value;
      // null: set when the node is added (onadd), so the page describes it.
      if (value === undefined || value === null) continue;
      // "_DEFAULT_" is the editor's marker for a name cleared when added.
      const expected = value === "" || value === "_DEFAULT_" ? ["Empty", "None"] : [typeof value === "string" ? value : JSON.stringify(value)];
      // A whole token, so 120 doesn't pass for a page that says 12.
      const token = (text: string) => new RegExp(`(?<![\\w.-])${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w.-])`);
      assert.ok(expected.some((text) => token(text).test(cell)), `${page.file}: ${key} defaults to ${JSON.stringify(value)}, the page says "${cell}"`);
    }
  }
});

test("each reference page's category tag is its node's palette category, from the editor definition", () => {
  for (const page of referencePages()) {
    const category = editorDefinition(page.node).category;
    const built = read(`docs/${page.file}`);
    const meta = /<div class="meta">([\s\S]*?)<\/div>/.exec(built)![1]!;
    const tags = [...meta.matchAll(/<span class="tag">([^<]*)<\/span>/g)].map(([, tag]) => tag);
    if (category === "config") assert.ok(!tags.includes("config"), page.file);
    else assert.equal(tags.at(-1), category, page.file);
    // The source carries no category of its own, to drift.
    assert.ok(!/<span class="tag">home [a-z]+<\/span>/.test(page.text.split("</div>")[0]!), page.file);
  }
});
