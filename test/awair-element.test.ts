"use strict";

// The Awair Element node: its parser, its reducer, and its polling through
// a stubbed fetch (no local servers). Made-up host and values.

import assert from "node:assert/strict";
import test from "node:test";
import {AWAIR_FIELDS, normaliseAwairConfig, parseAwairBody, transitionAwair, type AwairState} from "../lib/awair-element";
import {SOURCE_UNITS, UNITS} from "../lib/readings";
import registerAwairElement from "../nodes/awair-element";
import {close, runtime} from "./helpers/node-runtime";

// A body shaped as the Local API answers (made-up values), every key it sends included.
const body = (timestamp: string, overrides: Record<string, unknown> = {}) => ({
  timestamp, score: 86, dew_point: 9.4, temp: 21.4, humid: 45.2, abs_humid: 8.5, co2: 612, co2_est: 700, co2_est_baseline: 30000,
  voc: 233, voc_baseline: 37000, voc_h2_raw: 26, voc_ethanol_raw: 37, pm25: 7, pm10_est: 5, ...overrides
});
const t = (minutes: number) => new Date(Date.UTC(2026, 11, 22, 12, minutes)).toISOString();

test("settings: a host, and polling every 60 s by default, 10 s at least", () => {
  assert.deepEqual(normaliseAwairConfig({host: "192.0.2.20"}), {host: "192.0.2.20", pollMs: 60_000});
  assert.deepEqual(normaliseAwairConfig({host: "awair.invalid:8080", pollSeconds: "10"}), {host: "awair.invalid:8080", pollMs: 10_000});
  for (const bad of [{}, {host: "http://x"}, {host: "a b"}, {host: "x", pollSeconds: 9}, {host: "x", pollSeconds: "soon"}]) {
    assert.throws(() => normaliseAwairConfig(bad), Error, JSON.stringify(bad));
  }
});

test("a body becomes one reading per measurement, each in its unit, at the device's own time; other keys ignored; missing ones absent", () => {
  const parsed = parseAwairBody(body("2026-12-22T12:04:10.123Z"));
  assert.ok(parsed.ok);
  assert.equal(parsed.observedAt, "2026-12-22T12:04:10.123Z");
  assert.deepEqual(parsed.values, [["temperature", 21.4], ["humidity", 45.2], ["co2", 612], ["voc", 233], ["pm25", 7], ["air-quality-score", 86]],
    "no pm10_est, co2_est or other derived, raw or baseline keys");
  // Each source's unit, and those units' labels.
  assert.deepEqual(AWAIR_FIELDS.map(([, source]) => [source, SOURCE_UNITS[source], UNITS[SOURCE_UNITS[source]].label]), [
    ["temperature", "celsius", "°C"], ["humidity", "percent", "%"], ["co2", "ppm", "ppm"], ["voc", "ppb", "ppb"],
    ["pm25", "microgram-per-cubic-metre", "µg/m³"], ["air-quality-score", "score", "/100"]]);
  // A device without pm25 (or any measurement): that one isn't sent, not unavailable.
  const without = parseAwairBody(body(t(0), {pm25: undefined, voc: "n/a"}));
  assert.ok(without.ok && !without.values.some(([source]) => source === "pm25" || source === "voc"));
  // Not its readings: no time, no measurement, not an object.
  assert.deepEqual(parseAwairBody({temp: 21}), {ok: false, reason: "no timestamp"});
  assert.deepEqual(parseAwairBody({timestamp: "soon", temp: 21}), {ok: false, reason: "no timestamp"});
  assert.deepEqual(parseAwairBody({timestamp: t(0), firmware: "1.2"}), {ok: false, reason: "no measurement"});
  assert.deepEqual(parseAwairBody([1]), {ok: false, reason: "not an object"});
});

