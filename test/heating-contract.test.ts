"use strict";

// The heating and hot water nodes depend on the neutral heating request
// contract (lib/heating-requests.ts), never on a device's module: a second
// receiver's device node implements the contract, and nothing generic changes.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";

const root = resolve(__dirname, "../..");
// The generic heating modules: the nodes, their reporting, figures, controls and the contract itself.
const GENERIC = ["lib/heating-requests.ts", "lib/heating-controls.ts", "lib/heating-reporting.ts", "lib/heating-figures.ts", "lib/hot-water-ready.ts",
  "lib/room-temperature.ts", "nodes/heating-channel.ts", "nodes/heating.ts", "nodes/hot-water.ts"];

test("the generic heating modules import no device module (z2m-*), only the neutral contract", () => {
  const imports = (file: string) => [...readFileSync(resolve(root, file), "utf8").matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1]!);
  const deviceImports = GENERIC.flatMap((file) => imports(file).filter((from) => /(^|\/)z2m-/.test(from)).map((from) => `${file} imports ${from}`));
  assert.deepEqual(deviceImports, []);
  // The scan sees imports: the controls do import the contract.
  assert.ok(imports("lib/heating-controls.ts").includes("./heating-requests"));
});
