// The ntfy sender against a real ntfy server, on this machine only. Opt-in:
// not part of npm test or CI, as it downloads the server.
//
//   npm run build && node scripts/ntfy-e2e.mjs
//
// It downloads the pinned ntfy release from GitHub, checks it against the
// SHA-256 pinned here (from the release's checksums.txt), runs it on 127.0.0.1 with a temporary config
// (access denied by default, one user with a token), sends through the
// package's own ntfy code (dist/lib/ntfy.js), reads back what the server
// stored, then stops the server and removes everything it made.

import {execFileSync, spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {tmpdir} from "node:os";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const VERSION = "2.38.3";
// From the v2.38.3 release's checksums.txt, pinned so a changed download fails.
const SHA256 = {
  amd64: "b47bbfb7f93f0993aa19fc0412a686f11ea350644fcea598b8c37bcae3ced9e8",
  arm64: "43b9e0b7a841210d09cefdc75dd25f5419529cdfe2677c551c2e5b6420e03ed1"
};
const ARCH = {x64: "amd64", arm64: "arm64"}[process.arch];
if (process.platform !== "linux" || !ARCH) {
  console.error(`ntfy e2e: runs on Linux x64 or arm64, not ${process.platform} ${process.arch}`);
  process.exit(2);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ntfy = await import(pathToFileURL(join(root, "dist/lib/ntfy.js")).href).catch(() => {
  console.error("ntfy e2e: build first (npm run build)");
  process.exit(2);
});

const work = mkdtempSync(join(tmpdir(), "ntfy-e2e-"));
const results = [];
const check = (name, ok, detail = "") => results.push({name, ok: Boolean(ok), detail});
let server;

async function download(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(60_000)});
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const {port} = probe.address();
      probe.close(() => resolvePort(port));
    }).on("error", reject);
  });
}

try {
  // The release, checked against the pinned checksum.
  const name = `ntfy_${VERSION}_linux_${ARCH}`;
  const tarball = await download(`https://github.com/binwiederhier/ntfy/releases/download/v${VERSION}/${name}.tar.gz`);
  const expected = SHA256[ARCH];
  const actual = createHash("sha256").update(tarball).digest("hex");
  if (expected !== actual) throw new Error(`checksum mismatch for ${name}.tar.gz: expected ${expected}, got ${actual}`);
  writeFileSync(join(work, `${name}.tar.gz`), tarball);
  execFileSync("tar", ["-xzf", `${name}.tar.gz`], {cwd: work});
  const binary = join(work, name, "ntfy");

  // Localhost only, access denied by default, its own files.
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const config = join(work, "server.yml");
  writeFileSync(config, [
    `base-url: "${url}"`,
    `listen-http: "127.0.0.1:${port}"`,
    `cache-file: "${join(work, "cache.db")}"`,
    `auth-file: "${join(work, "user.db")}"`,
    `auth-default-access: "deny-all"`
  ].join("\n") + "\n");
  const run = (...args) => execFileSync(binary, args, {cwd: work, env: {...process.env, NTFY_PASSWORD: "e2e-password-not-secret"}, encoding: "utf8"});
  server = spawn(binary, ["serve", "--config", config], {cwd: work, stdio: "ignore"});
  for (let i = 0; ; i += 1) {
    const healthy = await fetch(`${url}/v1/health`).then((response) => response.ok, () => false);
    if (healthy) break;
    if (i > 50) throw new Error("ntfy didn't start");
    await new Promise((wait) => setTimeout(wait, 100));
  }
  // Its user file exists once it has started: a user and a token.
  run("user", "--config", config, "add", "--role=admin", "e2e");
  const token = /tk_[A-Za-z0-9]+/.exec(run("token", "--config", config, "add", "e2e"))?.[0];
  if (!token) throw new Error("ntfy didn't print a token");

  // Sent through the package's own code.
  const topic = "e2e-alerts";
  const config1 = ntfy.normaliseNtfyConfig({url, topic}, token);
  const urgent = ntfy.ntfyMessage(config1, {reason: "raised", severity: "urgent", title: "Under the sink leak", message: "Water detected: Under the sink is wet"});
  const info = ntfy.ntfyMessage(config1, {reason: "raised", severity: "info", title: "Dishwasher finished", message: "Dishwasher has finished, after 95 minutes"});
  const cleared = ntfy.ntfyMessage(config1, {reason: "cleared", severity: "urgent", title: "Under the sink leak", message: "Under the sink: dry, and cleared"});
  for (const message of [urgent, info, cleared]) await ntfy.sendNtfy(config1, message, fetch);
  const polled = await (await fetch(`${url}/${topic}/json?poll=1`, {headers: {Authorization: `Bearer ${token}`}})).text();
  const stored = polled.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)).filter((event) => event.event === "message");
  const find = (title) => stored.find((event) => event.title === title);
  const u = find(urgent.title);
  check("urgent stored, priority 5, its tags and message", u?.priority === 5 && u.message === urgent.message && JSON.stringify(u.tags) === JSON.stringify(urgent.tags),
    u ? `priority ${u.priority}, tags ${JSON.stringify(u.tags)}` : "not stored");
  const i = find(info.title);
  // ntfy leaves out the default priority, 3.
  check("info stored, priority 3", i && (i.priority ?? 3) === 3, i ? `priority ${i.priority ?? 3}` : "not stored");
  const c = find(cleared.title);
  check("a clear stored, priority 2", c?.priority === 2, c ? `priority ${c.priority}, title ${c.title}` : "not stored");

  // Refusals: coded, and not worth a retry.
  const refusal = async (secret) => {
    try {
      await ntfy.sendNtfy(ntfy.normaliseNtfyConfig({url, topic}, secret), info, fetch);
      return null;
    } catch (error) {
      return error.code;
    }
  };
  const wrong = await refusal("tk_wrongwrongwrongwrongwrongwr");
  check("a wrong token refused, not retried", wrong && !ntfy.retryable(wrong), String(wrong));
  const none = await refusal("");
  check("no token refused by a deny-all server, not retried", none && !ntfy.retryable(none), String(none));
} catch (error) {
  check("ran", false, error instanceof Error ? error.message : String(error));
} finally {
  server?.kill();
  rmSync(work, {recursive: true, force: true});
}

for (const {name, ok, detail} of results) console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
const failed = results.filter(({ok}) => !ok).length;
console.log(failed ? `ntfy e2e failed: ${failed} of ${results.length}` : `ntfy e2e passed against ntfy server ${VERSION}: ${results.length} checks`);
process.exit(failed ? 1 : 0);
