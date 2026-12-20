"use strict";

// The readings contract (lib/readings.ts).

import assert from "node:assert/strict";
import test from "node:test";
import {READING_UNITS, parseReading, readingAvailability, scalarReading} from "../lib/readings";

const at = "2026-12-20T12:00:00.000Z";

test("a reading is the {source, payload} shape with its unit, time and whether it's the first since start; availability has a null payload", () => {
  assert.deepEqual(scalarReading("temperature", 50.6, at, true), {source: "temperature", payload: 50.6, unit: "°C", observedAt: at, first: true});
  assert.deepEqual(readingAvailability("temperature", false, at), {source: "temperature", payload: null, available: false, observedAt: at});
  assert.equal(READING_UNITS.temperature, "°C");
  // Its own output parses back to what it said.
  assert.deepEqual(parseReading(scalarReading("temperature", 50.6, at, true), "temperature"), {kind: "value", value: 50.6, observedAt: at, first: true});
  assert.deepEqual(parseReading(readingAvailability("temperature", false, at), "temperature"), {kind: "availability", available: false, observedAt: at});
  assert.deepEqual(parseReading(readingAvailability("temperature", true, at), "temperature"), {kind: "availability", available: true, observedAt: at});
});

test("parsing: the older {source, payload} still works; another unit, a non-number or another source is refused; no source isn't a reading", () => {
  assert.deepEqual(parseReading({source: "temperature", payload: 21}, "temperature"), {kind: "value", value: 21, observedAt: null, first: false});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, observedAt: "2026-12-20T12:00:00+01:00"}, "temperature"),
    {kind: "value", value: 21, observedAt: "2026-12-20T11:00:00.000Z", first: false}, "a time with an offset, as ISO");
  assert.deepEqual(parseReading({source: "temperature", payload: 21, observedAt: "soon"}, "temperature"), {kind: "value", value: 21, observedAt: null, first: false});
  assert.deepEqual(parseReading({source: "temperature", payload: 69.8, unit: "°F"}, "temperature"), {kind: "refused", reason: "wrong-unit", detail: "°F"});
  assert.deepEqual(parseReading({source: "temperature", payload: "21"}, "temperature"), {kind: "refused", reason: "not-a-number", detail: '"21"'});
  assert.deepEqual(parseReading({source: "temperature", payload: null}, "temperature"), {kind: "refused", reason: "not-a-number", detail: "null"});
  assert.deepEqual(parseReading({source: "contact", payload: "open"}, "temperature"), {kind: "refused", reason: "wrong-source", detail: "contact"});
  assert.equal(parseReading({payload: 21}, "temperature"), null);
  // A value with available: true is a value; with available: false, unavailable whatever its payload.
  assert.deepEqual(parseReading({source: "temperature", payload: 21, available: true}, "temperature"), {kind: "value", value: 21, observedAt: null, first: false});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, available: false}, "temperature"), {kind: "availability", available: false, observedAt: null});
});
