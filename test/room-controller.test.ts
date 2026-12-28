"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {transitionMotion} from "../lib/motion-policy";
import {transitionSwitchPolicy} from "../lib/switch-policy";
import {scheduledLighting} from "../lib/circadian";
import {DEFAULT_BED_TIME, DEFAULT_WAKE_TIME, resolveSchedule, scheduleLevel} from "../lib/circadian-schedule";
import type {LightLevels} from "../lib/light-styling";
import {lightCommand} from "../lib/z2m-light";
import {
  transitionRoom,
  type RoomMessage,
  type RoomState
} from "../lib/room-controller";
import {type RoomPublishingConfig} from "../lib/room-publishing";
import type {LightCommandMessage} from "../lib/light-contract";
import {publishRoom, type CommandOutput as RoomOutput, type TopicRoomConfig} from "./helpers/room-with-lights";

const levels: LightLevels = {
  maxBrightnessPct: 100,
  maxColorTempKelvin: 5500,
  sleepBrightnessPct: 1,
  sleepColorTempKelvin: 1000
};
const config: TopicRoomConfig = {
  area: "kitchen",
  displayName: "Kitchen",
  targets: [
    {id: "cooking", stateTopic: "home/kitchen/light/group/cooking", commandTopic: "home/kitchen/light/group/cooking/set"},
    {id: "dining", stateTopic: "home/kitchen/light/group/dining", commandTopic: "home/kitchen/light/group/dining/set"}
  ],
  initialTransitionSeconds: 1
};
// The circadian lighting policy's curve on the default day, as these tests
// send it to the room in style messages.
const lighting = scheduledLighting(resolveSchedule(), levels);
const RESTYLE_SECONDS = 45;
// A style for this moment, lasting a day so a test's later steps still have it.
function style(at: Date, {sleeping = false, takeBack = false, values}: {sleeping?: boolean; takeBack?: boolean; values?: unknown} = {}) {
  return {lighting: {kind: "style", source: "circadian", values: values === undefined ? lighting.styleAt(at, sleeping) : values,
    transitionSeconds: RESTYLE_SECONDS, until: new Date(at.getTime() + 86_400_000).toISOString(), ...(takeBack ? {takeBack: true} : {})}} as RoomMessage;
}
// A room that has just started with nothing saved and been sent the style.
function fresh(at: Date = now, room: TopicRoomConfig = config): RoomState {
  return publishRoom(undefined, style(at), room, at).state;
}
// The command a styled light gets: over the room's turn-on transition, or the style's own for a restyle.
function styledCommand(at: Date, {sleeping = false, restyle = false} = {}) {
  return lightCommand("ON", lighting.styleAt(at, sleeping), restyle ? RESTYLE_SECONDS : config.initialTransitionSeconds);
}
// The room on a given wake and bed schedule.
const onSchedule = (wakeTime: string, bedTime: string) => scheduledLighting({wakeTime, bedTime}, levels);
// Local noon, so the default schedule is in its daytime in any timezone.
const now = new Date(2026, 5, 21, 12, 0);

function output(result: ReturnType<typeof publishRoom>, index: number): RoomOutput {
  const entry = result.outputs[index];
  assert.ok(entry);
  return entry;
}

function payload(result: ReturnType<typeof publishRoom>, index: number): Record<string, unknown> {
  const value = output(result, index).payload;
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

test("intent emits adaptive commands and records command ownership", () => {
  const result = publishRoom(fresh(), {
    lighting: {kind: "intent", targets: ["cooking", "dining"], state: "ON", source: "motion"}
  }, config, now);

  assert.equal(result.outputs.length, 2);
  assert.equal(output(result, 0).topic, "home/kitchen/light/group/cooking/set");
  assert.equal(payload(result, 0).state, "ON");
  assert.equal(payload(result, 0).transition, 1);
  assert.equal(output(result, 0).lighting_command?.source, "motion");
  assert.equal(result.traces[0]?.event, "intent");
  assert.equal(result.traces[0]?.outcome, "commanded");
});

test("own command echo is ignored while external values create a manual override", () => {
  const commanded = publishRoom(fresh(), {
    lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}
  }, config, now);
  const ownPayload = output(commanded, 0).payload;
  const ownEcho = publishRoom(commanded.state, {
    topic: "home/kitchen/light/group/cooking/set",
    payload: ownPayload,
    lighting: {kind: "command-observed", target: "cooking"}
  }, config, new Date(now.getTime() + 100));
  assert.equal(ownEcho.state.control.cooking, undefined);

  const external = publishRoom(ownEcho.state, {
    topic: "home/kitchen/light/group/cooking/set",
    payload: {state: "ON", brightness: 100},
    lighting: {kind: "command-observed", target: "cooking"}
  }, config, new Date(now.getTime() + 200));
  assert.equal(external.state.control.cooking?.state, "manual");

  const refresh = publishRoom(external.state, style(new Date(now.getTime() + 300)), config, new Date(now.getTime() + 300));
  assert.equal(refresh.outputs.length, 0);
});

test("OFF clears manual state and TOGGLE resolves from desired state", () => {
  const initial = publishRoom(fresh(), {
    lighting: {
      kind: "intent",
      targets: ["cooking"],
      state: "ON",
      source: "wall",
      manual: true,
      values: {brightnessPct: 100}
    }
  }, config, now);
  assert.equal(initial.state.control.cooking?.state, "manual");

  const toggle = publishRoom(initial.state, {
    lighting: {kind: "intent", targets: ["cooking"], state: "TOGGLE", source: "wall"}
  }, config, new Date(now.getTime() + 100));
  assert.equal(payload(toggle, 0).state, "OFF");
  assert.equal(toggle.state.control.cooking, undefined);
});

test("activity styling preserves manual and occupancy power ownership", () => {
  let result = publishRoom(fresh(), {
    lighting: {
      kind: "intent",
      targets: ["cooking"],
      state: "ON",
      source: "wall",
      manual: true,
      values: {brightnessPct: 100}
    }
  }, config, now);
  result.state.desired.dining = false;

  result = publishRoom(result.state, {
    lighting: {
      kind: "intent",
      targets: ["cooking", "dining"],
      state: "ON",
      source: "activity",
      values: {brightnessPct: 25},
      updateOnOnly: true,
      preserveManual: true
    }
  }, config, new Date(now.getTime() + 100));
  assert.equal(result.outputs.length, 0);
  assert.equal(result.state.control.cooking?.state, "manual");
  assert.equal(result.state.desired.dining, false);

  delete result.state.control.cooking;
  result = publishRoom(result.state, {
    lighting: {
      kind: "intent",
      targets: ["cooking"],
      state: "ON",
      source: "activity",
      values: {brightnessPct: 25},
      updateOnOnly: true,
      preserveManual: true
    }
  }, config, new Date(now.getTime() + 200));
  assert.equal(payload(result, 0).brightness, 64);
  assert.equal(result.state.control.cooking, undefined);
});

test("off-only intents preserve active lights while applying a bedtime level to inactive targets", () => {
  const state = publishRoom(fresh(), {
    lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "wall"}
  }, config, now).state;

  const result = publishRoom(state, {
    lighting: {
      kind: "intent",
      targets: ["cooking", "dining"],
      state: "ON",
      source: "bedtime",
      values: {brightnessPct: 15.7},
      updateOffOnly: true,
      manual: true
    }
  }, config, new Date(now.getTime() + 100));

  assert.equal(result.outputs.length, 2);
  assert.equal(output(result, 0).lighting_command?.target, "dining");
  assert.equal(payload(result, 0).brightness, 40);
  assert.equal(output(result, 1).topic, "home/kitchen/lighting/dining/control");
  assert.equal(result.state.control.cooking, undefined);
  assert.equal(result.state.control.dining?.state, "manual");
});

test("startup publishes stable discovery and state messages", () => {
  const result = publishRoom(undefined, {lighting: {kind: "startup"}}, config, now);
  assert.deepEqual(result.outputs.slice(0, 2).map(({topic}) => topic), [
    "homeassistant/sensor/kitchen_cooking_control/config",
    "homeassistant/sensor/kitchen_dining_control/config"
  ]);
  assert.ok(result.outputs.slice(0, 2).every(({retain}) => retain));
  assert.deepEqual(result.outputs.slice(2), [
    // Its light entities cleared, as Home Assistant lights are off.
    {topic: "homeassistant/light/kitchen_cooking_light/config", payload: "", retain: true},
    {topic: "homeassistant/light/kitchen_dining_light/config", payload: "", retain: true},
    {topic: "homeassistant/light/kitchen_lights/config", payload: "", retain: true},
    {topic: "home/kitchen/lighting/availability", payload: "online", retain: true},
    {topic: "home/kitchen/lighting/cooking/control", payload: {state: "in-control", owner: null}, retain: true},
    {topic: "home/kitchen/lighting/dining/control", payload: {state: "in-control", owner: null}, retain: true}
  ]);
});

