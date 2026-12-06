"use strict";

// The alert hub's MQTT and Home Assistant side: what's active (a sensor: the
// count, with the list as attributes), the last notification (a sensor, for a
// phone automation to follow), and an Acknowledge all button, whose set topic
// also takes one alert's id. Fixed entities on the hub's own device, so
// alerts coming and going never create or delete entities. Opt-in, as every
// publishing node's (see publishing-node.ts).

import {refusal, type TraceEntry} from "./bounded-trace";
import {homeTopic} from "./topic-names";
import {
  discoveryEntry,
  publishesState,
  publishingNode,
  retainedText,
  type OptInPublishingConfig,
  type RetainedText
} from "./publishing-node";

export type AlertHubPublishingConfig = OptInPublishingConfig;

const alertsTopic = (config: AlertHubPublishingConfig, path: string) => homeTopic(config, "alerts", path);
export const alertsActiveTopic = (config: AlertHubPublishingConfig, end: "state" | "attributes") => alertsTopic(config, "active/" + end);
export const alertsLastTopic = (config: AlertHubPublishingConfig, end: "state" | "attributes") => alertsTopic(config, "last/" + end);
export const alertsAcknowledgeTopic = (config: AlertHubPublishingConfig) => alertsTopic(config, "acknowledge/set");
export const alertsAvailabilityTopic = (config: AlertHubPublishingConfig) => alertsTopic(config, "availability");

const DEVICE = {kind: "alerts", label: "Alerts", model: "Alert hub"};
// The button's press, as its set topic receives it; any other text is an id.
export const ACKNOWLEDGE_ALL = "all";
// Home Assistant's state length limit.
const MAX_STATE_LENGTH = 255;

export function alertHubDiscovery(config: AlertHubPublishingConfig): RetainedText[] {
  const availability = alertsAvailabilityTopic(config);
  return [
    discoveryEntry(config, DEVICE, availability, {component: "sensor", id: "active_alerts", name: "Active alerts", fields: {
      icon: "mdi:bell-alert",
      state_topic: alertsActiveTopic(config, "state"),
      json_attributes_topic: alertsActiveTopic(config, "attributes"),
      state_class: "measurement"
    }}),
    discoveryEntry(config, DEVICE, availability, {component: "sensor", id: "last_alert", name: "Last alert", fields: {
      icon: "mdi:message-alert",
      state_topic: alertsLastTopic(config, "state"),
      json_attributes_topic: alertsLastTopic(config, "attributes")
    }}),
    discoveryEntry(config, DEVICE, availability, {component: "button", id: "acknowledge_alerts", name: "Acknowledge all", fields: {
      icon: "mdi:bell-check",
      command_topic: alertsAcknowledgeTopic(config),
      payload_press: ACKNOWLEDGE_ALL
    }})
  ];
}

export interface AlertHubPublishedState {
  active: Array<{id: string; severity: string; title: string; message: string; area: string | null; since: string; acknowledged: boolean}>;
  last: {text: string; id: string | null; severity: string; reason: string; at: string} | null;
}

export function alertHubStateOutputs(config: AlertHubPublishingConfig, state: AlertHubPublishedState): RetainedText[] {
  if (!publishesState(config)) return [];
  const last = state.last;
  return [
    retainedText(alertsActiveTopic(config, "state"), String(state.active.length)),
    retainedText(alertsActiveTopic(config, "attributes"), JSON.stringify({alerts: state.active})),
    retainedText(alertsLastTopic(config, "state"), last ? last.text.slice(0, MAX_STATE_LENGTH) : "none"),
    retainedText(alertsLastTopic(config, "attributes"), JSON.stringify(last ? {id: last.id, severity: last.severity, reason: last.reason, at: last.at} : {}))
  ];
}

const hub = publishingNode<AlertHubPublishedState, AlertHubPublishingConfig>({
  entries: alertHubDiscovery,
  availabilityTopic: alertsAvailabilityTopic,
  stateTopics: (config) => [alertsActiveTopic(config, "state"), alertsActiveTopic(config, "attributes"), alertsLastTopic(config, "state"), alertsLastTopic(config, "attributes")],
  stateOutputs: alertHubStateOutputs
});

export const alertHubStartingOutputs = hub.starting;
export const alertHubStoppingOutputs = hub.stopping;
export const alertHubRetainedTopics = hub.retainedTopics;

// The acknowledge set topic, as an acknowledge: "all" (the button), or one
// alert's id. Retained messages and empty ones are ignored with a trace.
// Anything else isn't its set topic.
export function alertHubInbound(
  msg: {topic?: unknown; payload?: unknown; retain?: unknown},
  config: AlertHubPublishingConfig
): {acknowledge: {kind: "acknowledge"; all?: true; id?: string} | null; traces: TraceEntry[]} | null {
  if (!publishesState(config) || msg.topic !== alertsAcknowledgeTopic(config)) return null;
  const ignored = (reason: string) => ({acknowledge: null, traces: [{event: "acknowledge-set", outcome: "ignored", reason, details: {}}]});
  if (msg.retain === true) return ignored("retained-message");
  const text = (Buffer.isBuffer(msg.payload) ? msg.payload.toString("utf8") : typeof msg.payload === "string" ? msg.payload : "").trim();
  if (!text) {
    return {acknowledge: null, traces: [refusal("acknowledge-set", "empty", {warning: `${alertsAcknowledgeTopic(config)} takes "all" or an alert's id, not an empty message: nothing acknowledged`,
      note: "empty acknowledge"})]};
  }
  return {acknowledge: text.toLowerCase() === ACKNOWLEDGE_ALL ? {kind: "acknowledge", all: true} : {kind: "acknowledge", id: text}, traces: []};
}
