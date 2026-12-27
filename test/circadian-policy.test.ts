"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {scheduledLighting} from "../lib/circadian";
import {createCircadianState, transitionCircadian, type CircadianConfig} from "../lib/circadian-policy";
import {
  circadianInbound,
  circadianRetainedTopics,
  circadianStartingOutputs,
  circadianStateTopics,
  type CircadianPublishingConfig
} from "../lib/circadian-publishing";
import {resolveSchedule} from "../lib/circadian-schedule";
import {lightCommand} from "../lib/z2m-light";
import {styleAtLevel} from "../lib/light-styling";

const levels = {maxBrightnessPct: 90, maxColorTempKelvin: 5000, sleepBrightnessPct: 2, sleepColorTempKelvin: 2200};
const schedule = resolveSchedule("06:30", "00:30");
const config: CircadianConfig = {
  lighting: scheduledLighting(schedule, levels),
  schedule,
  timesFrom: "own",
  initialSleep: false,
  transitionSeconds: 45,
  intervalSeconds: 60
};
// Local time, so these run under any TZ.
const at = (time: string) => new Date(`2026-06-21T${time}:00`);

test("the style gives the lights exactly what the room's own circadian lighting sent before 6.0", () => {
  // Captured from 5.x's room controller (adaptivePayload) with these settings: the curve's rise, day, wind-down,
  // a bed time after midnight, the night, and sleep mode at each.
  const before: Array<[string, boolean, number, number]> = [
    ["06:00", false, 5, 455], ["06:45", false, 40, 415], ["07:10", false, 171, 266], ["12:00", false, 229, 200],
    ["22:00", false, 212, 219], ["23:30", false, 63, 389], ["00:20", false, 7, 452], ["02:00", false, 5, 455],
    ["06:45", true, 5, 455], ["12:00", true, 5, 455], ["23:30", true, 5, 455]
  ];
  for (const [time, sleeping, brightness, colorTemp] of before) {
    const {style} = transitionCircadian({sleeping}, {kind: "tick"}, config, at(time));
    assert.deepEqual(lightCommand("ON", style!.values!, style!.transitionSeconds),
      {state: "ON", brightness, color_temp: colorTemp, transition: 45}, `${time} sleeping ${sleeping}`);
  }
});

test("a style lasts three intervals, and only switching circadian on (even when already on) takes back what a person set", () => {
  const tick = transitionCircadian(undefined, {kind: "tick"}, config, at("12:00"));
  assert.equal(tick.style?.until, new Date(at("12:00").getTime() + 180_000).toISOString());
  assert.equal(tick.style?.takeBack, undefined);
  assert.equal(tick.style?.source, "circadian");

  // Switched off: its daytime style (its Daytime brightness and kelvin), not
  // nothing, so lights the room controls settle at daytime (#242).
  const daytime = styleAtLevel(1, levels);
  assert.deepEqual([daytime.brightnessPct, Math.round(daytime.colorTempKelvin)], [90, 5000]);
  const off = transitionCircadian(tick.state, {kind: "circadian", enabled: false}, config, at("12:01"));
  assert.deepEqual([off.style?.values, off.style?.takeBack, off.stateChanged], [daytime, undefined, true]);
  // While off, each tick sends it again, at any hour, so a room that missed it, or a light switched on later, gets it.
  assert.deepEqual(transitionCircadian(off.state, {kind: "tick"}, config, at("12:02")).style?.values, daytime);
  assert.deepEqual(transitionCircadian(off.state, {kind: "tick"}, config, at("02:00")).style?.values, daytime);
  assert.deepEqual(transitionCircadian({...off.state, sleeping: true}, {kind: "tick"}, config, at("02:00")).style?.values, daytime, "sleep doesn't apply while off");
  // Sleep and times change while off, with nothing to style.
  assert.equal(transitionCircadian(off.state, {kind: "sleep", enabled: true}, config, at("12:03")).style, null);

  const on = transitionCircadian(off.state, {kind: "circadian", enabled: true}, config, at("12:04"));
  assert.equal(on.style?.takeBack, true);
  assert.ok(on.style?.values);
  // Already on, switched on again (a flow bringing lights back into step): it takes back again, as 5.x did.
  const again = transitionCircadian(on.state, {kind: "circadian", enabled: true}, config, at("12:05"));
  assert.deepEqual([again.style?.takeBack, again.stateChanged, again.traces.map(({outcome}) => outcome)], [true, false, ["unchanged"]]);
  // Already off, switched off again: nothing to send.
  assert.equal(transitionCircadian(off.state, {kind: "circadian", enabled: false}, config, at("12:06")).style, null);
});

