"use strict";

// The topic root from Node-RED's settings.js, for every node that
// publishes: homeAutomation: {topicRoot: "site-a/house"}. Each publishing
// node reads it as it starts and passes it in its config. An unusable
// value is logged, once per runtime, and the default "home" used, so the
// flows still start.

import type {NodeAPI} from "node-red";
import {DEFAULT_TOPIC_ROOT, topicRootSetting} from "../lib/topic-names";

const told = new WeakSet<object>();

export function topicRoot(RED: NodeAPI): string {
  // No settings at all (a test's stand-in runtime): the default.
  const settings = (RED.settings as unknown as {homeAutomation?: {topicRoot?: unknown}} | undefined)?.homeAutomation;
  try {
    return topicRootSetting(settings?.topicRoot);
  } catch (error) {
    if (!told.has(RED)) {
      told.add(RED);
      RED.log?.error(`node-red-home-automation: ${(error as Error).message}; using "${DEFAULT_TOPIC_ROOT}"`);
    }
    return DEFAULT_TOPIC_ROOT;
  }
}
