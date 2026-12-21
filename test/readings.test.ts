"use strict";

// The readings contract (lib/readings.ts).

import assert from "node:assert/strict";
import test from "node:test";
import {SOURCE_UNITS, UNITS, parseReading, readingAvailability, scalarReading} from "../lib/readings";

const at = "2026-12-20T12:00:00.000Z";

test("a reading is the {source, payload} shape with its unit code and time; availability has a null payload; units are codes with their label and quantity", () => {
  assert.deepEqual(scalarReading("temperature", 50.6, at), {source: "temperature", payload: 50.6, unit: "celsius", observedAt: at});
  assert.deepEqual(readingAvailability("temperature", false, at), {source: "temperature", payload: null, available: false, observedAt: at});
  assert.equal(SOURCE_UNITS.temperature, "celsius");
  assert.deepEqual(UNITS.celsius, {label: "°C", quantity: "temperature"});
  assert.deepEqual(Object.keys(UNITS), ["celsius", "percent", "lux", "watt"]);
  for (const unit of Object.values(UNITS)) assert.ok(unit.label && unit.quantity);
  // Its own output parses back to what it said.
  assert.deepEqual(parseReading(scalarReading("temperature", 50.6, at), "temperature"), {kind: "value", value: 50.6, observedAt: at});
  assert.deepEqual(parseReading(readingAvailability("temperature", false, at), "temperature"), {kind: "availability", available: false, observedAt: at});
  assert.deepEqual(parseReading(readingAvailability("temperature", true, at), "temperature"), {kind: "availability", available: true, observedAt: at});
});

test("parsing: the older {source, payload} still works, in its source's unit; another unit code, a label, a non-number or another source is refused; no source isn't a reading", () => {
  assert.deepEqual(parseReading({source: "temperature", payload: 21}, "temperature"), {kind: "value", value: 21, observedAt: null});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, observedAt: "2026-12-20T12:00:00+01:00"}, "temperature"),
    {kind: "value", value: 21, observedAt: "2026-12-20T11:00:00.000Z"}, "a time with an offset, as ISO");
  assert.deepEqual(parseReading({source: "temperature", payload: 21, observedAt: "soon"}, "temperature"), {kind: "value", value: 21, observedAt: null});
  assert.deepEqual(parseReading({source: "temperature", payload: 69.8, unit: "fahrenheit"}, "temperature"), {kind: "refused", reason: "wrong-unit", detail: "fahrenheit"});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, unit: "percent"}, "temperature"), {kind: "refused", reason: "wrong-unit", detail: "percent"});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, unit: "°C"}, "temperature"), {kind: "refused", reason: "wrong-unit", detail: "°C"},
    "a label isn't a code");
  assert.deepEqual(parseReading({source: "temperature", payload: "21"}, "temperature"), {kind: "refused", reason: "not-a-number", detail: '"21"'});
  assert.deepEqual(parseReading({source: "temperature", payload: null}, "temperature"), {kind: "refused", reason: "not-a-number", detail: "null"});
  assert.deepEqual(parseReading({source: "contact", payload: "open"}, "temperature"), {kind: "refused", reason: "wrong-source", detail: "contact"});
  assert.equal(parseReading({payload: 21}, "temperature"), null);
  // A value with available: true is a value; with available: false, unavailable whatever its payload.
  assert.deepEqual(parseReading({source: "temperature", payload: 21, available: true}, "temperature"), {kind: "value", value: 21, observedAt: null});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, available: false}, "temperature"), {kind: "availability", available: false, observedAt: null});
});
