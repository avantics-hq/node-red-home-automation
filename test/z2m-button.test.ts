"use strict";

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";
import {BUTTON_MODELS, normaliseZ2mButtonConfig, transitionZ2mButton, type Z2mButtonConfig} from "../lib/z2m-button";

const at = (seconds: number) => new Date(Date.parse("2026-11-30T19:00:00Z") + seconds * 1000);
const configFor = (model: string, button = "") => normaliseZ2mButtonConfig({baseTopic: "z2m", friendlyName: "test/remote", model, button});
// What one action does on one node: its gesture, or why it isn't one.
function press(config: Z2mButtonConfig, action: string, retain = false) {
  const result = transitionZ2mButton(undefined, {topic: "z2m/test/remote", payload: JSON.stringify({action, battery: 90}), retain}, config, at(0));
  const sent = result.outputs.filter((output) => output.source === "switch-action");
  return sent.length ? (sent[0]!.payload as {action: string}).action : `- ${result.traces.at(-1)?.reason}`;
}

test("button settings: friendly name and model required; a model with buttons needs one of its own", () => {
  assert.deepEqual(configFor("snzb-01"), {baseTopic: "z2m", friendlyName: "test/remote", model: "snzb-01", button: null});
  assert.equal(configFor("hue-tap-dial", "3").button, "3");
  assert.equal(normaliseZ2mButtonConfig({friendlyName: "remote", model: "snzb-01"}).baseTopic, "zigbee2mqtt");
  assert.throws(() => normaliseZ2mButtonConfig({model: "snzb-01"}), /friendly name is required/);
  assert.throws(() => normaliseZ2mButtonConfig({friendlyName: "remote"}), /model is required/);
  assert.throws(() => normaliseZ2mButtonConfig({friendlyName: "remote", model: "other"}), /unsupported model other/);
  assert.throws(() => normaliseZ2mButtonConfig({friendlyName: "remote", model: "hue-tap-dial"}), /has buttons 1, 2, 3, 4/);
  assert.throws(() => normaliseZ2mButtonConfig({friendlyName: "remote", model: "ikea-e2201", button: "up"}), /has buttons on, off/);
  // A button set on a single-button model is ignored.
  assert.equal(normaliseZ2mButtonConfig({friendlyName: "remote", model: "snzb-01p", button: "1"}).button, null);
});

test("SONOFF SNZB-01 and SNZB-01P: single, double and long", () => {
  for (const model of ["snzb-01", "snzb-01p"]) {
    assert.deepEqual(["single", "double", "long"].map((action) => press(configFor(model), action)), ["single", "double", "long"]);
  }
});

test("IKEA RODRET: its own button's press is single; a hold dims, and isn't a press", () => {
  const on = configFor("ikea-e2201", "on");
  assert.deepEqual(["on", "off", "brightness_move_up", "brightness_move_down", "brightness_stop"].map((action) => press(on, action)),
    ["single", "- other-button", "- not-a-press", "- not-a-press", "- not-a-press"]);
  assert.equal(press(configFor("ikea-e2201", "off"), "off"), "single");
});

test("IKEA BILRESA: on and off are a press, on_double a double; a triple press and a turn aren't presses", () => {
  const remote = configFor("ikea-e2490");
  assert.deepEqual(["on", "off", "on_double", "off_double", "brightness_move_to_level"].map((action) => press(remote, action)),
    ["single", "single", "double", "- not-a-press", "- not-a-press"]);
});

test("Hue tap dial: a button's release is the gesture, its start nothing; the dial isn't a press", () => {
  const two = configFor("hue-tap-dial", "2");
  assert.deepEqual(["button_2_press", "button_2_press_release", "button_2_hold", "button_2_hold_release"].map((action) => press(two, action)),
    ["- press-started", "single", "- press-started", "long"]);
  assert.deepEqual(["button_1_press_release", "dial_rotate_left_step", "dial_rotate_right_fast", "brightness_step_up"].map((action) => press(two, action)),
    ["- other-button", "- not-a-press", "- not-a-press", "- not-a-press"]);
});

test("a button sends nothing for an unknown action, a retained one, or a report with no press; availability is passed on", () => {
  const remote = configFor("snzb-01");
  assert.equal(press(remote, "triple"), "- unknown-action");
  assert.equal(press(remote, "single", true), "- retained");
  assert.equal(press(remote, ""), "- no-action");
  const sent = transitionZ2mButton(undefined, {topic: "z2m/test/remote", payload: {action: "single"}}, remote, at(5));
  assert.deepEqual(sent.outputs, [{source: "switch-action", payload: {action: "single"}, observedAt: at(5).toISOString()}]);
  assert.deepEqual([sent.state.last, sent.state.lastAt], ["single", at(5).toISOString()]);
  const offline = transitionZ2mButton(sent.state, {topic: "z2m/test/remote/availability", payload: '{"state":"offline"}'}, remote, at(6));
  assert.deepEqual([offline.outputs, offline.state.online], [[{source: "switch-availability", payload: "offline"}], false]);
  assert.equal(transitionZ2mButton(undefined, {topic: "z2m/other", payload: {action: "single"}}, remote, at(0)).traces.at(-1)?.reason, "other-topic");
});

test("the editor lists the same models and buttons as the node", () => {
  const html = readFileSync(resolve(__dirname, "../../nodes/z2m-button.html"), "utf8");
  const block = html.slice(html.indexOf("var MODELS = {"), html.indexOf("};", html.indexOf("var MODELS = {")) + 1);
  const editor = Function(`"use strict"; ${block.replace("var MODELS =", "return")}`)() as Record<string, {label: string; buttons: string[] | null}>;
  assert.deepEqual(editor, Object.fromEntries(Object.entries(BUTTON_MODELS).map(([key, model]) => [key, {label: model.label, buttons: model.buttons}])));
});
