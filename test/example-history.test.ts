"use strict";

// The InfluxDB history example: Node-RED's own nodes and this package's
// only, and the line protocol its function writes, run from the example
// file itself.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";

const root = resolve(__dirname, "../..");
const flow = JSON.parse(readFileSync(resolve(root, "examples/Keep a history in InfluxDB.json"), "utf8")) as Array<Record<string, unknown>>;
const ours = Object.keys((JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {"node-red": {nodes: Record<string, string>}})["node-red"].nodes);

// Node-RED's core node types (@node-red/nodes), as the example may use.
const CORE = new Set(["comment", "inject", "debug", "complete", "catch", "status", "link in", "link out", "link call", "junction",
  "function", "switch", "change", "range", "template", "delay", "trigger", "exec", "rbe", "split", "join", "sort", "batch",
  "csv", "html", "json", "xml", "yaml", "file", "file in", "watch", "mqtt in", "mqtt out", "mqtt-broker",
  "http in", "http response", "http request", "http proxy", "tls-config", "websocket in", "websocket out",
  "websocket-listener", "websocket-client", "tcp in", "tcp out", "tcp request", "udp in", "udp out"]);

const byName = (name: string) => flow.find((node) => node.name === name)!;

test("the history example uses only Node-RED's core nodes and this package's, and keeps the token out of the flow", () => {
  const foreign = flow.map(({type}) => String(type)).filter((type) => !CORE.has(type) && !ours.some((node) => node === type));
  assert.deepEqual(foreign, []);
  const write = byName("Write to InfluxDB");
  assert.deepEqual([write.type, write.method, write.authType], ["http request", "POST", "bearer"]);
  assert.match(String(write.url), /\/api\/v2\/write\?org=[^&]+&bucket=[^&]+&precision=ms$/);
  assert.deepEqual(flow.filter((node) => "credentials" in node).map(({id}) => id), [], "the token lives in the node's credentials, never in the flow");
});

// The function node's code, run as Node-RED runs it: with msg and node.
function lineProtocol(msg: Record<string, unknown>): string | null {
  const statuses: unknown[] = [];
  const run = new Function("msg", "node", String(byName("Line protocol").func)) as (msg: unknown, node: unknown) => {payload: string; headers: Record<string, string>} | null;
  const out = run(structuredClone(msg), {status: (status: unknown) => statuses.push(status), warn: () => {}});
  if (out) assert.deepEqual(out.headers, {"Content-Type": "text/plain; charset=utf-8"});
  return out ? out.payload : null;
}

test("a heating reading becomes the exact line protocol: values as fields, running as 0 or 1, every report a point, availability its own", () => {
  const observedAt = "2026-12-20T12:00:00.000Z";
  const ms = Date.parse(observedAt);
  const topic = "your/heating-receiver";
  assert.equal(lineProtocol({topic, heating: {kind: "observed", channel: "heat", temperatureC: 19.5, setpointC: 20, mode: "heat", running: true, observedAt}}),
    `heating,channel=heat,node=your/heating-receiver temperatureC=19.5,setpointC=20,mode="heat",running=1i ${ms}\n` +
    `heating_report,channel=heat,node=your/heating-receiver reported=1i ${ms}`);
  // A value it doesn't have (null) is left out, not written as a value.
  assert.equal(lineProtocol({topic, heating: {kind: "observed", channel: "water", temperatureC: null, setpointC: null, mode: "auto", running: false, observedAt}}),
    `heating,channel=water,node=your/heating-receiver mode="auto",running=0i ${ms}\n` +
    `heating_report,channel=water,node=your/heating-receiver reported=1i ${ms}`);
  // A report that changed nothing: a report point only.
  assert.equal(lineProtocol({topic, heating: {kind: "reported", channel: "heat", observedAt}}),
    `heating_report,channel=heat,node=your/heating-receiver reported=1i ${ms}`);
  assert.equal(lineProtocol({topic, heating: {kind: "availability", channel: "water", online: false, observedAt}}),
    `heating_availability,channel=water,node=your/heating-receiver online=0i ${ms}`);
  // Spaces, commas and equals signs in a tag are escaped; quotes in a string field too.
  assert.equal(lineProtocol({topic: "living room, rear=1", heating: {kind: "observed", channel: "heat", mode: 'say "hi"', observedAt}}),
    `heating,channel=heat,node=living\\ room\\,\\ rear\\=1 mode="say \\"hi\\"" ${ms}\n` +
    `heating_report,channel=heat,node=living\\ room\\,\\ rear\\=1 reported=1i ${ms}`);
  // A backslash in a string field is escaped too, before the quote.
  assert.equal(lineProtocol({heating: {kind: "observed", channel: "heat", mode: 'a\\b"c', observedAt}})?.split("\n")[0],
    `heating,channel=heat mode="a\\\\b\\"c" ${ms}`);
  // A reading with no value it has: still a report.
  assert.equal(lineProtocol({heating: {kind: "observed", channel: "heat", temperatureC: null, observedAt}}), `heating_report,channel=heat reported=1i ${ms}`);
  // Not a reading: nothing written.
  assert.equal(lineProtocol({payload: "on"}), null);
  assert.equal(lineProtocol({heating: {kind: "observed", channel: "heat", observedAt: "yesterday"}}), null);
});
