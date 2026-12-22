"use strict";

// The readings contract (lib/readings.ts).

import assert from "node:assert/strict";
import test from "node:test";
import {SOURCE_UNITS, UNITS, convertUnit, parseReading, readingAvailability, scalarReading} from "../lib/readings";

const at = "2026-12-20T12:00:00.000Z";

test("a reading is the {source, payload} shape with its unit code and time; availability has a null payload; units are codes with their label and quantity", () => {
  assert.deepEqual(scalarReading("temperature", 50.6, at), {source: "temperature", payload: 50.6, unit: "celsius", observedAt: at});
  assert.deepEqual(readingAvailability("temperature", false, at), {source: "temperature", payload: null, available: false, observedAt: at});
  assert.equal(SOURCE_UNITS.temperature, "celsius");
  assert.deepEqual(UNITS.celsius, {label: "°C", quantity: "temperature"});
  assert.deepEqual(Object.keys(UNITS), ["celsius", "fahrenheit", "percent", "lux", "watt", "ppm", "ppb", "microgram-per-cubic-metre", "score"]);
  for (const unit of Object.values(UNITS)) assert.ok(unit.label && unit.quantity);
  // Its own output parses back to what it said.
  assert.deepEqual(parseReading(scalarReading("temperature", 50.6, at), "temperature"), {kind: "value", value: 50.6, unit: "celsius", observedAt: at});
  assert.deepEqual(parseReading(readingAvailability("temperature", false, at), "temperature"), {kind: "availability", available: false, observedAt: at});
  assert.deepEqual(parseReading(readingAvailability("temperature", true, at), "temperature"), {kind: "availability", available: true, observedAt: at});
});

test("parsing: the older {source, payload} still works, in its source's unit; another unit code, a label, a non-number or another source is refused; no source isn't a reading", () => {
  assert.deepEqual(parseReading({source: "temperature", payload: 21}, "temperature"), {kind: "value", value: 21, unit: "celsius", observedAt: null});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, observedAt: "2026-12-20T12:00:00+01:00"}, "temperature"),
    {kind: "value", value: 21, unit: "celsius", observedAt: "2026-12-20T11:00:00.000Z"}, "a time with an offset, as ISO");
  assert.deepEqual(parseReading({source: "temperature", payload: 21, observedAt: "soon"}, "temperature"), {kind: "value", value: 21, unit: "celsius", observedAt: null});
  // Fahrenheit is a temperature unit: taken, with its unit, for the consumer to convert.
  assert.deepEqual(parseReading({source: "temperature", payload: 69.8, unit: "fahrenheit"}, "temperature"), {kind: "value", value: 69.8, unit: "fahrenheit", observedAt: null});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, unit: "kelvin"}, "temperature"), {kind: "refused", reason: "wrong-unit", detail: "kelvin"});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, unit: "percent"}, "temperature"), {kind: "refused", reason: "wrong-unit", detail: "percent"});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, unit: "°C"}, "temperature"), {kind: "refused", reason: "wrong-unit", detail: "°C"},
    "a label isn't a code");
  assert.deepEqual(parseReading({source: "temperature", payload: "21"}, "temperature"), {kind: "refused", reason: "not-a-number", detail: '"21"'});
  assert.deepEqual(parseReading({source: "temperature", payload: null}, "temperature"), {kind: "refused", reason: "not-a-number", detail: "null"});
  assert.deepEqual(parseReading({source: "contact", payload: "open"}, "temperature"), {kind: "refused", reason: "wrong-source", detail: "contact"});
  assert.equal(parseReading({payload: 21}, "temperature"), null);
  // A value with available: true is a value; with available: false, unavailable whatever its payload.
  assert.deepEqual(parseReading({source: "temperature", payload: 21, available: true}, "temperature"), {kind: "value", value: 21, unit: "celsius", observedAt: null});
  assert.deepEqual(parseReading({source: "temperature", payload: 21, available: false}, "temperature"), {kind: "availability", available: false, observedAt: null});
});

test("converting celsius and fahrenheit: freezing, boiling, below zero, the same unit, rounded to two places; other quantities refused (7.8)", () => {
  const pairs: Array<[number, number]> = [[0, 32], [100, 212], [-40, -40], [-10, 14], [37, 98.6], [50.6, 123.08]];
  for (const [c, f] of pairs) {
    assert.equal(convertUnit(c, "celsius", "fahrenheit"), f, `${c} °C`);
    assert.equal(convertUnit(f, "fahrenheit", "celsius"), c, `${f} °F`);
  }
  assert.equal(convertUnit(-17.78, "celsius", "fahrenheit"), 0);
  assert.equal(Object.is(convertUnit(32, "fahrenheit", "celsius"), 0), true, "0, not -0");
  assert.equal(convertUnit(21.5, "celsius", "celsius"), 21.5);
  assert.throws(() => convertUnit(1, "celsius", "percent"), /can't convert celsius to percent/);
  assert.deepEqual(scalarReading("temperature", 123.08, at, "fahrenheit"), {source: "temperature", payload: 123.08, unit: "fahrenheit", observedAt: at});
  assert.throws(() => scalarReading("temperature", 1, at, "watt"), /can't be in watt/);
});

test("ppm and ppb are one quantity, converted by a thousand; µg/m³ and the score are their own (7.8)", () => {
  assert.equal(convertUnit(612, "ppm", "ppb"), 612000);
  assert.equal(convertUnit(233, "ppb", "ppm"), 0.23);
  assert.throws(() => convertUnit(3, "microgram-per-cubic-metre", "ppm"), /can't convert/);
  assert.deepEqual([UNITS["microgram-per-cubic-metre"].label, UNITS.score.quantity], ["µg/m³", "index"]);
  assert.deepEqual(parseReading({source: "voc", payload: 0.233, unit: "ppm"}, "voc"), {kind: "value", value: 0.233, unit: "ppm", observedAt: null});
  assert.deepEqual(parseReading({source: "co2", payload: 612, unit: "percent"}, "co2"), {kind: "refused", reason: "wrong-unit", detail: "percent"});
});