test("sleep and new times send a style at once; enables take only true or false", () => {
  const sleep = transitionCircadian(undefined, {kind: "sleep", enabled: true}, config, at("12:00"));
  assert.deepEqual([sleep.state.sleeping, Math.round(sleep.style!.values!.brightnessPct)], [true, 2]);
  const times = transitionCircadian(undefined, {kind: "schedule", wakeTime: "11:30"}, config, at("12:00"));
  assert.deepEqual(times.state.schedule, {wakeTime: "11:30", bedTime: "00:30"});
  assert.ok(times.style!.values!.brightnessPct < 90, "still rising after the later wake time");
  assert.deepEqual(transitionCircadian(undefined, {kind: "schedule", wakeTime: "25:00"}, config, at("12:00")).traces.map(({reason}) => reason), ["invalid-times"]);
  for (const kind of ["circadian", "sleep"]) {
    for (const enabled of ["on", "OFF", 1, null]) {
      const refused = transitionCircadian(undefined, {kind, enabled}, config, at("12:00"));
      assert.deepEqual([refused.style, refused.stateChanged, refused.traces.map(({reason}) => reason)], [null, false, ["not-true-or-false"]]);
      assert.deepEqual([refused.state.enabled, refused.state.sleeping], [true, false]);
    }
  }
});

test("a request with an ID is answered: done once taken, a repeat done with nothing sent, rejected with why; without one, as before", () => {
  const answer = (result: ReturnType<typeof transitionCircadian>) => result.answer && [result.answer.requestId, result.answer.outcome, result.answer.reason, result.answer.generation];
  const sleep = transitionCircadian(undefined, {kind: "sleep", enabled: true, requestId: "bed-1"}, config, at("22:00"));
  assert.deepEqual([answer(sleep), Boolean(sleep.style), sleep.answer?.at], [["bed-1", "done", null, null], true, at("22:00").toISOString()]);
  // Asked again for the sleep it has: done, with nothing sent.
  const again = transitionCircadian(sleep.state, {kind: "sleep", enabled: true, requestId: "bed-2"}, config, at("22:01"));
  assert.deepEqual([answer(again), again.style, again.stateChanged], [["bed-2", "done", null, null], null, false]);
  // Circadian on, asked again: it takes back again, by design, and is done.
  const on = transitionCircadian(sleep.state, {kind: "circadian", enabled: true, requestId: "on-1"}, config, at("22:02"));
  assert.deepEqual([answer(on), on.style?.takeBack], [["on-1", "done", null, null], true]);
  const times = transitionCircadian(undefined, {kind: "schedule", bedTime: "22:00", requestId: "times-1"}, config, at("12:00"));
  assert.deepEqual(answer(times), ["times-1", "done", null, null]);

  // Rejected, with why, and nothing changes.
  const notBoolean = transitionCircadian(undefined, {kind: "sleep", enabled: "on", requestId: "bad-1"}, config, at("12:00"));
  assert.deepEqual([answer(notBoolean), notBoolean.state.sleeping], [["bad-1", "rejected", "not-true-or-false", null], false]);
  assert.deepEqual(answer(transitionCircadian(undefined, {kind: "schedule", wakeTime: "25:00", requestId: "bad-2"}, config, at("12:00"))),
    ["bad-2", "rejected", "invalid-times", null]);
  const badId = transitionCircadian(undefined, {kind: "sleep", enabled: true, requestId: "has spaces"}, config, at("12:00"));
  assert.deepEqual([answer(badId), badId.state.sleeping, badId.style], [["has spaces", "rejected", "invalid-request-id", null], false, null]);
  assert.ok(badId.traces.some((entry) => entry.notice && entry.reason === "invalid-request-id"));
  // An ID that isn't text can't be answered: not acted on, and said.
  const numberId = transitionCircadian(undefined, {kind: "sleep", enabled: true, requestId: 7}, config, at("12:00"));
  assert.deepEqual([numberId.answer, numberId.state.sleeping], [null, false]);
  assert.ok(numberId.traces.some((entry) => entry.notice && entry.reason === "invalid-request-id"));

  // Without an ID: as before, and no answer.
  assert.equal(transitionCircadian(undefined, {kind: "sleep", enabled: true}, config, at("22:00")).answer, null);
  assert.equal(transitionCircadian(undefined, {kind: "tick", requestId: "ignored"}, config, at("22:00")).answer, null);
});

test("a time set at runtime lasts until the setting changes; following a house, the times are the house's", () => {
  const changed = transitionCircadian(undefined, {kind: "schedule", bedTime: "22:00"}, config, at("12:00")).state;
  assert.deepEqual(createCircadianState(config, changed).schedule, {wakeTime: "06:30", bedTime: "22:00"});
  const redeployed = {...config, schedule: resolveSchedule("06:30", "23:00")};
  assert.deepEqual(createCircadianState(redeployed, changed).schedule, {wakeTime: "06:30", bedTime: "23:00"});

  const house = {...config, timesFrom: "house" as const};
  const followed = transitionCircadian(undefined, {kind: "schedule", wakeTime: "08:00", bedTime: "22:30"}, house, at("12:00")).state;
  assert.deepEqual(createCircadianState(house, followed).schedule, {wakeTime: "08:00", bedTime: "22:30"});
  assert.equal(createCircadianState(config, {}).sleeping, false);
  assert.equal(createCircadianState({...config, initialSleep: true}, {}).sleeping, true);
});