const later = (ms: number): Date => new Date(now.getTime() + ms);

function observeState(state: Parameters<typeof publishRoom>[0], on: boolean, ms: number) {
  return publishRoom(state, {
    topic: "home/kitchen/light/group/cooking",
    payload: {state: on ? "ON" : "OFF", brightness: on ? 254 : null},
    lighting: {kind: "observed"}
  }, config, later(ms));
}

test("a light switched off at the bulb is not switched back on by the periodic refresh", () => {
  let result = publishRoom(fresh(), {
    lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}
  }, config, now);
  result = observeState(result.state, true, 200);
  result = observeState(result.state, false, 60000);
  assert.equal(result.state.desired.cooking, false);
  result = publishRoom(result.state, style(later(90000)), config, later(90000));
  assert.equal(result.outputs.length, 0);
});

test("a light switched on at the bulb is switched off by the next toggle", () => {
  let result = observeState(undefined, false, 0);
  result = publishRoom(result.state, {
    lighting: {kind: "intent", targets: ["cooking"], state: "OFF", source: "wall"}
  }, config, later(100));
  result = observeState(result.state, false, 300);
  result = observeState(result.state, true, 60000);
  assert.equal(result.state.desired.cooking, true);
  result = publishRoom(result.state, {
    lighting: {kind: "intent", targets: ["cooking"], state: "TOGGLE", source: "wall"}
  }, config, later(61000));
  assert.equal(payload(result, 0).state, "OFF");
});

test("a stale state report does not undo the controller's own command in flight", () => {
  let result = observeState(undefined, false, 0);
  result = publishRoom(result.state, {
    lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}
  }, config, later(1000));
  const ownPayload = output(result, 0).payload;
  // The command topic echo arrives before the bulb's stale report.
  result = publishRoom(result.state, {
    topic: "home/kitchen/light/group/cooking/set",
    payload: ownPayload,
    lighting: {kind: "command-observed", target: "cooking"}
  }, config, later(1050));
  result = observeState(result.state, false, 1100);
  assert.equal(result.state.desired.cooking, true);
  assert.equal(result.traces.at(-1)?.reason, "stale-report");

  result = observeState(result.state, true, 1400);
  assert.equal(result.state.desired.cooking, true);
  // Once confirmed, a later OFF is a real external change.
  result = observeState(result.state, false, 2000);
  assert.equal(result.state.desired.cooking, false);
});

test("an own command echo seen twice in the echo window is ours; after it, someone else's", () => {
  let result = publishRoom(fresh(), {
    lighting: {kind: "intent", targets: ["cooking"], state: "OFF", source: "wall"}
  }, config, now);
  const echo = {topic: "home/kitchen/light/group/cooking/set", payload: {state: "OFF"}, lighting: {kind: "command-observed", target: "cooking"}};
  result = publishRoom(result.state, echo, config, later(100));
  assert.equal(result.traces.length, 0);
  result = publishRoom(result.state, echo, config, later(200));
  assert.equal(result.traces.length, 0, "a repeat of our own echo");
  result = publishRoom(result.state, echo, config, later(6000));
  assert.equal(result.traces.at(-1)?.event, "external-command");
});

test("restored state with expected entries from before in-flight tracking adopts observations", () => {
  const saved = {
    desired: {cooking: true},
    expected: {cooking: [{fingerprint: "{\"state\":\"ON\"}", expires: later(5000).getTime()}]}
  };
  let result = observeState(saved, false, 1000);
  assert.equal(result.state.desired.cooking, false);
  result = publishRoom(result.state, style(later(90000)), config, later(90000));
  assert.equal(result.outputs.length, 0);
});

test("the reducer does not mutate the saved state it is given", () => {
  let result = observeState(undefined, false, 0);
  result = publishRoom(result.state, {
    lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}
  }, config, later(1000));
  const ownPayload = output(result, 0).payload;
  const beforeEcho = structuredClone(result.state);
  const echoed = publishRoom(result.state, {
    topic: "home/kitchen/light/group/cooking/set",
    payload: ownPayload,
    lighting: {kind: "command-observed", target: "cooking"}
  }, config, later(1050));
  assert.deepEqual(result.state, beforeEcho);

  const beforeReport = structuredClone(echoed.state);
  observeState(echoed.state, true, 1400);
  assert.deepEqual(echoed.state, beforeReport);
});

const later2 = (ms: number): Date => new Date(now.getTime() + ms);

function controlOutputs(result: ReturnType<typeof publishRoom>) {
  return result.outputs.filter((entry) => entry.topic.endsWith("/control")).map((entry) => [entry.topic, entry.payload]);
}

function ownedActivity(state: Parameters<typeof publishRoom>[0], ms: number) {
  return publishRoom(state, {
    lighting: {
      kind: "intent",
      targets: ["cooking"],
      state: "ON",
      source: "activity",
      owner: "theatre",
      values: {brightnessPct: 25, colorTempKelvin: 2500},
      preserveManual: true
    }
  }, config, later2(ms));
}

test("an overridden light keeps its owner's style through the periodic refresh", () => {
  // dev-review repro: activity {brightness 64, color_temp 400} became circadian {254, 439}.
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);
  result = ownedActivity(result.state, 1000);
  assert.equal(payload(result, 0).brightness, 64);
  assert.deepEqual(result.state.control.cooking, {state: "overridden", owner: "theatre"});
  assert.equal(result.status.control.cooking, "overridden");
  assert.equal(result.status.overriddenCount, 1);
  assert.deepEqual(controlOutputs(result), [["home/kitchen/lighting/cooking/control", {state: "overridden", owner: "theatre"}]]);
  assert.equal(result.traces.some((entry) => entry.event === "control" && entry.reason === "owner-intent"), true);

  result = publishRoom(result.state, style(later2(90000)), config, later2(90000));
  assert.equal(result.outputs.length, 0);
  // A later owner-less ON (motion) is ignored for the held light.
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, later2(91000));
  assert.equal(result.outputs.length, 0);
  assert.equal(result.status.control.cooking, "overridden");
});

test("releasing an overridden light restyles it and refresh resumes", () => {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);
  result = ownedActivity(result.state, 1000);
  // Another owner's release does not touch it.
  result = publishRoom(result.state, {lighting: {kind: "release", owner: "scene"}}, config, later2(2000));
  assert.equal(result.outputs.length, 0);
  assert.equal(result.status.control.cooking, "overridden");

  result = publishRoom(result.state, {lighting: {kind: "release", targets: ["cooking"], owner: "theatre"}}, config, later2(3000));
  assert.equal(result.status.control.cooking, "in-control");
  assert.equal(result.outputs[0]?.lighting_command?.source, "release");
  assert.equal(payload(result, 0).brightness, 254);
  assert.equal(payload(result, 0).transition, 45);
  assert.deepEqual(controlOutputs(result), [["home/kitchen/lighting/cooking/control", {state: "in-control", owner: null}]]);

  result = publishRoom(result.state, style(later2(90000)), config, later2(90000));
  assert.equal(result.outputs.length, 1);
  assert.equal(payload(result, 0).brightness, 254);
});

test("an owner holds a light off: motion leaves it off until the owner lets go, and it comes back on in the room's style", () => {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);
  result = ownedActivity(result.state, 1000);
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "OFF", source: "activity", owner: "theatre"}}, config, later2(2000));
  assert.equal(payload(result, 0).state, "OFF");
  assert.deepEqual(result.state.control.cooking, {state: "overridden", owner: "theatre"});

  for (const state of ["ON", "TOGGLE"]) {
    const motion = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state, source: "motion"}}, config, later2(60000));
    assert.deepEqual(motion.outputs.filter((entry) => entry.lighting_command), [], state);
    assert.equal(motion.state.desired.cooking, false);
  }

  // It was on, and the room's: back on, styled as the room would now.
  result = publishRoom(result.state, {lighting: {kind: "release", owner: "theatre", source: "activity"}}, config, later2(120000));
  assert.deepEqual(payload(result, 0), styledCommand(now));
  assert.equal(result.status.control.cooking, "in-control");
  assert.equal(result.state.desired.cooking, true);
  assert.deepEqual(result.state.holds, {});
});

