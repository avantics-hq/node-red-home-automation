"use strict";

// The compatibility register (lib/compat.ts) and the code carry each other:
// every "compat: <id>" names a rule in it, every rule has code, and no code
// speaks of an older version outside a tagged block, so a shim can't be
// added without its entry, and a major version's removals are mechanical.

import assert from "node:assert/strict";
import {existsSync, readFileSync, readdirSync} from "node:fs";
import {join, resolve} from "node:path";
import test from "node:test";
import {COMPAT} from "../lib/compat";

const root = resolve(__dirname, "../..");
// Words that mark code kept for an older version.
const HISTORY = /before 7\.0|saved before|8\.0|removed in [67]\.|legacy|deprecated|its name before|before 6\.0|before 5\.0|until migrated/i;
const TAG = /\/\/ compat: ([a-z0-9-]+)/;

interface Line {file: string; number: number; text: string; code: boolean}

// The package's code: lib and nodes (TypeScript, and the editors' scripts,
// not their templates or help) and resources; the register itself aside.
function codeLines(): Line[] {
  const files = [
    ...readdirSync(join(root, "lib")).filter((name) => name.endsWith(".ts") && name !== "compat.ts").map((name) => `lib/${name}`),
    ...readdirSync(join(root, "nodes")).filter((name) => name.endsWith(".ts") || name.endsWith(".html")).map((name) => `nodes/${name}`),
    // The editor's resources, if the package has any.
    ...(existsSync(join(root, "resources")) ? readdirSync(join(root, "resources")).filter((name) => name.endsWith(".js")).map((name) => `resources/${name}`) : [])
  ];
  const lines: Line[] = [];
  for (const file of files) {
    let script = !file.endsWith(".html");
    readFileSync(join(root, file), "utf8").split("\n").forEach((text, index) => {
      if (file.endsWith(".html") && text.includes('<script type="text/javascript">')) script = true;
      lines.push({file, number: index + 1, text, code: script});
      if (file.endsWith(".html") && text.includes("</script>")) script = false;
    });
  }
  return lines;
}

// Each line with the tag covering it: a tag covers its comment block and the
// code under it, to the next blank line or the next comment that follows code.
function tagged(lines: Line[]) {
  const out: Array<Line & {tag: string | null}> = [];
  let tag: string | null = null;
  let file = "";
  let previousComment = false;
  for (const line of lines) {
    const comment = line.text.trim().startsWith("//");
    if (line.file !== file || line.text.trim() === "" || (comment && !previousComment)) tag = null;
    file = line.file;
    previousComment = comment;
    const match = TAG.exec(line.text);
    if (match) tag = match[1]!;
    out.push({...line, tag});
  }
  return out;
}

test("every compat tag names a rule in the register, and every rule has its code", () => {
  const ids = new Set(COMPAT.map(({id}) => id));
  assert.equal(ids.size, COMPAT.length, "ids are unique");
  const used = new Map<string, number>();
  for (const line of codeLines()) {
    const match = TAG.exec(line.text);
    if (!match) continue;
    assert.ok(ids.has(match[1]!), `${line.file}:${line.number}: compat: ${match[1]} isn't in lib/compat.ts`);
    used.set(match[1]!, (used.get(match[1]!) ?? 0) + 1);
  }
  for (const {id} of COMPAT) assert.ok(used.get(id), `lib/compat.ts: ${id} has no code tagged compat: ${id}`);
});

test("no code speaks of an older version outside a compat block: a shim has its register entry", () => {
  const loose = tagged(codeLines()).filter((line) => line.code && HISTORY.test(line.text) && !line.tag)
    .map((line) => `${line.file}:${line.number}: ${line.text.trim()}`);
  assert.deepEqual(loose, [], "tag each with // compat: <id> above its block, and add the rule to lib/compat.ts");
});

test("each rule says what it keeps working, since when, and which version removes it (or that it stays)", () => {
  for (const rule of COMPAT) {
    assert.match(rule.id, /^[a-z0-9-]+$/);
    assert.ok(rule.what.length > 20, rule.id);
    assert.ok(rule.removedIn === "12.0" || rule.removedIn === null, rule.id);
  }
  // Lasting rules are what don't come out: say so.
  for (const rule of COMPAT.filter(({removedIn}) => removedIn === null)) assert.match(rule.what, /stays|No code to remove/, rule.id);
});
