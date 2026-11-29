"use strict";

// The topic root from Node-RED's settings.js, for every node that
// publishes: homeAutomation: {topicRoot: "site-a/house"}. Read as each
// publishing node's type registers (they all read the same setting), so
// it is in force before any node starts. An unusable value is logged and
// the default "home" kept, so the flows still start.

import type {NodeAPI} from "node-red";
import {DEFAULT_TOPIC_ROOT, setTopicRoot} from "../lib/topic-names";

export function configureTopicRoot(RED: NodeAPI): void {
  // No settings at all (a test's stand-in runtime): the default.
  const settings = (RED.settings as unknown as {homeAutomation?: {topicRoot?: unknown}} | undefined)?.homeAutomation;
  try {
    setTopicRoot(settings?.topicRoot);
  } catch (error) {
    setTopicRoot(DEFAULT_TOPIC_ROOT);
    RED.log?.error(`node-red-home-automation: ${(error as Error).message}; using "${DEFAULT_TOPIC_ROOT}"`);
  }
}
