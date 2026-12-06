"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {applianceReported, applianceStatus, normaliseApplianceConfig, transitionAppliance, type ApplianceEvent, type ApplianceState} from "../lib/appliance-finished";

const dishwasher = normaliseApplianceConfig({name: "Dishwasher"}, "d1");
const at = (minutes: number) => new Date(Date.UTC(2026, 6, 1, 12, 0) + minutes * 60_000);

// Feeds readings at minutes, and ticks every minute between, as the node does.
function run(readings: Array<[number, number]>, until: number, config = dishwasher, extra: Array<[number, ApplianceEvent]> = []) {
  let state: Partial<ApplianceState> | undefined;
  const alerts: Array<[number, string, string]> = [];
  for (let minute = 0; minute <= until; minute += 1) {
    const events: ApplianceEvent[] = [
      ...readings.filter(([m]) => m === minute).map(([, watts]) => ({kind: "power", watts}) as ApplianceEvent),
      ...extra.filter(([m]) => m === minute).map(([, event]) => event),
      {kind: "tick"}
    ];
    for (const event of events) {
      const result = transitionAppliance(state, event, config, at(minute));
      state = result.state;
      alerts.push(...result.alerts.map((alert) => [minute, alert.kind, alert.message] as [number, string, string]));
    }
  }
  return {alerts, state: state as ApplianceState};
}

test("appliance settings: a Name, defaults, idle at most start", () => {
  assert.deepEqual(dishwasher, {id: "appliance-finished:d1", input: "power", name: "Dishwasher", area: "", startWatts: 10, startMinutes: 2, idleWatts: 5, idleMinutes: 5,
    clearAfterMinutes: 60, severity: "info"});
  assert.throws(() => normaliseApplianceConfig({}, "x"), /give it a Name/);
  assert.throws(() => normaliseApplianceConfig({name: "x", startWatts: 5, idleWatts: 10}, "x"), /Idle watts must be at most/);
  assert.throws(() => normaliseApplianceConfig({name: "x", idleMinutes: -1}, "x"), /Idle minutes must be 0 to 720/);
});

test("a run with a mid-cycle dip finishes once, after its idle minutes, saying how long it ran", () => {
  // On at 0 (2000 W), a 3-minute drying dip at 60, finished at 95.
  const {alerts} = run([[0, 2000], [30, 60], [60, 1], [63, 1800], [95, 0.5]], 200);
  assert.deepEqual(alerts, [
    [100, "raised", "Dishwasher has finished, after 95 minutes"],
    [160, "cleared", "Dishwasher: cleared after 60 minutes"]
  ]);
});

test("a blip shorter than the start minutes isn't a run; a reading at the idle watts isn't finished", () => {
  assert.deepEqual(run([[0, 2000], [1, 0]], 30).alerts, [], "a kettle-length blip");
  assert.deepEqual(run([[0, 2000], [10, 5], [20, 4]], 30).alerts.map(([minute, kind]) => [minute, kind]), [[25, "raised"]]);
});

test("acknowledged clears it; the next run clears it; Clear after 0 keeps it", () => {
  const acked = run([[0, 100], [10, 0]], 30, dishwasher, [[20, {kind: "acknowledge"}]]);
  assert.deepEqual(acked.alerts.map(([minute, kind, message]) => [minute, kind, message]), [[15, "raised", "Dishwasher has finished, after 10 minutes"], [20, "cleared", "Dishwasher: acknowledged"]]);
  const again = run([[0, 100], [10, 0], [30, 100]], 40);
  assert.deepEqual(again.alerts.map(([minute, kind, message]) => [minute, kind, message]), [[15, "raised", "Dishwasher has finished, after 10 minutes"], [32, "cleared", "Dishwasher started again"]]);
  const kept = run([[0, 100], [10, 0]], 600, normaliseApplianceConfig({name: "Washer", clearAfterMinutes: 0}, "w"));
  assert.deepEqual(kept.alerts.map(([, kind]) => kind), ["raised"]);
  assert.deepEqual(applianceStatus(kept.state), {fill: "yellow", text: "finished · 0 W"});
});

test("its status follows the run", () => {
  assert.deepEqual(applianceStatus(run([], 0).state), {fill: "grey", text: "waiting for its power"});
  assert.deepEqual(applianceStatus(run([[0, 2000]], 1).state), {fill: "blue", text: "starting · 2000 W"});
  assert.deepEqual(applianceStatus(run([[0, 2000]], 5).state), {fill: "blue", text: "running · 2000 W"});
  assert.deepEqual(applianceStatus(run([[0, 1]], 5).state), {fill: "green", text: "idle · 1 W"});
});

test("its reported state: running then finished raises with the run time; repeats and idle don't; next running clears it", () => {
  const washer = normaliseApplianceConfig({name: "Washer", input: "state"}, "w1");
  assert.equal(washer.input, "state");
  assert.throws(() => normaliseApplianceConfig({name: "x", input: "gas"}, "x"), /Input must be power or state/);
  assert.deepEqual(["running", " Finished ", "idle", "done", 1].map(applianceReported), ["running", "finished", "idle", null, null]);
  const state = (value: "running" | "finished" | "idle") => ({kind: "state", state: value}) as ApplianceEvent;
  const {alerts, state: last} = run([], 400, washer, [[0, state("idle")], [10, state("running")], [11, state("running")], [72, state("finished")], [73, state("finished")],
    [80, state("idle")], [200, state("running")], [250, state("finished")]]);
  assert.deepEqual(alerts, [
    [72, "raised", "Washer has finished, after 62 minutes"],
    [132, "cleared", "Washer: cleared after 60 minutes"],
    [250, "raised", "Washer has finished, after 50 minutes"],
    [310, "cleared", "Washer: cleared after 60 minutes"]
  ]);
  assert.deepEqual(applianceStatus(last, "state"), {fill: "green", text: "idle"});
  // The next run clears one still raised.
  const again = run([], 30, normaliseApplianceConfig({name: "Washer", input: "state", clearAfterMinutes: 0}, "w2"),
    [[0, state("running")], [10, state("finished")], [20, state("running")]]);
  assert.deepEqual(again.alerts.map(([minute, kind]) => [minute, kind]), [[10, "raised"], [20, "cleared"]]);
  assert.deepEqual(applianceStatus(again.state, "state"), {fill: "blue", text: "running"});
  // Finished as the first thing it hears (it started mid-run): still finished, without a time.
  assert.deepEqual(run([], 1, washer, [[0, state("finished")]]).alerts, [[0, "raised", "Washer has finished"]]);
  // Watts are ignored in state mode.
  assert.deepEqual(run([[0, 2000], [10, 0]], 30, washer).alerts, []);
  assert.deepEqual(applianceStatus(run([], 0, washer).state, "state"), {fill: "grey", text: "waiting for its state"});
});