test("a person's change on an overridden light makes it manual; switching circadian on keeps other owners", () => {
  let result = ownedActivity(undefined, 0);
  result = publishRoom(result.state, {
    lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 100}}
  }, config, later2(1000));
  assert.equal(result.status.control.cooking, "manual");
  // An owner intent with preserveManual leaves a person's light alone.
  result = ownedActivity(result.state, 2000);
  assert.equal(result.outputs.length, 0);
  assert.equal(result.status.control.cooking, "manual");

  result = ownedActivity(undefined, 2000);
  result = publishRoom(result.state, {
    lighting: {kind: "intent", targets: ["dining"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 39.4}}
  }, config, later2(3000));
  // Circadian lighting switched on: its style takes back what a person set, never another owner's.
  result = publishRoom(result.state, style(later2(4000), {takeBack: true}), config, later2(4000));
  assert.equal(result.status.control.cooking, "overridden");
  assert.equal(result.status.control.dining, "in-control");
});

// The held-light rule: lamp held by "film".
const heldConfig: TopicRoomConfig = {...config, targets: [
  {id: "lamp", stateTopic: "home/kitchen/light/lamp", commandTopic: "home/kitchen/light/lamp/set"},
  {id: "wall", stateTopic: "home/kitchen/light/wall", commandTopic: "home/kitchen/light/wall/set"}
]};

function heldLamp() {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["lamp", "wall"], state: "ON", source: "motion"}}, heldConfig, now);
  result = publishRoom(result.state, {
    lighting: {kind: "intent", targets: ["lamp"], state: "ON", source: "activity", owner: "film", values: {brightnessPct: 12}}
  }, heldConfig, later2(1000));
  assert.equal(result.status.control.lamp, "overridden");
  return result;
}

function heldIntent(state: Parameters<typeof publishRoom>[0], lighting: Record<string, unknown>, ms = 2000) {
  return publishRoom(state, {lighting: {kind: "intent", targets: ["lamp"], ...lighting}}, heldConfig, later2(ms));
}

function ignoredHeld(result: ReturnType<typeof publishRoom>) {
  return result.traces.filter((entry) => entry.reason === "held-by").map((entry) => [entry.details.target, entry.details.owner]);
}

test("a held light ignores owner-less automation", () => {
  const held = heldLamp();
  for (const lighting of [
    {state: "ON", source: "motion"},
    {state: "OFF", source: "motion"},
    {state: "TOGGLE", source: "schedule"},
    {state: "ON", source: "bedtime", values: {brightnessPct: 15.7}},
    {state: "ON", source: "activity", values: {brightnessPct: 31.5}, updateOnOnly: true},
    {state: "ON", source: "bedtime", values: {brightnessPct: 2}, updateOffOnly: true}
  ]) {
    const result = heldIntent(held.state, lighting);
    assert.equal(result.outputs.length, 0, JSON.stringify(lighting));
    assert.deepEqual(result.state.control.lamp, {state: "overridden", owner: "film"});
    assert.deepEqual(ignoredHeld(result), [["lamp", "film"]]);
  }
});

test("a held light follows its owner, a newer owner, a person and a release", () => {
  const held = heldLamp();
  let result = heldIntent(held.state, {state: "ON", source: "activity", owner: "film", values: {brightnessPct: 8}});
  assert.equal(payload(result, 0).brightness, 20);

  result = heldIntent(held.state, {state: "ON", source: "scene", owner: "reading", values: {brightnessPct: 35.4}});
  assert.equal(payload(result, 0).brightness, 90);
  assert.deepEqual(result.state.control.lamp, {state: "overridden", owner: "reading"});

  result = heldIntent(held.state, {state: "ON", source: "wall", manual: true, values: {brightnessPct: 100}});
  assert.equal(payload(result, 0).brightness, 254);
  assert.equal(result.status.control.lamp, "manual");

  result = publishRoom(held.state, {lighting: {kind: "release", owner: "film"}}, heldConfig, later2(2000));
  assert.equal(result.status.control.lamp, "in-control");
  assert.equal(output(result, 0).lighting_command?.target, "lamp");
  assert.equal(payload(result, 0).brightness, 254);
});

// The lamp held by film, then by reading on top of it.
function stackedLamp() {
  const held = heldLamp();
  const result = heldIntent(held.state, {state: "ON", source: "scene", owner: "reading", values: {brightnessPct: 35.4}});
  assert.deepEqual(result.state.holds.lamp?.owners.map(({owner}) => owner), ["film", "reading"]);
  return result;
}

const release = (state: Parameters<typeof publishRoom>[0], owner: string | null, ms: number) =>
  publishRoom(state, {lighting: {kind: "release", source: "scene", ...(owner ? {owner} : {})}}, heldConfig, later2(ms));
const lampCommands = (result: ReturnType<typeof publishRoom>) =>
  result.outputs.filter((entry) => entry.lighting_command?.target === "lamp").map((entry) => entry.payload);

test("owners stack: releasing the newer gives the light to the one beneath with its values, then back to the room", () => {
  let result = release(stackedLamp().state, "reading", 3000);
  assert.deepEqual(lampCommands(result), [{state: "ON", brightness: 30, transition: 1}]);
  assert.deepEqual(result.state.control.lamp, {state: "overridden", owner: "film"});
  assert.deepEqual(controlOutputs(result), [["home/kitchen/lighting/lamp/control", {state: "overridden", owner: "film"}]]);

  result = release(result.state, "film", 4000);
  assert.deepEqual(lampCommands(result), [styledCommand(now, {restyle: true})]);
  assert.equal(result.status.control.lamp, "in-control");
});

test("owners stack: releasing the one beneath first leaves the light to the newer, then back to the room", () => {
  let result = release(stackedLamp().state, "film", 3000);
  assert.deepEqual(lampCommands(result), []);
  assert.deepEqual(result.state.control.lamp, {state: "overridden", owner: "reading"});
  assert.deepEqual(controlOutputs(result), []);
  assert.deepEqual(result.traces.filter(({reason}) => reason === "beneath-owner").map(({details}) => details), [{target: "lamp", owner: "film"}]);

  result = release(result.state, "reading", 4000);
  assert.deepEqual(lampCommands(result), [styledCommand(now, {restyle: true})]);
  assert.equal(result.status.control.lamp, "in-control");
});

test("an owner beneath asking again updates its own entry and leaves the light to the newer", () => {
  let result = heldIntent(stackedLamp().state, {state: "ON", source: "activity", owner: "film", values: {brightnessPct: 50}}, 3000);
  assert.deepEqual(lampCommands(result), []);
  assert.equal(result.state.control.lamp?.state === "overridden" && result.state.control.lamp.owner, "reading");
  // The newer asking again changes the light.
  result = heldIntent(result.state, {state: "OFF", source: "scene", owner: "reading"}, 3500);
  assert.deepEqual(lampCommands(result), [{state: "OFF"}]);
  result = release(result.state, "reading", 4000);
  assert.deepEqual(lampCommands(result), [{state: "ON", brightness: 127, transition: 1}]);
  assert.deepEqual(result.state.control.lamp, {state: "overridden", owner: "film"});
});

test("a release without an owner lets go of every owner and gives the light back to the room", () => {
  const result = release(stackedLamp().state, null, 3000);
  assert.deepEqual(lampCommands(result), [styledCommand(now, {restyle: true})]);
  assert.equal(result.status.control.lamp, "in-control");
  assert.deepEqual(result.state.holds, {});
});

test("the last release gives a light that was off its off back", () => {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["lamp"], state: "ON", source: "scene", owner: "bath", values: {brightnessPct: 50}}}, heldConfig, now);
  assert.deepEqual(lampCommands(result), [{state: "ON", brightness: 127, transition: 1}]);
  result = release(result.state, "bath", 1000);
  assert.deepEqual(lampCommands(result), [{state: "OFF"}]);
  assert.equal(result.status.control.lamp, "in-control");
  assert.equal(result.state.desired.lamp, false);
});

