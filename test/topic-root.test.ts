"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import type {NodeAPI} from "node-red";
import {motionEnabledTopic} from "../lib/motion-publishing";
import {homeTopic, topicRootSetting} from "../lib/topic-names";
import {topicRoot} from "../nodes/topic-root";

test("the topic root is home by default; a set root is any MQTT topic levels without wildcards (C2)", () => {
  assert.equal(topicRootSetting(undefined), "home");
  assert.equal(topicRootSetting(""), "home");
  assert.equal(topicRootSetting(" site-a/house "), "site-a/house");
  for (const bad of ["home/#", "+/home", "home//x", "/home", "home/", "  "]) {
    assert.throws(() => topicRootSetting(bad), /homeAutomation\.topicRoot must be MQTT topic levels/, bad);
  }
});

test("topics depend only on their inputs: the root a node passes, with nothing kept between calls (C2)", () => {
  const home = {topicRoot: "home", area: "Living Room"};
  const site = {topicRoot: "site-a/house", area: "Living Room"};
  assert.equal(homeTopic(home, "motion", "enabled", "state"), "home/living_room/motion/enabled/state");
  assert.equal(homeTopic(site, "motion", "enabled", "state"), "site-a/house/living_room/motion/enabled/state");
  // Interleaved, each keeps its own: nothing is set by the other.
  assert.equal(motionEnabledTopic(home, "set"), "home/living_room/motion/enabled/set");
  assert.equal(motionEnabledTopic(site, "set"), "site-a/house/living_room/motion/enabled/set");
  assert.equal(motionEnabledTopic(home, "set"), "home/living_room/motion/enabled/set");
});

test("the root comes from settings.js homeAutomation.topicRoot; an unusable one is logged once and home used (C2)", () => {
  const errors: string[] = [];
  const red = (settings: unknown) => ({settings, log: {error: (message: string) => errors.push(message)}}) as unknown as NodeAPI;
  assert.equal(topicRoot(red({homeAutomation: {topicRoot: "upstairs"}})), "upstairs");
  assert.equal(topicRoot(red({})), "home");
  assert.equal(topicRoot({} as NodeAPI), "home", "no settings at all");
  const bad = red({homeAutomation: {topicRoot: "bad/#"}});
  assert.equal(topicRoot(bad), "home");
  assert.equal(topicRoot(bad), "home");
  assert.equal(errors.length, 1, "logged once per runtime");
  assert.match(errors[0]!, /homeAutomation\.topicRoot must be MQTT topic levels.*using "home"/);
});
