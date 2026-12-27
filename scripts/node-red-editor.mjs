// The packaged example flows in a real Node-RED editor: started as a user
// would have them, with every example on its own tab, and the editor opened
// in headless Chromium. Catches what the runtime smoke can't see: a node the
// editor marks invalid (a warning triangle on import), a node placed off the
// canvas, an edit dialog that fails to open, a page error, and the request
// actions' data not served from the package's resources folder.
//
// Usage:
//   node scripts/node-red-editor.mjs check <dir>
//   node scripts/node-red-editor.mjs screenshots <dir> [<out dir>]
// <dir> holds node-red, puppeteer and the packed package in node_modules
// (see CONTRIBUTING); the userDir is made inside it. `screenshots` writes the
// docs site's example images (docs/images/example-*.png by default).
import {spawn} from "node:child_process";
import {createRequire} from "node:module";
import {mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const [command, dirArgument, outArgument] = process.argv.slice(2);
if (!["check", "screenshots"].includes(command) || !dirArgument) {
  throw new Error("usage: node scripts/node-red-editor.mjs check|screenshots <dir> [<out dir>]");
}
const dir = resolve(dirArgument);
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(dir, "package.json"));
// puppeteer is ESM-only: imported from the dir, as require() can't load it
// before Node 22.12 (the package supports 22.9).
const puppeteerModule = await import(pathToFileURL(require.resolve("puppeteer")).href);
const puppeteer = puppeteerModule.default ?? puppeteerModule;
const packageName = "@avantics/node-red-home-automation";
const packageDir = dirname(require.resolve(`${packageName}/package.json`));
const PORT = 18890;
const URL = `http://127.0.0.1:${PORT}/`;

// What the examples leave for you to fill in: invalid until you do.
const LEFT_FOR_YOU = new Set(["home-device-broadlink-ir host", "home-device-sony-bravia host", "home-device-denon-avr host",
  "home-theatre-state-contract area", "home-alerts-ntfy topic"]);

// The docs site's example images: the inject nodes pressed first, so the
// statuses show the flow working; `clock` sets Node-RED's clock (so the cover
// comfort policy has sun on the glass), and `settleMs` waits, past its
// five-minute warm-up.
const SHOTS = [
  {example: "Room lighting", file: "example-room-lighting.png", press: ["motion detected", "illuminance 5 lx"]},
  {example: "Scene", file: "example-scene.png", press: ["start"]},
  {example: "Cover comfort", file: "example-cover-comfort.png", press: ["room 25 °C", "outdoor 27 °C", "window closed"],
    clock: "2026-06-21T14:30:00+01:00", settleMs: 5 * 60_000 + 20_000}
];

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Every example on its own tab, as the flows Node-RED starts with.
function exampleFlows() {
  const flows = [];
  const seen = new Set();
  for (const file of readdirSync(join(packageDir, "examples")).filter((name) => name.endsWith(".json")).sort()) {
    const tab = "tab-" + file.replace(/\.json$/, "").replace(/\W+/g, "-");
    flows.push({id: tab, type: "tab", label: file.replace(/\.json$/, "")});
    for (const node of JSON.parse(readFileSync(join(packageDir, "examples", file), "utf8"))) {
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      flows.push("x" in node && !node.z ? {...node, z: tab} : node);
    }
  }
  return flows;
}

// Stops a Node-RED started here, and waits until it has gone, so the next
// one doesn't find its port answered by the last.
function stopNodeRed(nodeRed) {
  if (!nodeRed || nodeRed.child.exitCode !== null) return Promise.resolve();
  return new Promise((done) => {
    nodeRed.child.once("exit", done);
    nodeRed.child.kill();
  });
}