test("the last release gives a person's light their values back, and it stays theirs", () => {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["lamp"], state: "ON", source: "dashboard", manual: true, values: {brightnessPct: 40}}}, heldConfig, now);
  result = publishRoom(result.state, {topic: "home/kitchen/light/lamp", payload: {state: "ON", brightness: 102, color_temp: 370}, lighting: {kind: "observed"}}, heldConfig, later2(500));
  assert.equal(result.status.control.lamp, "manual");
  result = heldIntent(result.state, {state: "OFF", source: "scene", owner: "bath"}, 1000);
  assert.deepEqual(lampCommands(result), [{state: "OFF"}]);
  result = release(result.state, "bath", 2000);
  assert.deepEqual(lampCommands(result), [{state: "ON", brightness: 102, color_temp: 370, transition: 1}]);
  assert.equal(result.status.control.lamp, "manual");
});

test("a person switching on a light an owner holds off makes it theirs, and the owner's release leaves it alone", () => {
  let result = heldIntent(heldLamp().state, {state: "OFF", source: "scene", owner: "film"});
  result = heldIntent(result.state, {state: "ON", source: "wall", person: true}, 3000);
  assert.deepEqual(lampCommands(result), [{state: "ON"}]);
  assert.equal(result.status.control.lamp, "manual");
  assert.equal(result.traces.find(({event}) => event === "control")?.reason, "person-changed");
  result = release(result.state, "film", 4000);
  assert.deepEqual(lampCommands(result), []);
  assert.equal(result.status.control.lamp, "manual");

  // At the light itself: someone else's ON on its command path.
  result = heldIntent(heldLamp().state, {state: "OFF", source: "scene", owner: "film"});
  result = publishRoom(result.state, {topic: "home/kitchen/light/lamp/set", payload: {state: "ON"}, lighting: {kind: "command-observed", target: "lamp"}}, heldConfig, later2(60000));
  assert.equal(result.status.control.lamp, "manual");
  assert.deepEqual(result.state.holds, {});
});

test("the stack survives a redeploy, and a room held under 6.0.0's state is released as 6.0.0 released it", () => {
  // As a context store keeps it.
  const saved = JSON.parse(JSON.stringify(stackedLamp().state)) as RoomState;
  let result = release(saved, "reading", 3000);
  assert.deepEqual(lampCommands(result), [{state: "ON", brightness: 30, transition: 1}]);

  const {holds: _holds, ...old} = JSON.parse(JSON.stringify(heldLamp().state)) as RoomState;
  result = release(old, "film", 3000);
  assert.deepEqual(lampCommands(result), [styledCommand(now, {restyle: true})]);
  assert.equal(result.status.control.lamp, "in-control");
  // A newer owner on top of it, released, hands it back to the old one as it is.
  result = heldIntent(old, {state: "ON", source: "scene", owner: "reading", values: {brightnessPct: 35.4}}, 3000);
  result = release(result.state, "reading", 4000);
  assert.deepEqual(lampCommands(result), []);
  assert.deepEqual(result.state.control.lamp, {state: "overridden", owner: "film"});
});

test("a wall-switch press reaches a held light like any person", () => {
  // dev-review repro: a single press is an owner-less TOGGLE marked person: true.
  const held = heldLamp();
  const press = transitionSwitchPolicy(undefined, {source: "switch", payload: {state: true}}, {targets: ["lamp", "wall"], switchWindowMs: 500, switchFreshnessMs: 60000}, 0);
  const single = transitionSwitchPolicy(press.state, {source: "switch-timer", generation: press.state.wallInput.generation, switchAt: press.state.wallInput.edgeAt}, {targets: ["lamp", "wall"], switchWindowMs: 500, switchFreshnessMs: 60000}, 600);
  const sent = single.effects.find((effect) => effect.kind === "send");
  assert.ok(sent && sent.kind === "send");
  assert.equal(sent.message.lighting.person, true);
  const result = publishRoom(held.state, sent.message, heldConfig, later2(2000));
  assert.deepEqual(result.outputs.filter((entry) => entry.lighting_command).map((entry) => [entry.lighting_command?.target, (entry.payload as Record<string, unknown>).state]), [["lamp", "OFF"], ["wall", "OFF"]]);
  assert.equal(result.status.control.lamp, "in-control");
  assert.deepEqual(ignoredHeld(result), []);

  // The source alone is not a person.
  const unmarked = heldIntent(held.state, {state: "TOGGLE", source: "wall"});
  assert.deepEqual(ignoredHeld(unmarked), [["lamp", "film"]]);
});

test("switching a held light off at the bulb still frees it", () => {
  const held = heldLamp();
  // Confirm the owner's ON first, so the OFF report is a real external change.
  let result = publishRoom(held.state, {topic: "home/kitchen/light/lamp", payload: {state: "ON", brightness: 30}, lighting: {kind: "observed"}}, heldConfig, later2(1200));
  result = publishRoom(result.state, {topic: "home/kitchen/light/lamp", payload: {state: "OFF"}, lighting: {kind: "observed"}}, heldConfig, later2(60000));
  assert.equal(result.outputs.filter((entry) => entry.lighting_command).length, 0);
  assert.equal(result.status.control.lamp, "in-control");
  assert.equal(result.state.desired.lamp, false);
});

test("a mixed intent changes only the lights that are not held", () => {
  const held = heldLamp();
  const result = publishRoom(held.state, {lighting: {kind: "intent", targets: ["lamp", "wall"], state: "OFF", source: "motion"}}, heldConfig, later2(2000));
  assert.deepEqual(result.outputs.filter((entry) => entry.lighting_command).map((entry) => entry.lighting_command?.target), ["wall"]);
  assert.deepEqual(ignoredHeld(result), [["lamp", "film"]]);
  assert.equal(result.status.control.lamp, "overridden");
  assert.equal(result.state.desired.wall, false);
});

// Local wall-clock times, so the tests hold in any timezone.
const clock = (hours: number, minutes = 0) => new Date(2026, 10, 23, hours, minutes);

test("a wake and bed schedule shapes the circadian day", () => {
  const level = (hours: number, minutes = 0) => scheduleLevel(clock(hours, minutes), "07:00", "23:00");
  assert.equal(level(6, 59), 0);
  assert.equal(level(7), 0);
  assert.equal(level(7, 30), 0.5);
  assert.equal(level(8), 1);
  assert.equal(level(13), 1);
  assert.equal(level(20), 1);
  assert.equal(level(21, 30), 0.5);
  assert.equal(level(23), 0);
  assert.equal(level(3), 0);
  // Never a step: neighbouring minutes stay close all day.
  let previous = level(0);
  for (let minute = 1; minute < 24 * 60; minute += 1) {
    const current = level(Math.floor(minute / 60), minute % 60);
    assert.ok(Math.abs(current - previous) <= 0.03, `${minute} min`);
    previous = current;
  }

  const scheduled = onSchedule("07:00", "23:00");
  const day = lightCommand("ON", scheduled.styleAt(clock(13), false), 1);
  assert.equal(day.brightness, 254);
  assert.equal(day.color_temp, Math.round(1_000_000 / levels.maxColorTempKelvin));
  const night = lightCommand("ON", scheduled.styleAt(clock(3), false), 1);
  assert.equal(night.brightness, Math.round(levels.sleepBrightnessPct * 254 / 100) || 1);
  assert.equal(night.color_temp, Math.round(1_000_000 / levels.sleepColorTempKelvin));
  // Sleep mode still overrides the schedule.
  assert.deepEqual(lightCommand("ON", scheduled.styleAt(clock(13), true), 1), night);
});

test("schedules may cross midnight or run through the night", () => {
  // Bed after midnight.
  assert.equal(scheduleLevel(clock(12), "09:00", "01:00"), 1);
  assert.ok(scheduleLevel(clock(0), "09:00", "01:00") > 0);
  assert.ok(scheduleLevel(clock(0), "09:00", "01:00") < 1);
  assert.equal(scheduleLevel(clock(2), "09:00", "01:00"), 0);
  // Awake through the night, asleep in the morning.
  assert.equal(scheduleLevel(clock(23), "15:00", "07:00"), 1);
  assert.equal(scheduleLevel(clock(10), "15:00", "07:00"), 0);
  // A short day shortens the rise and wind-down in proportion.
  assert.equal(scheduleLevel(clock(7, 30), "07:00", "09:00"), 1);
  assert.ok(scheduleLevel(clock(7, 15), "07:00", "09:00") > 0.4);
  assert.throws(() => scheduleLevel(clock(7), "07:00", "07:00"), /different/);
});

