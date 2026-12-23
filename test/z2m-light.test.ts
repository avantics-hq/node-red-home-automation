"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {lightCommand, readLightReport, setsLightValues, zigbeeColorTemp} from "../lib/z2m-light";

test("a state report needs an ON or OFF state", () => {
  assert.deepEqual(readLightReport({state: "on", brightness: 120, color_temp: 300}), {on: true, brightness: 120, color_temp: 300});
  assert.deepEqual(readLightReport({state: "OFF"}), {on: false, brightness: null, color_temp: null});
  assert.equal(readLightReport({brightness: 120}), null);
  assert.equal(readLightReport({state: "TOGGLE"}), null);
});

test("a light command fades a style in, and OFF stands alone", () => {
  assert.deepEqual(lightCommand("ON", {brightnessPct: 200 * 100 / 254, colorTempKelvin: 4000}, 60), {state: "ON", brightness: 200, color_temp: 250, transition: 60});
  assert.deepEqual(lightCommand("OFF", {brightnessPct: 50, colorTempKelvin: 4000}, 60), {state: "OFF"});
});

test("value fields mark a command that sets a light's values", () => {
  assert.equal(setsLightValues({state: "ON", brightness: 10}), true);
  assert.equal(setsLightValues({state: "ON", color_temp_kelvin: 2700}), true);
  assert.equal(setsLightValues({state: "ON"}), false);
  assert.equal(setsLightValues({state: "ON", transition: 2}), false);
});

test("mireds round half up exactly, without float noise", () => {
  // From the circadian curve (sleep 1000 K, day 2800 K, level 0.805): exactly
  // 482.5 mireds, but 1e6 / kelvin comes out as 482.4999999999999, which a
  // plain Math.round takes down to 482.
  assert.equal(1_000_000 / 2072.5388601036275, 482.4999999999999);
  assert.equal(zigbeeColorTemp(2072.5388601036275), 483);
  assert.equal(zigbeeColorTemp(2500), 400);
});