async function startNodeRed(clock) {
  const userDir = join(dir, "editor-user");
  rmSync(userDir, {recursive: true, force: true});
  mkdirSync(userDir, {recursive: true});
  writeFileSync(join(userDir, "flows.json"), JSON.stringify(exampleFlows()));
  writeFileSync(join(userDir, "settings.js"), `module.exports = {
  uiPort: ${PORT}, uiHost: "127.0.0.1", flowFile: "flows.json", credentialSecret: "editor-check-only",
  logging: {console: {level: "warn"}}, editorTheme: {tours: false, projects: {enabled: false}}
};\n`);
  const args = [...(clock ? ["-r", join(here, "fake-clock.cjs")] : []), require.resolve("node-red/red.js"), "-u", userDir, "-s", join(userDir, "settings.js")];
  const child = spawn(process.execPath, args, {cwd: dir, env: {...process.env, FAKE_NOW: clock ?? ""}, stdio: ["ignore", "pipe", "pipe"]});
  let log = "";
  child.stdout.on("data", (chunk) => { log += chunk; });
  child.stderr.on("data", (chunk) => { log += chunk; });
  for (let i = 0; i < 120; i += 1) {
    try {
      if ((await fetch(URL + "flows")).ok) return {child, log: () => log};
    } catch { /* not up yet */ }
    await wait(500);
  }
  child.kill();
  throw new Error("Node-RED didn't start:\n" + log);
}

async function openEditor(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(URL, {waitUntil: "networkidle2"});
  await page.waitForFunction(() => window.RED?.nodes?.filterNodes({}).length > 20, {timeout: 60_000});
  await wait(2000);
  // Node-RED's own question about update notifications.
  await page.evaluate(() => $("button").filter((i, b) => /No, do not enable/.test($(b).text())).trigger("click"));
  return {page, errors};
}

async function check(browser) {
  const {page, errors} = await openEditor(browser);
  // Node-RED sizes a node only once its tab is drawn: show each in turn.
  for (const id of await page.evaluate(() => RED.nodes.getWorkspaceOrder())) {
    await page.evaluate((id) => RED.workspaces.show(id), id);
    await wait(400);
  }
  const problems = await page.evaluate((leftForYou) => {
    const found = [];
    const tab = (node) => RED.nodes.workspace(node.z)?.label ?? node.z;
    for (const node of RED.nodes.filterNodes({})) {
      if (node.valid === false) {
        const keys = (node.validationErrors ?? []).filter((key) => !leftForYou.includes(`${node.type} ${key}`));
        if (keys.length) found.push(`${tab(node)}: ${node.type} ${node.id} is invalid: ${keys.join(", ")}`);
      }
      // Its left or top edge off the canvas: cut off on import.
      if (node.x - (node.w ?? 0) / 2 < 0 || node.y - (node.h ?? 0) / 2 < 0) found.push(`${tab(node)}: ${node.type} ${node.id} is off the canvas`);
    }
    return found;
  }, [...LEFT_FOR_YOU]);
  // The request actions' data, loaded as an editor loads a module's resources: the packed file, as it is.
  const actions = await page.evaluate((name) => new Promise((loaded) => {
    $.getJSON(`resources/${name}/request-actions.json`).then(loaded, (request) => loaded({failed: request.status}));
  }), packageName);
  const packed = JSON.parse(readFileSync(join(packageDir, "resources", "request-actions.json"), "utf8"));
  if (JSON.stringify(actions) !== JSON.stringify(packed)) problems.push(`request-actions.json is not served as packed: ${JSON.stringify(actions).slice(0, 120)}`);
  // Every node type's edit dialog, opened and cancelled: none may raise an error.
  const types = await page.evaluate((name) => {
    const ours = Object.values(RED.nodes.registry.getModule(name)?.sets ?? {}).flatMap((set) => set.types);
    const byType = new Map();
    for (const node of RED.nodes.filterNodes({})) if (ours.includes(node.type) && !byType.has(node.type)) byType.set(node.type, node.id);
    RED.nodes.eachConfig((node) => { if (ours.includes(node.type) && !byType.has(node.type)) byType.set(node.type, node.id); });
    return {ours: ours.length, open: [...byType]};
  }, packageName);
  for (const [type, id] of types.open) {
    const before = errors.length;
    await page.evaluate((id) => {
      const node = RED.nodes.node(id);
      if (node._def.category === "config") RED.editor.editConfig("", node.type, node.id);
      else RED.editor.edit(node);
    }, id);
    await wait(900);
    await page.evaluate(() => $("#node-dialog-cancel, #node-config-dialog-cancel").last().trigger("click"));
    await wait(500);
    for (const error of errors.slice(before)) problems.push(`the ${type} edit dialog: ${error}`);
  }
  problems.push(...errors.filter((error) => !problems.some((line) => line.endsWith(error))).map((error) => `page error: ${error}`));
  console.log(JSON.stringify({examples: readdirSync(join(packageDir, "examples")).length, dialogsOpened: types.open.length, problems}, null, 2));
  return problems;
}