test("the room controller styles lights with the style it is sent", () => {
  // The circadian policy's style on 07:00 to 23:00, sent as the evening winds down.
  let result = publishRoom(fresh(clock(21, 30)), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, clock(21, 30));
  assert.equal(payload(result, 0).brightness, 128);
  result = publishRoom(result.state, style(clock(23, 30)), config, clock(23, 30));
  assert.equal(payload(result, 0).brightness, Math.round(levels.sleepBrightnessPct * 254 / 100) || 1);
});

test("without wake and bed times the default schedule applies", () => {
  for (const [hours, minutes] of [[3, 0], [7, 30], [13, 0], [21, 30], [23, 30]] as const) {
    const at = clock(hours, minutes);
    assert.deepEqual(
      lightCommand("ON", lighting.styleAt(at, false), 1),
      lightCommand("ON", onSchedule(DEFAULT_WAKE_TIME, DEFAULT_BED_TIME).styleAt(at, false), 1),
      `${hours}:${minutes}`
    );
  }
  assert.equal(DEFAULT_WAKE_TIME, "07:00");
  assert.equal(DEFAULT_BED_TIME, "23:00");
  assert.equal(lightCommand("ON", lighting.styleAt(clock(13), false), 1).brightness, 254);
});

test("the room controller has no sun dependency left", () => {
  const {readFileSync} = require("node:fs") as typeof import("node:fs");
  const {resolve} = require("node:path") as typeof import("node:path");
  const source = readFileSync(resolve(__dirname, "../../lib/room-controller.ts"), "utf8");
  // Coordinates appear only in the list of settings a room saved before 6.0 may still have.
  assert.equal(/suncalc|SunCalc|sunPosition/.test(source), false);
  assert.equal(/latitude|longitude/.test(source.replace(/"latitude", "longitude"/, "")), false);
  const manifest = JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8"));
  assert.equal(JSON.stringify(manifest).includes("suncalc"), false);
});

test("colour moves evenly in mireds with no kelvin rounding", () => {
  const scheduled = onSchedule("07:00", "23:00");
  const sleepMired = 1_000_000 / levels.sleepColorTempKelvin;
  const dayMired = 1_000_000 / levels.maxColorTempKelvin;
  // Half-way through the rise, the colour is half-way in mireds.
  assert.equal(lightCommand("ON", scheduled.styleAt(clock(7, 30), false), 1).color_temp, Math.round((sleepMired + dayMired) / 2));
});

test("a refresh skips lights already at their level and re-sends to one that is not", () => {
  const report = (state: Parameters<typeof publishRoom>[0], level: Record<string, unknown>, at: Date) =>
    publishRoom(state, {topic: "home/kitchen/light/group/cooking", payload: {state: "ON", ...level}, lighting: {kind: "observed"}}, config, at);
  let result = publishRoom(fresh(clock(13)), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, clock(13));
  const sent = payload(result, 0);
  result = report(result.state, {brightness: sent.brightness, color_temp: sent.color_temp}, clock(13, 0));

  // Flat daytime: the bulb already reports the level, so nothing is sent.
  const flat = publishRoom(result.state, style(clock(14)), config, clock(14));
  assert.equal(flat.outputs.filter((entry) => entry.lighting_command).length, 0);
  assert.equal(flat.traces.some((entry) => entry.reason === "already-at-level"), true);

  // A bulb that missed a command reports something else and gets it again.
  const missed = report(result.state, {brightness: 120, color_temp: sent.color_temp}, clock(14));
  const resent = publishRoom(missed.state, style(clock(14, 1)), config, clock(14, 1));
  assert.equal(resent.outputs.filter((entry) => entry.lighting_command).length, 1);

  // During the wind-down the level moves, so the refresh sends.
  const ramp = publishRoom(result.state, style(clock(21, 30)), config, clock(21, 30));
  assert.equal(ramp.outputs.filter((entry) => entry.lighting_command).length, 1);
  assert.notEqual(payload(ramp, 0).brightness, sent.brightness);
});

test("motion does not switch off a light a person set after the room went vacant", () => {
  // The old scenario, end to end: the light is on, the room goes vacant, a
  // person double-presses the wall switch, then the vacancy timer fires.
  const motionConfig = {onTargets: ["cooking"], offTargets: ["cooking"], defaultDelaySeconds: 30, defaultIlluminanceCutoff: 150};
  const switchConfig = {targets: ["cooking"], switchWindowMs: 500, switchFreshnessMs: 60000};
  const at = (seconds: number) => new Date(now.getTime() + seconds * 1000);
  const motionAt = (seconds: number) => at(seconds).getTime();
  const intents = (effects: Array<{kind: string; message?: {lighting: Record<string, unknown>}}>) =>
    effects.filter((effect) => effect.kind === "send").map((effect) => effect.message!.lighting);
  const room = (state: RoomState | undefined, lighting: Record<string, unknown>, seconds: number) =>
    publishRoom(state, {lighting}, config, at(seconds));
  const sentOff = (result: ReturnType<typeof publishRoom>) =>
    result.outputs.some((entry) => entry.lighting_command && (entry.payload as {state?: string}).state === "OFF");

  let roomResult = room(undefined, {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}, 0);
  let motion = transitionMotion(undefined, {source: "occupancy", payload: {occupied: false}}, motionConfig, motionAt(10));
  const edge = transitionSwitchPolicy(undefined, {source: "switch", payload: {state: true}}, switchConfig, motionAt(20));
  const double = transitionSwitchPolicy(edge.state, {source: "switch", payload: {state: false}}, switchConfig, motionAt(20.2));
  for (const lighting of intents(double.effects as never)) roomResult = room(roomResult.state as RoomState, lighting, 20.2);
  motion = transitionMotion(motion.state, {source: "off-timer", generation: motion.state.offTimerGeneration}, motionConfig, motionAt(40));
  const off = intents(motion.effects as never)[0]!;
  assert.equal(off.vacantSince, at(10).toISOString());
  const afterVacancy = room(roomResult.state as RoomState, off, 40);
  assert.equal(sentOff(afterVacancy), false, "the person's light stays on");
  assert.equal(afterVacancy.traces.some((entry) => entry.reason === "person-set-after-vacancy"), true);
  assert.equal(afterVacancy.state.desired.cooking, true);

  // A person's change before the room went vacant is not protected: the
  // vacancy that follows switches the light off, as before.
  const earlier = room(roomResult.state as RoomState, {...off, vacantSince: at(30).toISOString()}, 60);
  assert.equal(sentOff(earlier), true);
  // Nor is a light nobody touched.
  const untouched = room(undefined, {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}, 0);
  assert.equal(sentOff(room(untouched.state, off, 40)), true);
});

test("someone else's command counts as a person's change for the vacancy rule", () => {
  const at = (seconds: number) => new Date(now.getTime() + seconds * 1000);
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, at(0));
  result = publishRoom(result.state, {topic: "home/kitchen/light/group/cooking/set", payload: {state: "ON", brightness: 40}, lighting: {kind: "command-observed"}}, config, at(20));
  const off = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "OFF", source: "motion", vacantSince: at(10).toISOString()}}, config, at(40));
  assert.equal(off.outputs.some((entry) => entry.lighting_command), false);
});

test("state reports are traced as confirming our command, stale, or someone else's change", () => {
  const report = (state: RoomState, on: boolean, ms: number) =>
    publishRoom(state, {topic: "home/kitchen/light/group/cooking", payload: {state: on ? "ON" : "OFF"}, lighting: {kind: "observed"}}, config, new Date(now.getTime() + ms));
  const traced = (result: ReturnType<typeof publishRoom>) =>
    result.traces.filter((entry) => entry.event === "state-observed" && entry.outcome !== "changed").map((entry) => [entry.outcome, entry.reason]);
  const sent = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);

  const stale = report(sent.state as RoomState, false, 100);
  assert.deepEqual(traced(stale), [["ignored", "stale-report"]]);
  assert.equal(stale.state.desired.cooking, true, "a stale report doesn't change the intended state");

  const confirmed = report(sent.state as RoomState, true, 100);
  assert.deepEqual(traced(confirmed), [["confirmed", "own-command"]]);
  assert.equal(confirmed.state.desired.cooking, true);

  const external = report(confirmed.state as RoomState, false, 200);
  assert.deepEqual(traced(external), []);
  assert.equal(external.state.desired.cooking, false, "someone else's change becomes the intended state");
});

