"use strict";

// The scene's MQTT and Home Assistant side: a switch entity that shows
// whether the scene is on and turns it on and off, its state as retained
// text, and its set topic. What Home Assistant sends comes back to the scene
// node as a start or end like any other, so the scene acts only through its
// rooms and motion policies. All of it is opt-in (see publishing-node.ts).
//
// An area may have several scenes, so each is named in its topics:
// home/<area>/scene/<name>/...

import {refusal, type TraceEntry} from "./bounded-trace";
import type {RequestAnswer} from "./request-core";
import {discoveryEntry, publishesState, publishingNode, retainedText, type OptInPublishingConfig, type RetainedText} from "./publishing-node";
import {areaId, homeTopic, type TopicPlace} from "./topic-names";

export interface ScenePublishingConfig extends OptInPublishingConfig {
  // The scene's name, such as "Bath".
  name: string;
}

function sceneTopic(config: TopicPlace & {name: string}, path: string): string {
  return homeTopic(config, "scene", areaId(config.name), path);
}

export const sceneStateTopic = (config: TopicPlace & {name: string}) => sceneTopic(config, "state");
export const sceneCommandTopic = (config: TopicPlace & {name: string}) => sceneTopic(config, "set");
export const sceneAvailabilityTopic = (config: TopicPlace & {name: string}) => sceneTopic(config, "availability");
// The newest request's answer (lib/request-core.ts RequestAnswer).
export const sceneLastRequestTopic = (config: TopicPlace & {name: string}) => sceneTopic(config, "last-request");

export function sceneDiscovery(config: ScenePublishingConfig): RetainedText[] {
  const device = {kind: "scene_" + areaId(config.name), label: "Scene " + config.name, model: "Scene"};
  return [
    discoveryEntry(config, device,
      sceneAvailabilityTopic(config), {
        component: "switch",
        id: "scene_" + areaId(config.name),
        name: config.name,
        fields: {
          icon: "mdi:palette",
          command_topic: sceneCommandTopic(config),
          state_topic: sceneStateTopic(config),
          payload_on: "ON",
          payload_off: "OFF",
          optimistic: false
        }
      }),
    discoveryEntry(config, device, sceneAvailabilityTopic(config), {
      component: "sensor",
      id: "scene_" + areaId(config.name) + "_last_request",
      name: "Last request",
      fields: {
        icon: "mdi:message-reply-text-outline",
        state_topic: sceneLastRequestTopic(config),
        value_template: "{{ value_json.outcome if value_json else none }}",
        json_attributes_topic: sceneLastRequestTopic(config)
      }
    })
  ];
}

export function sceneStateOutputs(config: ScenePublishingConfig, active: boolean): RetainedText[] {
  return publishesState(config) ? [retainedText(sceneStateTopic(config), active ? "ON" : "OFF")] : [];
}

const scene = publishingNode<boolean, ScenePublishingConfig>({
  entries: sceneDiscovery,
  availabilityTopic: (config) => sceneAvailabilityTopic(config),
  stateTopics: (config) => [sceneStateTopic(config), sceneLastRequestTopic(config)],
  stateOutputs: sceneStateOutputs
});

// An answer to a request, as Last request shows it, while it publishes.
export function sceneAnswerOutputs(config: ScenePublishingConfig, answer: RequestAnswer): RetainedText[] {
  return publishesState(config) ? [retainedText(sceneLastRequestTopic(config), JSON.stringify(answer))] : [];
}

export const sceneStartingOutputs = scene.starting;
export const sceneStoppingOutputs = scene.stopping;
export const sceneRetainedTopics = scene.retainedTopics;

// Home Assistant's ON or OFF on the scene's set topic, as a start or an end.
// Read only while it publishes; retained messages and anything else are
// ignored with a trace. Anything on another topic passes through (null).
export function sceneInbound(
  msg: {topic?: unknown; payload?: unknown; retain?: unknown},
  config: ScenePublishingConfig
): {kind: "start" | "end" | null; traces: TraceEntry[]} | null {
  if (!publishesState(config) || msg.topic !== sceneCommandTopic(config)) return null;
  const ignored = (reason: string, details: Record<string, unknown> = {}) =>
    ({kind: null, traces: [{event: "command-set", outcome: "ignored", reason, details}]});
  if (msg.retain === true) return ignored("retained-message");
  const text = typeof msg.payload === "string" ? msg.payload.trim().toUpperCase() : "";
  if (text === "ON") return {kind: "start", traces: []};
  if (text === "OFF") return {kind: "end", traces: []};
  return {kind: null, traces: [refusal("command-set", "not-on-or-off", {warning: `${sceneCommandTopic(config)} takes ON or OFF, not ${JSON.stringify(msg.payload)}: not acted on`,
    note: "set not ON or OFF"}, {payload: typeof msg.payload === "string" ? msg.payload : typeof msg.payload})]};
}
