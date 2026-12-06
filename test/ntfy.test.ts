"use strict";

import assert from "node:assert/strict";
import {createServer} from "node:http";
import test from "node:test";
import {normaliseNtfyConfig, ntfyMessage, retryable, sendNtfy} from "../lib/ntfy";

test("ntfy settings: ntfy.sh by default, a self-hosted URL, a topic, the token apart", () => {
  assert.deepEqual(normaliseNtfyConfig({topic: "house-alerts-x7"}, ""), {url: "https://ntfy.sh", topic: "house-alerts-x7", token: null});
  assert.deepEqual(normaliseNtfyConfig({url: "http://ntfy.home.invalid:8080/", topic: "a"}, " tk_secret "), {url: "http://ntfy.home.invalid:8080", topic: "a", token: "tk_secret"});
  assert.throws(() => normaliseNtfyConfig({url: "ftp://x", topic: "a"}, ""), /http:\/\/ or https:\/\//);
  assert.throws(() => normaliseNtfyConfig({url: "https://user:pw@127.0.0.1", topic: "a"}, ""), /Token, not in the URL/);
  assert.throws(() => normaliseNtfyConfig({topic: "has space"}, ""), /topic must be/);
  assert.throws(() => normaliseNtfyConfig({topic: ""}, ""), /topic must be/);
});

test("a hub notification as ntfy's message: priority and tag by severity; a clear quiet", () => {
  const config = normaliseNtfyConfig({topic: "t"}, "");
  assert.deepEqual(ntfyMessage(config, {reason: "raised", severity: "urgent", title: "Under the sink leak", message: "Water detected: Under the sink is wet"}),
    {topic: "t", title: "Under the sink leak", message: "Water detected: Under the sink is wet", priority: 5, tags: ["rotating_light", "raised"]});
  assert.deepEqual([ntfyMessage(config, {severity: "warning", title: "x"}).priority, ntfyMessage(config, {severity: "info", title: "x"}).priority], [4, 3]);
  assert.deepEqual(ntfyMessage(config, {reason: "cleared", severity: "urgent", title: "Door open", message: "Door open: cleared"}),
    {topic: "t", title: "Cleared: Door open", message: "Door open: cleared", priority: 2, tags: ["white_check_mark", "cleared"]});
  assert.deepEqual(ntfyMessage(config, {}), {topic: "t", title: "Alert", message: "Alert", priority: 4, tags: ["warning", "alert"]});
  assert.deepEqual(["timeout", "transport-error", "http_429", "http_503", "http_401", "http_400"].map(retryable), [true, true, true, true, false, false]);
});

test("sent to a server as ntfy's JSON publish: a POST to its root, the token as a Bearer header; a refusal is coded", async (t) => {
  const received: Array<{method?: string; url?: string; auth?: string; type?: string; body: unknown}> = [];
  let status = 200;
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      received.push({method: request.method, url: request.url, auth: request.headers.authorization, type: request.headers["content-type"], body: JSON.parse(body)});
      response.writeHead(status, {"Content-Type": "application/json"}).end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const {port} = server.address() as {port: number};
  const config = normaliseNtfyConfig({url: `http://127.0.0.1:${port}`, topic: "house"}, "tk_test");
  const message = ntfyMessage(config, {reason: "raised", severity: "urgent", title: "Leak ☔", message: "Wet"});
  await sendNtfy(config, message, globalThis.fetch);
  assert.deepEqual(received, [{method: "POST", url: "/", auth: "Bearer tk_test", type: "application/json", body: message}]);
  status = 401;
  await assert.rejects(sendNtfy(config, message, globalThis.fetch), {code: "http_401"});
  // No token: no Authorization header.
  status = 200;
  await sendNtfy(normaliseNtfyConfig({url: `http://127.0.0.1:${port}`, topic: "house"}, ""), message, globalThis.fetch);
  assert.equal(received.at(-1)?.auth, undefined);
});