test("a light held off keeps its owner across a routine OFF report; a report of the other power, or a first report, acts as before", () => {
  const room = {area: "lounge", displayName: "", initialTransitionSeconds: 1, targets: [{id: "main"}]};
  const at = (seconds: number) => new Date(now.getTime() + seconds * 1000);
  const report = (state: RoomState | undefined, on: boolean, seconds: number) =>
    transitionRoom(state, {light: {kind: "observed", target: "main", on, fields: [], showsLast: false, observedAt: at(seconds).toISOString()}}, room, at(seconds));
  const film = {owner: "theatre", overridden: {state: "overridden", owner: "theatre"}};
  // On, then held off by an owner, its OFF confirmed.
  let state = report(undefined, true, 0).state;
  state = transitionRoom(state, {lighting: {kind: "intent", targets: ["main"], state: "OFF", owner: film.owner, source: "activity"}}, room, at(1)).state;
  state = report(state, false, 1).state;
  assert.deepEqual(state.control.main, film.overridden);
  // The same OFF again, long after (a device repeating its state, or a broker's retained copy): still held.
  for (const seconds of [30, 60]) {
    const again = report(state, false, seconds);
    assert.deepEqual([again.state.control.main, again.controlChanged], [film.overridden, []], `report at ${seconds} s`);
    state = again.state;
  }
  // Motion still can't reach it.
  const motion = transitionRoom(state, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "motion"}}, room, at(61));
  assert.deepEqual(motion.commands, []);
  // Switched on at the light (the power changed): a person's, as before.
  const switched = report(state, true, 70);
  assert.deepEqual(switched.state.control.main, {state: "manual"});
  // Then off at the light: the room's again, as before.
  assert.equal(report(switched.state, false, 80).state.control.main, undefined);
  // A light's first report, with nothing observed before, acts as today: held off and reported off, it's the room's.
  const unseen = transitionRoom(undefined, {lighting: {kind: "intent", targets: ["main"], state: "OFF", owner: film.owner, source: "activity"}}, room, at(0)).state;
  assert.equal(report(unseen, false, 30).state.control.main, undefined);
});

test("a confirmed OFF leaves control as the OFF intent set it", () => {
  // A person set values, so the light is manual; our OFF intent returns it to
  // in-control. The confirming report changes nothing more.
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 31.5}}}, config, now);
  assert.equal(result.state.control.cooking?.state, "manual");
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "OFF", source: "wall"}}, config, new Date(now.getTime() + 100));
  assert.equal(result.state.control.cooking, undefined);
  const controlBefore = JSON.stringify(result.state.control);
  const confirmed = publishRoom(result.state, {topic: "home/kitchen/light/group/cooking", payload: {state: "OFF"}, lighting: {kind: "observed"}}, config, new Date(now.getTime() + 200));
  assert.equal(confirmed.traces.some((entry) => entry.outcome === "confirmed" && entry.reason === "own-command"), true);
  assert.equal(JSON.stringify(confirmed.state.control), controlBefore);
  assert.equal(confirmed.outputs.some((entry) => entry.topic.endsWith("/control")), false, "no control change is published");
});

test("publish settings: state and discovery each switch on and off, and unset means on", () => {
  const startupTopics = (settings: Partial<TopicRoomConfig & RoomPublishingConfig>) =>
    publishRoom(undefined, {lighting: {kind: "startup"}}, {...config, ...settings}, now).outputs.map(({topic, payload}) => [topic, payload]);
  const discoveryTopic = "homeassistant/sensor/kitchen_cooking_control/config";
  const controlTopic = "home/kitchen/lighting/cooking/control";

  // Unset (a saved flow from before the settings): both on, as before.
  const legacy = startupTopics({});
  assert.ok(legacy.some(([topic, payload]) => topic === discoveryTopic && typeof payload === "object"));
  assert.ok(legacy.some(([topic]) => topic === controlTopic));

  // State on, discovery off: the state is published, and the sensor is
  // removed from Home Assistant with an empty retained entry.
  const stateOnly = startupTopics({publishState: true, discovery: false});
  assert.ok(stateOnly.some(([topic]) => topic === controlTopic));
  assert.deepEqual(stateOnly.filter(([topic]) => topic === discoveryTopic), [[discoveryTopic, ""]]);

  // Discovery needs the state: with state off, nothing named after the area
  // is published, and every entry is cleared.
  const off = startupTopics({publishState: false, discovery: true});
  assert.deepEqual(off.map(([, payload]) => payload), ["", "", "", "", ""], "every entry cleared: two control sensors, three lights");
  assert.deepEqual(startupTopics({publishState: false, discovery: false}), off);
});

test("an area that isn't an identifier publishes under its ID, and keeps its name for people", () => {
  const living = {...config, area: "Living Room", displayName: "Living Room"};
  const startup = publishRoom(undefined, {lighting: {kind: "startup"}}, living, now);
  assert.deepEqual(startup.outputs.filter(({payload}) => payload !== "").map(({topic}) => topic), [
    "homeassistant/sensor/living_room_cooking_control/config",
    "homeassistant/sensor/living_room_dining_control/config",
    "home/living_room/lighting/availability",
    "home/living_room/lighting/cooking/control",
    "home/living_room/lighting/dining/control"
  ]);
  const entry = startup.outputs.find(({topic}) => topic.endsWith("cooking_control/config"))!.payload as Record<string, unknown>;
  assert.equal(entry.unique_id, "living_room_cooking_control");
  assert.equal(entry.default_entity_id, ["sensor", "living_room_cooking_control"].join("."));
  assert.equal(entry.name, "Living Room cooking control");
  assert.deepEqual((entry.device as {identifiers: string[]}).identifiers, ["nodered_living_room_lighting"]);
});

test("a room that starts with nothing saved leaves its lights alone until it is told about them", () => {
  const later = (ms: number) => new Date(now.getTime() + ms);
  const observe = (target: string, state: Partial<RoomState> | undefined, at: Date) => publishRoom(state, {
    topic: `home/kitchen/light/group/${target}`,
    payload: {state: "ON", brightness: 30, color_temp: 400},
    lighting: {kind: "observed"}
  }, config, at);
  // Nothing saved, as after a redeploy or restart without a context store:
  // both lights are on, perhaps held by an activity or set by a person.
  let result = observe("cooking", undefined, now);
  assert.deepEqual(result.state.untold, ["cooking", "dining"]);
  result = observe("dining", result.state, later(10));
  const commandsFor = (outputs: RoomOutput[]) => outputs.filter((output) => output.lighting_command).map((output) => output.lighting_command!.target);
  result = publishRoom(result.state, style(later(90000)), config, later(90000));
  assert.deepEqual(commandsFor(result.outputs), [], "no restyle of lights it wasn't told about");
  assert.equal(result.traces.at(-1)?.reason, "not-told-since-start");
  // A new style (sleep, new times) restyles only lights it has been told about.
  result = publishRoom(result.state, style(later(91000), {sleeping: true}), config, later(91000));
  assert.deepEqual(commandsFor(result.outputs), []);

  // An intent naming one light tells it about that light only.
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, later(92000));
  assert.deepEqual(result.state.untold, ["dining"]);
  result = publishRoom(result.state, style(later(200000)), config, later(200000));
  assert.ok(!commandsFor(result.outputs).includes("dining"));

  // Switching circadian lighting on takes every light back.
  result = publishRoom(result.state, style(later(201000), {takeBack: true}), config, later(201000));
  assert.deepEqual(result.state.untold, []);
  assert.ok(commandsFor(result.outputs).includes("dining"));
});

test("an external bare ON tells a room that started with nothing saved about that light", () => {
  const later = (ms: number) => new Date(now.getTime() + ms);
  let result = publishRoom(fresh(), {topic: "home/kitchen/light/group/cooking", payload: {state: "ON", brightness: 30, color_temp: 400}, lighting: {kind: "observed"}}, config, now);
  result = publishRoom(result.state, {topic: "home/kitchen/light/group/cooking/set", payload: {state: "ON"}, lighting: {kind: "command-observed", target: "cooking"}}, config, later(1000));
  assert.deepEqual(result.outputs.filter((output) => output.lighting_command).map((output) => output.lighting_command!.source), ["external-bare-on"]);
  assert.deepEqual(result.state.untold, ["dining"]);
  result = publishRoom(result.state, style(later(200000)), config, later(200000));
  assert.deepEqual(result.outputs.filter((output) => output.lighting_command).map((output) => output.lighting_command!.target), ["cooking"],
    "kept in step by the refresh from then on");
});

