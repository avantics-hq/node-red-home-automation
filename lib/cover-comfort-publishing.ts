"use strict";

// The cover comfort policy's MQTT and Home Assistant side: whether the policy
// is on (a switch Home Assistant commands), and why its cover is where it is
// (a sensor), plus availability. Opt-in, as every publishing node's (see
// publishing-node.ts).

import {refusal, type TraceEntry} from "./bounded-trace";
import {areaId, homeTopic} from "./topic-names";
import {
  discoveryEntry,
  publishesState,
  publishingNode,
  retainedText,
  type OptInPublishingConfig,
  type RetainedText
} from "./publishing-node";

export interface ComfortPublishingConfig extends OptInPublishingConfig {
  // The cover's name in its area, as its topics use it.
  name: string;
}

function comfortTopic(config: ComfortPublishingConfig, path: string): string {
  return homeTopic(config, "cover-comfort", areaId(config.name), path);
}

export const comfortEnabledTopic = (config: ComfortPublishingConfig, end: "state" | "set") => comfortTopic(config, "enabled/" + end);
export const comfortReasonTopic = (config: ComfortPublishingConfig) => comfortTopic(config, "reason/state");
export const comfortAvailabilityTopic = (config: ComfortPublishingConfig) => comfortTopic(config, "availability");

const DEVICE = {kind: "cover_comfort", label: "Cover Comfort", model: "Cover comfort policy"};

// The switch and the reason, on one device per node.
export function comfortDiscovery(config: ComfortPublishingConfig): RetainedText[] {
  const availability = comfortAvailabilityTopic(config);
  return [
    discoveryEntry(config, DEVICE, availability, {component: "switch", id: "cover_comfort", name: "Cover comfort", fields: {
      icon: "mdi:blinds",
      command_topic: comfortEnabledTopic(config, "set"),
      state_topic: comfortEnabledTopic(config, "state"),
      payload_on: "ON",
      payload_off: "OFF",
      optimistic: false
    }}),
    discoveryEntry(config, DEVICE, availability, {component: "sensor", id: "cover_comfort_reason", name: "Cover comfort reason", fields: {
      icon: "mdi:information-outline",
      state_topic: comfortReasonTopic(config)
    }})
  ];
}

// Home Assistant's state length limit.
const MAX_STATE_LENGTH = 255;

export interface ComfortPublishedState {
  enabled: boolean;
  reason: string;
}

export function comfortStateOutputs(config: ComfortPublishingConfig, state: ComfortPublishedState): RetainedText[] {
  if (!publishesState(config)) return [];
  return [
    retainedText(comfortEnabledTopic(config, "state"), state.enabled ? "ON" : "OFF"),
    retainedText(comfortReasonTopic(config), state.reason.slice(0, MAX_STATE_LENGTH))
  ];
}

const comfort = publishingNode<ComfortPublishedState, ComfortPublishingConfig>({
  entries: comfortDiscovery,
  availabilityTopic: comfortAvailabilityTopic,
  stateTopics: (config) => [comfortEnabledTopic(config, "state"), comfortReasonTopic(config)],
  stateOutputs: comfortStateOutputs
});

export const comfortStartingOutputs = comfort.starting;
export const comfortStoppingOutputs = comfort.stopping;
export const comfortRetainedTopics = comfort.retainedTopics;

// ON or OFF on its enable set topic, as its own enable message; retained
// messages and other payloads are ignored with a trace. Anything else isn't
// its set topic.
export function comfortInbound(
  msg: {topic?: unknown; payload?: unknown; retain?: unknown},
  config: ComfortPublishingConfig
): {enabled: boolean | null; traces: TraceEntry[]} | null {
  if (!publishesState(config) || msg.topic !== comfortEnabledTopic(config, "set")) return null;
  const ignored = (reason: string, details: Record<string, unknown> = {}) =>
    ({enabled: null, traces: [{event: "enabled-set", outcome: "ignored", reason, details}]});
  if (msg.retain === true) return ignored("retained-message");
  const requested = typeof msg.payload === "string" ? msg.payload.trim().toUpperCase() : "";
  if (requested !== "ON" && requested !== "OFF") {
    return {enabled: null, traces: [refusal("enabled-set", "not-on-or-off", {warning: `${comfortEnabledTopic(config, "set")} takes ON or OFF, not ${JSON.stringify(msg.payload)}: not acted on`,
      note: "set not ON or OFF"}, {payload: msg.payload})]};
  }
  return {enabled: requested === "ON", traces: []};
}