const publishing: CircadianPublishingConfig = {
  topicRoot: "home", area: "Living Room", publishState: true, discovery: true, discoveryPrefix: "homeassistant", nodeId: "c1", idScheme: "node", timesFrom: "own"
};

test("its entities keep the room's topics and are named after the node, in one batch", () => {
  const state = createCircadianState(config, {});
  const starting = circadianStartingOutputs(publishing, state);
  // Nothing cleared: its own times aren't a house's.
  const clears = starting.filter(({payload}) => payload === "").map(({topic}) => topic);
  assert.deepEqual(clears, []);
  const own = starting.slice(clears.length).filter(({topic}) => topic.endsWith("/config")).map(({topic, payload}) => [topic, JSON.parse(payload) as Record<string, unknown>] as const);
  assert.deepEqual(own.map(([topic]) => topic), [
    "homeassistant/switch/nrha_c1_circadian_lighting/config",
    "homeassistant/switch/nrha_c1_sleep/config",
    "homeassistant/sensor/nrha_c1_circadian_last_request/config",
    "homeassistant/time/nrha_c1_wake_time/config",
    "homeassistant/time/nrha_c1_bed_time/config"
  ]);
  // The same entity IDs as the room's had; and its Last request, on home/<area>/circadian/last-request.
  const entityIds = [["switch", "circadian_lighting"], ["switch", "sleep"], ["sensor", "circadian_last_request"], ["time", "wake_time"], ["time", "bed_time"]]
    .map(([component, entity]) => `${component}.${"living_room"}_${entity}`);
  assert.deepEqual(own.map(([, entry]) => entry.default_entity_id), entityIds);
  assert.equal(own[0]![1].command_topic, "home/living_room/circadian/set");
  assert.equal(own[0]![1].availability_topic, "home/living_room/circadian/availability");
  assert.equal(own[2]![1].state_topic, "home/living_room/circadian/last-request");
  assert.ok(circadianRetainedTopics(publishing).includes("home/living_room/circadian/last-request"));
  assert.deepEqual(starting.slice(clears.length + 5).map(({topic, payload}) => [topic, payload]), [
    ["home/living_room/circadian/availability", "online"],
    ["home/living_room/circadian/state", "ON"],
    ["home/living_room/sleep/state", "OFF"],
    ["home/living_room/wake-time/state", "06:30:00"],
    ["home/living_room/bed-time/state", "00:30:00"]
  ]);

  // Discovery off: nothing cleared, nothing announced.
  assert.ok(!circadianStartingOutputs({...publishing, discovery: false}, state).some(({topic}) => topic.endsWith("/config")));
  assert.deepEqual(circadianStartingOutputs({...publishing, publishState: false, discovery: false}, state), []);
});

test("following a house, it has no time entities or time state, and clears its own", () => {
  const house = {...publishing, timesFrom: "house" as const};
  const starting = circadianStartingOutputs(house, createCircadianState({...config, timesFrom: "house"}, {}));
  const cleared = starting.filter(({payload}) => payload === "").map(({topic}) => topic);
  assert.deepEqual(cleared, ["homeassistant/time/nrha_c1_wake_time/config", "homeassistant/time/nrha_c1_bed_time/config"]);
  assert.ok(!starting.some(({topic, payload}) => /time/.test(topic) && payload !== ""));
  assert.ok(!circadianRetainedTopics(house).some((topic) => /(wake|bed)-time/.test(topic)));
  assert.deepEqual(circadianStateTopics({topicRoot: "home", area: "den"}), ["home/den/circadian/state", "home/den/sleep/state", "home/den/wake-time/state", "home/den/bed-time/state"]);
});

test("Home Assistant's set topics become its events; retained and unreadable ones are ignored", () => {
  const set = (topic: string, payload: unknown, retain = false) => circadianInbound({topic: `home/living_room/${topic}`, payload, retain}, publishing);
  assert.deepEqual(set("circadian/set", "off")?.event, {kind: "circadian", enabled: false});
  assert.deepEqual(set("sleep/set", "ON")?.event, {kind: "sleep", enabled: true});
  assert.deepEqual(set("wake-time/set", "06:15:00")?.event, {kind: "schedule", wakeTime: "06:15"});
  assert.deepEqual(set("sleep/set", "maybe")?.traces.map(({reason}) => reason), ["not-on-or-off"]);
  assert.deepEqual(set("bed-time/set", "late")?.traces.map(({reason}) => reason), ["not-a-time"]);
  assert.deepEqual(set("circadian/set", "ON", true)?.traces.map(({reason}) => reason), ["retained-message"]);
  assert.equal(circadianInbound({topic: "home/living_room/wake-time/set", payload: "06:00"}, {...publishing, timesFrom: "house"}), null);
  assert.equal(circadianInbound({topic: "home/living_room/circadian/set", payload: "ON"}, {...publishing, publishState: false}), null);
  assert.equal(circadianInbound({topic: "elsewhere", payload: "ON"}, publishing), null);
});