test("a room with saved state restyles as before", () => {
  const saved = publishRoom({}, {topic: "home/kitchen/light/group/cooking", payload: {state: "ON", brightness: 30, color_temp: 400}, lighting: {kind: "observed"}}, config, now);
  assert.deepEqual(saved.state.untold, []);
  const refresh = publishRoom(saved.state, style(new Date(now.getTime() + 90000)), config, new Date(now.getTime() + 90000));
  assert.deepEqual(refresh.outputs.filter((output) => output.lighting_command).map((output) => output.lighting_command!.target), ["cooking"]);
});

// The real-install loop: a function between the controller and MQTT out
// cuts every command to {"state":"ON"}, and the command observer feeds that
// back. Each command the room sends comes back changed, up to `rounds` times.
function loopThroughRewriter(start: ReturnType<typeof publishRoom>, rounds: number, copies = 1) {
  let result = start;
  let commands = 0;
  let pending = result.outputs.filter((output) => output.lighting_command);
  let at = now.getTime() + 100;
  for (let round = 0; round < rounds && pending.length; round += 1) {
    commands += pending.length;
    const next: RoomOutput[] = [];
    for (const output of pending) {
      for (let copy = 0; copy < copies; copy += 1) {
        at += 10;
        result = publishRoom(result.state, {
          topic: output.topic,
          payload: JSON.stringify({state: "ON"}),
          lighting: {kind: "command-observed", target: output.lighting_command!.target}
        }, config, new Date(at));
        next.push(...result.outputs.filter((entry) => entry.lighting_command));
      }
    }
    pending = next;
  }
  return {result, commands, correctives: commands - start.outputs.filter((output) => output.lighting_command).length};
}

test("a command rewritten on its way to MQTT never makes the room answer itself", () => {
  const styled = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);
  assert.equal(styled.outputs.filter((output) => output.lighting_command).length, 1);
  const looped = loopThroughRewriter(styled, 50);
  assert.equal(looped.correctives, 0, "the rewritten echo is ours, so nothing more is sent");
  assert.equal(looped.result.traces.find(({reason}) => reason === "mutated-own-command")?.outcome, "ignored");

  // Each rewritten command delivered twice (two subscriptions, or a QoS
  // redelivery): the second copy looks like someone else's, but the room
  // restyles each light at most once per echo window.
  const doubled = loopThroughRewriter(styled, 50, 2);
  assert.ok(doubled.correctives <= 1, `${doubled.correctives} restyles`);
});

test("someone else's bare ON is still restyled, once per echo window", () => {
  const external = (at: number) => publishRoom(fresh(), {topic: "home/kitchen/light/group/cooking/set", payload: {state: "ON"},
    lighting: {kind: "command-observed", target: "cooking"}}, config, new Date(now.getTime() + at));
  const first = external(0);
  assert.deepEqual(first.outputs.filter((output) => output.lighting_command).map((output) => output.lighting_command!.source), ["external-bare-on"]);
  // Another bare ON in the window, not ours: the room has just restyled it.
  const again = publishRoom(first.state, {topic: "home/kitchen/light/group/cooking/set", payload: {state: "ON"}, retain: false,
    lighting: {kind: "command-observed", target: "cooking"}}, config, new Date(now.getTime() + 6000));
  assert.deepEqual(again.outputs.filter((output) => output.lighting_command).map((output) => output.lighting_command!.source), ["external-bare-on"],
    "after the window, restyled again");
});

test("echo orderings never turn our own command into a manual light", () => {
  const send = () => publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);
  const seen = (state: RoomState, payload: unknown, ms: number) => publishRoom(state, {
    topic: "home/kitchen/light/group/cooking/set", payload, lighting: {kind: "command-observed", target: "cooking"}
  }, config, later(ms));
  const ours = (result: ReturnType<typeof publishRoom>) => result.outputs.find((output) => output.lighting_command)!.payload;
  const control = (result: ReturnType<typeof publishRoom>) => result.status.control.cooking;

  // A person's bare ON between our styled ON and its echo, then our echo.
  let result = send();
  const styled = ours(result);
  result = seen(result.state, {state: "ON"}, 50);
  result = seen(result.state, styled, 100);
  assert.equal(control(result), "in-control", "a race with a person's bare ON");
  assert.deepEqual(result.outputs.filter((output) => output.lighting_command), []);

  // Our exact echo delivered twice.
  result = send();
  result = seen(result.state, styled, 50);
  result = seen(result.state, styled, 100);
  assert.equal(control(result), "in-control", "our echo twice");

  // The light confirms first, then a bare ON, then our echo.
  result = send();
  result = publishRoom(result.state, {topic: "home/kitchen/light/group/cooking", payload: {state: "ON", brightness: 200},
    lighting: {kind: "observed"}}, config, later(30));
  assert.equal(result.state.expected.cooking?.[0]?.on, undefined, "confirmed");
  result = seen(result.state, {state: "ON"}, 50);
  result = seen(result.state, styled, 100);
  assert.equal(control(result), "in-control", "echo after its state report, with a bare ON between");
});

test("circadian, sleep and schedule messages are the circadian lighting policy's now: the room ignores them, traced", () => {
  const lit = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now).state;
  for (const lighting of [{kind: "circadian", enabled: false}, {kind: "sleep", enabled: true}, {kind: "schedule", wakeTime: "06:00"}]) {
    const result = publishRoom(lit, {lighting} as RoomMessage, config, later(1000));
    assert.deepEqual(result.outputs, [], lighting.kind);
    assert.deepEqual(result.traces.map(({event, outcome, reason}) => [event, outcome, reason]), [[lighting.kind, "ignored", "moved-to-circadian"]]);
  }
  // Nor does it read their set topics.
  assert.deepEqual(publishRoom(lit, {topic: "home/kitchen/circadian/set", payload: "OFF"}, config, later(2000)).outputs, []);
});

test("a style restyles only the lights the room controls, and never changes who controls a light, what is on, or when a person set it", () => {
  // Cooking set by a person, dining held by an activity, both on; a third light off.
  const three = {...config, targets: [...config.targets, {id: "pantry", stateTopic: "home/kitchen/light/group/pantry", commandTopic: "home/kitchen/light/group/pantry/set"}]};
  let result = publishRoom(fresh(now, three), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 40}}}, three, now);
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["dining"], state: "ON", source: "activity", owner: "theatre", values: {brightnessPct: 20}}}, three, later(10));
  const before = structuredClone(result.state);
  const styled = publishRoom(result.state, style(later(60_000), {sleeping: true}), three, later(60_000));
  assert.deepEqual(styled.outputs.filter(({lighting_command}) => lighting_command), [], "nothing the room controls is on");
  assert.deepEqual([styled.state.control, styled.state.desired, styled.state.personAt, styled.state.untold],
    [before.control, before.desired, before.personAt, before.untold]);
  assert.deepEqual(styled.controlChanged, []);
});

test("a bare ON is styled with the style in force; with none, values null, or a style that has run out, it just switches on", () => {
  const on = (state: RoomState | undefined, at: Date) => payload(publishRoom(state, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, at), 0);
  assert.deepEqual(on(fresh(), now), styledCommand(now));
  assert.deepEqual(on(undefined, now), {state: "ON"}, "no style yet");
  assert.deepEqual(on(publishRoom(undefined, style(now, {values: null}), config, now).state, now), {state: "ON"}, "circadian lighting off");
  const shortLived = {lighting: {...style(now).lighting, until: later(180_000).toISOString()}} as RoomMessage;
  const stale = publishRoom(undefined, shortLived, config, now).state;
  assert.deepEqual(on(stale, later(179_000)), styledCommand(now), "still in force: the style as sent");
  assert.deepEqual(on(stale, later(180_000)), {state: "ON"}, "run out: the policy stopped");
});

test("an intent's values alone don't make a light manual; manual: true does", () => {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "scene", values: {brightnessPct: 30}}}, config, now);
  assert.equal(result.state.control.cooking, undefined, "values alone: still the room's");
  // ... so the next style restyles it.
  result = publishRoom(result.state, style(later(60_000)), config, later(60_000));
  assert.equal(result.outputs.filter(({lighting_command}) => lighting_command).length, 1);
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 30}}}, config, later(70_000));
  assert.equal(result.state.control.cooking?.state, "manual");
});

