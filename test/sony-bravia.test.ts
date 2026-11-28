"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {braviaAnswer, normaliseBraviaConfig} from "../lib/sony-bravia";

// The TV's answers without a socket, written from Sony's description of its
// REST API: requests and responses still go through Node's real Request and
// Response serialisation.
function fakeTv(answer: (body: {method: string; params: unknown[]}) => Response | Promise<Response>) {
  const requests: Array<{url: string; method: string; psk: string | null; body: {method: string; id: number; params: unknown[]; version: string}}> = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const body = await request.json() as {method: string; id: number; params: unknown[]; version: string};
    requests.push({url: request.url, method: request.method, psk: request.headers.get("x-auth-psk"), body});
    return answer(body);
  }) as typeof globalThis.fetch;
  return {fetch, requests};
}

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {status, headers: {"Content-Type": "application/json"}});
const config = normaliseBraviaConfig({host: "tv.test:8080", timeoutMs: 1000}, "test-key");
const at = () => new Date("2026-11-28T20:00:00.000Z");

test("sony bravia: a query reads the TV's power with its pre-shared key", async () => {
  for (const [status, power] of [["active", "on"], ["standby", "standby"]] as const) {
    const tv = fakeTv(() => json({result: [{status}], id: 50}));
    const answer = await braviaAnswer({device: "tv", operation: "query_power", generation: 4}, config, tv.fetch, at);
    assert.deepEqual(answer, {display: {kind: "observed", device: "tv", power, source: "bravia", generation: 4, observedAt: "2026-11-28T20:00:00.000Z"}});
    assert.deepEqual(tv.requests, [{url: "http://tv.test:8080/sony/system", method: "POST", psk: "test-key",
      body: {method: "getPowerStatus", id: 50, params: [], version: "1.0"}}]);
  }
});

test("sony bravia: a set sends setPowerStatus and answers nothing, for the controller to read again", async () => {
  for (const [power, status] of [["on", true], ["standby", false]] as const) {
    const tv = fakeTv(() => json({result: [], id: 55}));
    assert.equal(await braviaAnswer({device: "tv", operation: "set_power", power, generation: 5}, config, tv.fetch, at), null);
    assert.deepEqual(tv.requests.map(({body}) => body), [{method: "setPowerStatus", id: 55, params: [{status}], version: "1.0"}]);
  }
});

test("sony bravia: a refusal, an HTTP error, an odd status or no answer is transport_failed with a short reason", async () => {
  const cases: Array<[() => Response | Promise<Response>, string]> = [
    [() => json({error: [403, "Forbidden"], id: 50}), "rpc_error"],
    [() => json({}, 401), "http_401"],
    [() => json({result: [{status: "sleeping"}], id: 50}), "invalid_power_status"],
    [() => new Response("not json", {status: 200}), "invalid_json"],
    [() => { throw Object.assign(new Error("timed out"), {name: "TimeoutError"}); }, "timeout"]
  ];
  for (const [answer, reason] of cases) {
    const result = await braviaAnswer({device: "tv", operation: "query_power", generation: 6}, config, fakeTv(answer).fetch, at);
    assert.deepEqual(result, {display: {kind: "transport_failed", device: "tv", operation: "query_power", generation: 6, reason}}, reason);
  }
  // The key never appears in what it sends back.
  const refused = await braviaAnswer({device: "tv", operation: "query_power", generation: 6}, config, fakeTv(() => json({}, 403)).fetch, at);
  assert.ok(!JSON.stringify(refused).includes("test-key"));
});

test("sony bravia: other devices' commands aren't its own, and an unknown TV command fails", async () => {
  const tv = fakeTv(() => json({result: [{status: "active"}]}));
  for (const device of ["screen", "projector", undefined]) {
    assert.equal(await braviaAnswer({device, operation: "query_power", generation: 1}, config, tv.fetch, at), undefined);
  }
  assert.equal(tv.requests.length, 0);
  assert.deepEqual(await braviaAnswer({device: "tv", operation: "power_toggle", generation: 2}, config, tv.fetch, at),
    {display: {kind: "transport_failed", device: "tv", operation: "power_toggle", generation: 2, reason: "unsupported_command"}});
});

test("sony bravia: its host and key are required, with no defaults; the timeout defaults to 5 s", () => {
  assert.throws(() => normaliseBraviaConfig({host: ""}, "key"), /host/);
  assert.throws(() => normaliseBraviaConfig({host: "tv/x"}, "key"), /host/);
  assert.throws(() => normaliseBraviaConfig({host: "tv.test"}, ""), /pre-shared key is required/);
  assert.throws(() => normaliseBraviaConfig({host: "tv.test", timeoutMs: 100}, "key"), /timeout/);
  assert.deepEqual(normaliseBraviaConfig({host: " tv.test "}, "key"), {host: "tv.test", psk: "key", timeoutMs: 5000});
  // Saved before the timeout setting existed: undefined.
  assert.equal(normaliseBraviaConfig({host: "tv.test", timeoutMs: undefined}, "key").timeoutMs, 5000);
});