async function screenshots(browser, out) {
  const {page} = await openEditor(browser);
  // Node-RED's own sans-serif face, so the shots read as on a desktop
  // without it installed; the node icons keep their own font.
  await page.addStyleTag({url: "https://fonts.googleapis.com/css2?family=Arimo:wght@400;700&display=block"});
  await page.addStyleTag({content: "#red-ui-palette, #red-ui-sidebar, #red-ui-sidebar-left, #red-ui-sidebar-separator, #red-ui-palette-shade { display: none !important; } " +
    "#red-ui-workspace { left: 0 !important; right: 0 !important; } " +
    ".red-ui-flow-node-label, .red-ui-flow-node-label text, .red-ui-flow-node-status-label, .red-ui-flow-port-label { font-family: Arimo, Arial, sans-serif !important; }"});
  await page.evaluate(async () => { await document.fonts.ready; window.dispatchEvent(new Event("resize")); });
  const show = async (example) => {
    await page.evaluate((label) => {
      const id = RED.nodes.getWorkspaceOrder().find((tab) => RED.nodes.workspace(tab)?.label === label);
      if (!id) throw new Error(`no tab for the ${label} example`);
      RED.workspaces.show(id);
    }, example);
    await wait(800);
  };
  const pressAll = async (press) => {
    for (const name of press) {
      await page.evaluate((name) => {
        const node = RED.nodes.filterNodes({type: "inject", z: RED.workspaces.active()}).find((n) => n.name === name);
        if (!node) throw new Error(`no inject named ${name}`);
        return fetch("inject/" + node.id, {method: "POST"});
      }, name);
      await wait(700);
    }
  };
  const shot = async ({example, file, press}) => {
    await show(example);
    await pressAll(press);
    await wait(1500);
    await page.evaluate(() => { $(".red-ui-notification").remove(); RED.view.select(""); RED.view.redraw(true); });
    await wait(500);
    const clip = await page.evaluate(() => {
      const parts = [...document.querySelectorAll("#red-ui-workspace-chart g.red-ui-flow-node, #red-ui-workspace-chart path.red-ui-flow-link-path")]
        .map((el) => el.getBoundingClientRect()).filter((rect) => rect.width && rect.height);
      const left = Math.min(...parts.map((r) => r.left)), top = Math.min(...parts.map((r) => r.top));
      const right = Math.max(...parts.map((r) => r.right)), bottom = Math.max(...parts.map((r) => r.bottom));
      return {x: Math.max(0, left - 24), y: Math.max(0, top - 20), width: right - left + 48, height: bottom - top + 44};
    });
    await page.screenshot({path: join(out, file), clip});
    console.log(`wrote ${join(out, file)}`);
  };
  // Its readings in before a warm-up ends, so its first decision is made with them.
  shot.early = async ({example, press}) => {
    await show(example);
    await pressAll(press);
  };
  return shot;
}

let nodeRed = null;
let browser = null;
let failed = false;
try {
  const launch = () => puppeteer.launch({headless: "shell", args: ["--no-sandbox"], defaultViewport: {width: 2000, height: 1100, deviceScaleFactor: 2}});
  if (command === "check") {
    nodeRed = await startNodeRed(null);
    browser = await launch();
    const problems = await check(browser);
    failed = problems.length > 0;
  } else {
    const out = resolve(outArgument || join(here, "..", "docs", "images"));
    mkdirSync(out, {recursive: true});
    // One Node-RED per clock: most at the real time, the cover comfort shot on a June afternoon.
    for (const clock of [...new Set(SHOTS.map((s) => s.clock ?? null))]) {
      nodeRed = await startNodeRed(clock);
      browser = await launch();
      const shot = await screenshots(browser, out);
      for (const spec of SHOTS.filter((s) => (s.clock ?? null) === clock)) {
        if (spec.settleMs) {
          await shot.early(spec);
          await wait(spec.settleMs);
        }
        await shot(spec);
      }
      await browser.close();
      browser = null;
      await stopNodeRed(nodeRed);
      nodeRed = null;
    }
  }
} finally {
  await browser?.close();
  await stopNodeRed(nodeRed);
}
if (failed) {
  console.error("Node-RED editor check failed");
  process.exit(1);
}
console.log(command === "check" ? "Node-RED editor check passed: every example loads valid and on the canvas, every edit dialog opens cleanly, and the request actions are served." : "Screenshots written.");
