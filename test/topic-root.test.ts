"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import type {NodeAPI} from "node-red";
import {motionEnabledTopic} from "../lib/motion-publishing";
import {currentTopicRoot, homeTopic, setTopicRoot, topicRootSetting} from "../lib/topic-names";
import {configureTopicRoot} from "../nodes/topic-root";

test("the topic root is home by default; a set root is any MQTT topic levels without wildcards (C2)", (t) => {
  t.after(() => setTopicRoot(undefined));
  assert.equal(topicRootSetting(undefined), "home");
  assert.equal(topicRootSetting(""), "home");
  assert.equal(topicRootSetting(" site-a/house "), "site-a/house");
  for (const bad of ["home/#", "+/home", "home//x", "/home", "home/", "  "]) {
    assert.throws(() => topicRootSetting(bad), /homeAutomation\.topicRoot must be MQTT topic levels/, bad);
  }
  assert.equal(homeTopic("Living Room", "motion", "enabled", "state"), "home/living_room/motion/enabled/state");
  setTopicRoot("site-a/house");
  assert.equal(homeTopic("Living Room", "motion", "enabled", "state"), "site-a/house/living_room/motion/enabled/state");
  assert.equal(motionEnabledTopic("Living Room", "set"), "site-a/house/living_room/motion/enabled/set", "every publishing node's topics follow");
});

test("the root comes from settings.js homeAutomation.topicRoot; an unusable one is logged and home kept (C2)", (t) => {
  t.after(() => setTopicRoot(undefined));
  const errors: string[] = [];
  const red = (settings: unknown) => ({settings, log: {error: (message: string) => errors.push(message)}}) as unknown as NodeAPI;
  configureTopicRoot(red({homeAutomation: {topicRoot: "upstairs"}}));
  assert.equal(currentTopicRoot(), "upstairs");
  configureTopicRoot(red({}));
  assert.equal(currentTopicRoot(), "home");
  configureTopicRoot(red({homeAutomation: {topicRoot: "bad/#"}}));
  assert.equal(currentTopicRoot(), "home");
  assert.match(errors[0]!, /homeAutomation\.topicRoot must be MQTT topic levels.*using "home"/);
});