// refresh: true was removed in 6.0: the intent is styled over the room's turn-on transition, as any bare ON.
test("refresh: true no longer changes an intent's transition", () => {
  const refreshed = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["dining"], state: "ON", source: "motion", refresh: true} as RoomMessage["lighting"]}, config, now);
  assert.equal(payload(refreshed, 0).transition, config.initialTransitionSeconds);
});

test("a release restyles over the style's transition; switching circadian on takes back what a person set", () => {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "activity", owner: "theatre", values: {brightnessPct: 20}}}, config, later(500));
  result = publishRoom(result.state, {lighting: {kind: "release", owner: "theatre", source: "activity"}}, config, later(1000));
  assert.deepEqual(payload(result, 0), styledCommand(now, {restyle: true}));
  result = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "wall", manual: true, values: {brightnessPct: 100}}}, config, later(2000));
  const plain = publishRoom(result.state, style(later(3000)), config, later(3000));
  assert.equal(plain.state.control.cooking?.state, "manual", "an ordinary style leaves it alone");
  assert.deepEqual(plain.outputs.filter(({lighting_command}) => lighting_command), []);
  const taken = publishRoom(result.state, style(later(3000), {takeBack: true}), config, later(3000));
  assert.equal(taken.state.control.cooking, undefined);
  assert.deepEqual(taken.controlChanged, ["cooking"]);
  assert.equal(taken.traces.find(({event}) => event === "control")?.reason, "taken-back");
});

test("a light marked onOffOnly is never sent brightness, colour or a transition, and its values are left out with a trace", () => {
  const onOff = {...config, targets: [config.targets[0]!, {...config.targets[1]!, onOffOnly: true}]};
  let result = publishRoom(fresh(now, onOff), {lighting: {kind: "intent", state: "ON", source: "motion"}}, onOff, now);
  assert.deepEqual(result.outputs.filter(({lighting_command}) => lighting_command).map(({lighting_command, payload: sent}) => [lighting_command!.target, sent]),
    [["cooking", styledCommand(now)], ["dining", {state: "ON"}]]);
  result = publishRoom(result.state, style(later(60_000), {sleeping: true}), onOff, later(60_000));
  assert.deepEqual(result.outputs.filter(({lighting_command}) => lighting_command).map(({lighting_command}) => lighting_command!.target), ["cooking"]);
  const valued = publishRoom(result.state, {lighting: {kind: "intent", targets: ["dining"], state: "ON", source: "activity", owner: "theatre", values: {brightnessPct: 10, colorTempKelvin: 2500}}}, onOff, later(61_000));
  assert.deepEqual(payload(valued, 0), {state: "ON"});
  assert.equal(valued.state.control.dining?.state, "overridden", "who controls it works as for any light");
  assert.deepEqual(valued.traces.filter(({reason}) => reason === "on-off-only").map(({details}) => details), [{target: "dining", dropped: ["brightnessPct", "colorTempKelvin"]}]);
  // Someone else's ON with values on its command topic isn't a person's style, and a bare ON isn't restyled.
  const external = publishRoom(result.state, {topic: "home/kitchen/light/group/dining/set", payload: {state: "ON", brightness: 50},
    lighting: {kind: "command-observed", target: "dining"}}, onOff, later(62_000));
  assert.equal(external.state.control.dining, undefined);
  assert.deepEqual(external.outputs.filter(({lighting_command}) => lighting_command), []);
});

test("a style never counts as a person: motion still switches off a vacant room after one", () => {
  let result = publishRoom(fresh(), {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "motion"}}, config, now);
  result = publishRoom(result.state, style(later(120_000)), config, later(120_000));
  const off = publishRoom(result.state, {lighting: {kind: "intent", targets: ["cooking"], state: "OFF", source: "motion", vacantSince: later(60_000).toISOString()}}, config, later(180_000));
  assert.deepEqual(payload(off, 0), {state: "OFF"});
});

test("after a restart, a light's reading it didn't ask for counts as the answer to its startup's observe", () => {
  const room = {area: "kitchen", displayName: "Kitchen", targets: [{id: "main"}], initialTransitionSeconds: 1};
  const reading = (on: boolean, ms: number) => ({light: {kind: "observed", target: "main", on, fields: [], showsLast: false,
    observedAt: later(ms).toISOString()}}) as unknown as RoomMessage;
  // Before the restart: on, by motion, and read back on.
  let before = transitionRoom(undefined, {lighting: {kind: "intent", targets: ["main"], state: "ON", source: "motion"}} as RoomMessage, room, now);
  before = transitionRoom(before.state, reading(true, 200), room, later(200));
  // Switched off at the wall while Node-RED was down. With a Status node, its
  // startup asked for a reading; with a broker, the light's adapter reads it on
  // connecting, unasked.
  const startup = transitionRoom(before.state, {lighting: {kind: "startup"}} as RoomMessage, room, later(60000));
  assert.deepEqual(startup.commands, [{kind: "observe", target: "main"}]);
  const asked = transitionRoom(startup.state, reading(false, 60100), room, later(60100));
  const unasked = transitionRoom(before.state, reading(false, 60100), room, later(60100));
  assert.deepEqual(unasked.state, asked.state);
  assert.deepEqual(unasked.commands, asked.commands);
  assert.equal(unasked.state.desired.main, false);
});

test("an intent's colour and transitionSeconds are named light fields; since 7.0 any other is left out, and traced (L3, D10)", () => {
  const intent = (values: Record<string, unknown>) =>
    transitionRoom(undefined, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "scene", values}} as RoomMessage, config, now);
  const commandOf = (result: ReturnType<typeof intent>) => {
    const first = result.commands[0];
    assert.equal(first?.kind, "command");
    return first as LightCommandMessage;
  };
  let result = intent({colour: {hue: 210, saturation: 80}, brightnessPct: 40, transitionSeconds: 3});
  const command = commandOf(result);
  assert.deepEqual([command.colour, command.brightnessPct, command.transitionSeconds], [{hue: 210, saturation: 80}, 40, 3]);
  // An out-of-range colour, or a negative fade, is left out (and the node warns).
  result = intent({colour: {hue: 400, saturation: 50}, transitionSeconds: -1});
  assert.deepEqual([commandOf(result).colour, commandOf(result).transitionSeconds], [undefined, config.initialTransitionSeconds]);
  assert.deepEqual(result.traces.find(({reason}) => reason === "invalid-light-values")?.details, {target: "cooking", dropped: ["colour", "transitionSeconds"],
    values: {colour: {hue: 400, saturation: 50}, transitionSeconds: -1}});
  // A field the contract doesn't name never reaches the light, traced so the node says so.
  result = intent({effect: "blink", brightnessPct: 40});
  assert.deepEqual([Object.hasOwn(commandOf(result), "effect"), commandOf(result).brightnessPct], [false, 40]);
  assert.deepEqual(result.traces.find(({reason}) => reason === "unknown-light-fields")?.details, {target: "cooking", dropped: ["effect"]});
});

test("the contract's colour with a colour temperature is refused, both left out; a device's own color is left out since 7.0 (L3 C1, D10)", () => {
  const intent = (values: Record<string, unknown>) =>
    transitionRoom(undefined, {lighting: {kind: "intent", targets: ["cooking"], state: "ON", source: "scene", values}} as RoomMessage, config, now);
  let result = intent({colour: {hue: 120, saturation: 80}, colorTempKelvin: 3000, brightnessPct: 50});
  const command = result.commands[0] as LightCommandMessage;
  assert.deepEqual([command.colour, command.colorTempKelvin, command.brightnessPct], [undefined, undefined, 50]);
  assert.deepEqual(result.traces.find(({reason}) => reason === "colour-and-temperature")?.details, {target: "cooking", dropped: ["colour", "colorTempKelvin"]});
  // Zigbee2MQTT's own color beside a temperature: the color is left out, as a field the contract doesn't name.
  result = intent({color: {hue: 120, saturation: 80}, colorTempKelvin: 3000});
  const legacy = result.commands[0] as LightCommandMessage;
  assert.deepEqual([Object.hasOwn(legacy, "color"), legacy.colorTempKelvin], [false, 3000]);
  assert.equal(result.traces.some(({reason}) => reason === "colour-and-temperature"), false);
  assert.deepEqual(result.traces.find(({reason}) => reason === "unknown-light-fields")?.details, {target: "cooking", dropped: ["color"]});
});