test("readings: each in the readings contract; the same sample isn't sent twice; unavailable once per outage for each, then available and readings again", () => {
  let state: Partial<AwairState> | undefined;
  const step = (event: Parameters<typeof transitionAwair>[1], minutes: number) => {
    const result = transitionAwair(state, event, new Date(t(minutes)));
    state = result.state;
    return result;
  };
  let result = step({kind: "body", body: body(t(0), {score: undefined})}, 0);
  assert.deepEqual(result.readings, [
    {source: "temperature", payload: 21.4, unit: "celsius", observedAt: t(0)},
    {source: "humidity", payload: 45.2, unit: "percent", observedAt: t(0)},
    {source: "co2", payload: 612, unit: "ppm", observedAt: t(0)},
    {source: "voc", payload: 233, unit: "ppb", observedAt: t(0)},
    {source: "pm25", payload: 7, unit: "microgram-per-cubic-metre", observedAt: t(0)}
  ]);
  assert.deepEqual(step({kind: "body", body: body(t(0))}, 1).readings, [], "the same sample");
  // A timeout: each source it was sending, unavailable, once.
  result = step({kind: "failure", reason: "timeout"}, 2);
  const fields = (readings: unknown) => readings as Array<Record<string, unknown>>;
  assert.deepEqual(fields(result.readings).map(({source, payload, available}) => [source, payload, available]),
    ["temperature", "humidity", "co2", "voc", "pm25"].map((source) => [source, null, false]));
  assert.deepEqual(step({kind: "failure", reason: "http_500"}, 3).readings, [], "once an outage");
  // Back: available, then its readings.
  result = step({kind: "body", body: body(t(4), {score: undefined})}, 4);
  assert.deepEqual(fields(result.readings).slice(0, 5).map(({source, available}) => [source, available]), ["temperature", "humidity", "co2", "voc", "pm25"].map((source) => [source, true]));
  assert.deepEqual(result.readings.slice(5).map(({source, payload}) => [source, payload]), [["temperature", 21.4], ["humidity", 45.2], ["co2", 612], ["voc", 233], ["pm25", 7]]);
  // A bad body: refused, and unavailable as for a failure.
  result = step({kind: "body", body: {hello: "world"}}, 5);
  assert.equal(result.refused, "no timestamp");
  assert.equal(result.readings.length, 5);
});

test("the node polls with GET only, at its cadence, and stops on close: unavailable on a timeout and an HTTP 500, then recovery; a bad body said visibly", async (t2) => {
  t2.mock.timers.enable({apis: ["setTimeout", "Date"], now: Date.parse("2026-12-22T12:00:00.000Z")});
  const calls: Array<{url: string; method: string}> = [];
  // What the stubbed Awair answers next.
  let answer: () => Promise<Response> = async () => new Response(JSON.stringify(body(new Date().toISOString())), {status: 200});
  t2.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({url, method: init.method ?? "GET"});
    return answer();
  });
  const node = new (runtime(registerAwairElement).Constructor)({id: "awair-1", host: "192.0.2.20", pollSeconds: "30"});
  t2.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const flush = async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
  const sent = () => (node.sent as Array<Array<Array<Record<string, unknown>>>>).flatMap((envelope) => envelope[0] ?? []);
  const status = () => (node.statuses.at(-1) as {text: string}).text;
  t2.mock.timers.tick(0);
  await flush();
  assert.deepEqual(calls, [{url: "http://192.0.2.20/air-data/latest", method: "GET"}]);
  assert.equal(sent().length, 6);
  assert.deepEqual(sent()[0], {topic: "192.0.2.20", source: "temperature", payload: 21.4, unit: "celsius", observedAt: "2026-12-22T12:00:00.000Z"});
  assert.match(status(), /^21\.4°C · 45\.2% · CO₂ 612 ppm at \d\d:\d\d$/);
  // Its cadence: nothing before 30 s, a poll at 30 s.
  t2.mock.timers.tick(29_999);
  await flush();
  assert.equal(calls.length, 1);
  // A timeout: unavailable for each, said, warned once.
  answer = async () => { const error = new Error("timed out"); error.name = "TimeoutError"; throw error; };
  t2.mock.timers.tick(1);
  await flush();
  assert.equal(calls.length, 2);
  assert.deepEqual(sent().slice(6).map(({available}) => available), Array(6).fill(false));
  assert.equal(status(), "unavailable: timeout");
  // An HTTP 500: still unavailable, not said again.
  answer = async () => new Response("oops", {status: 500});
  t2.mock.timers.tick(30_000);
  await flush();
  assert.equal(sent().length, 12);
  assert.equal(status(), "unavailable: http_500");
  assert.equal(node.warnings.filter((warning) => /can't be read/.test(String(warning))).length, 1);
  // Back: available, then its readings.
  answer = async () => new Response(JSON.stringify(body(new Date().toISOString(), {temp: 21.6})), {status: 200});
  t2.mock.timers.tick(30_000);
  await flush();
  assert.deepEqual(sent().slice(12, 18).map(({available}) => available), Array(6).fill(true));
  assert.equal(sent().at(-6)!.payload, 21.6);
  // A body that isn't its readings: said on its status, warned once.
  answer = async () => new Response(JSON.stringify({firmware: "1.2"}), {status: 200});
  t2.mock.timers.tick(30_000);
  await flush();
  assert.match(status(), /not the Awair's readings/);
  assert.equal(node.warnings.filter((warning) => /isn't the Awair's readings/.test(String(warning))).length, 1);
  // Closed: no more polls.
  const before = calls.length;
  await close(node);
  t2.mock.timers.tick(120_000);
  await flush();
  assert.equal(calls.length, before);
  assert.ok(calls.every(({method}) => method === "GET"));
});
