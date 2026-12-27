"use strict";

// The circadian lighting policy's MQTT and Home Assistant side: its
// circadian and sleep switches and, with its own times, its wake and bed
// times, each a retained state Home Assistant shows and a set topic it
// commands, plus availability. All of it is opt-in (see publishing-node.ts).

import type {TraceEntry} from "./bounded-trace";
import type {CircadianEvent, CircadianState} from "./circadian-policy";
import type {RequestAnswer} from "./request-core";
import type {DaySchedule} from "./circadian-schedule";
import {discoveryEntity, timeEntityValue} from "./ha-discovery";
import {
  discoveryEntry,
  publishesDiscovery,
  publishesState,
  publishingNode,
  retainedText,
  type OptInPublishingConfig,
  type RetainedText
} from "./publishing-node";
import {homeTopic, type TopicPlace} from "./topic-names";

export interface CircadianPublishingConfig extends OptInPublishingConfig {
  // "house": the times are a house schedule's, which has its own entities.
  timesFrom: "own" | "house";
}

type Switch = "circadian" | "sleep";
type Time = "wake-time" | "bed-time";

export const circadianSwitchTopic = (place: TopicPlace, which: Switch, end: "state" | "set") => homeTopic(place, which, end);
export const circadianTimeTopic = (place: TopicPlace, which: Time, end: "state" | "set") => homeTopic(place, which, end);
export const circadianAvailabilityTopic = (place: TopicPlace) => homeTopic(place, "circadian", "availability");
// The newest request's answer (lib/request-core.ts RequestAnswer).
export const circadianLastRequestTopic = (place: TopicPlace) => homeTopic(place, "circadian", "last-request");

const DEVICE = {kind: "circadian", label: "Circadian Lighting", model: "Circadian lighting policy"};
const TIMES: Array<[Time, string, string, string]> = [
  ["wake-time", "wake_time", "Wake time", "mdi:weather-sunset-up"],
  ["bed-time", "bed_time", "Bed time", "mdi:weather-night"]
];

export function circadianDiscovery(config: CircadianPublishingConfig): RetainedText[] {
  const availability = circadianAvailabilityTopic(config);
  const toggle = (which: Switch, id: string, name: string, icon: string) => discoveryEntry(config, DEVICE, availability, {
    component: "switch", id, name, fields: {
      icon,
      command_topic: circadianSwitchTopic(config, which, "set"),
      state_topic: circadianSwitchTopic(config, which, "state"),
      payload_on: "ON",
      payload_off: "OFF",
      optimistic: false
    }
  });
  return [
    toggle("circadian", "circadian_lighting", "Circadian lighting", "mdi:clock-time-seven-outline"),
    toggle("sleep", "sleep", "Sleep", "mdi:sleep"),
    discoveryEntry(config, DEVICE, availability, {
      component: "sensor", id: "circadian_last_request", name: "Last request", fields: {
        icon: "mdi:message-reply-text-outline",
        state_topic: circadianLastRequestTopic(config),
        value_template: "{{ value_json.outcome if value_json else none }}",
        json_attributes_topic: circadianLastRequestTopic(config)
      }
    }),
    ...(config.timesFrom === "house" ? [] : TIMES.map(([which, id, name, icon]) => discoveryEntry(config, DEVICE, availability, {
      component: "time", id, name, fields: {
        icon,
        command_topic: circadianTimeTopic(config, which, "set"),
        state_topic: circadianTimeTopic(config, which, "state"),
        entity_category: "config"
      }
    })))
  ];
}

// The state topics the policy publishes, which a room controller with the
// same area must never clear.
export function circadianStateTopics(place: TopicPlace): string[] {
  return [
    circadianSwitchTopic(place, "circadian", "state"),
    circadianSwitchTopic(place, "sleep", "state"),
    circadianTimeTopic(place, "wake-time", "state"),
    circadianTimeTopic(place, "bed-time", "state")
  ];
}

// "HH:MM:SS", as Home Assistant's time entity reads it.
function timeState(time: string): string {
  return time + ":00";
}

export function circadianStateOutputs(config: CircadianPublishingConfig, state: Pick<CircadianState, "enabled" | "sleeping"> & {schedule: DaySchedule}): RetainedText[] {
  if (!publishesState(config)) return [];
  const outputs = [
    retainedText(circadianSwitchTopic(config, "circadian", "state"), state.enabled ? "ON" : "OFF"),
    retainedText(circadianSwitchTopic(config, "sleep", "state"), state.sleeping ? "ON" : "OFF")
  ];
  if (config.timesFrom !== "house") {
    outputs.push(
      retainedText(circadianTimeTopic(config, "wake-time", "state"), timeState(state.schedule.wakeTime)),
      retainedText(circadianTimeTopic(config, "bed-time", "state"), timeState(state.schedule.bedTime))
    );
  }
  return outputs;
}

const circadian = publishingNode<CircadianState, CircadianPublishingConfig>({
  entries: circadianDiscovery,
  availabilityTopic: circadianAvailabilityTopic,
  stateTopics: (config) => [...circadianStateTopics(config).filter((topic) =>
    config.timesFrom !== "house" || !/\/(wake|bed)-time\/state$/.test(topic)), circadianLastRequestTopic(config)],
  stateOutputs: circadianStateOutputs
});

// An answer to a request, as Last request shows it, while it publishes.
export function circadianAnswerOutputs(config: CircadianPublishingConfig, answer: RequestAnswer): RetainedText[] {
  return publishesState(config) ? [retainedText(circadianLastRequestTopic(config), JSON.stringify(answer))] : [];
}

// What it publishes as the flows start and at its startup message, in one
// batch: following a house, its own time entities cleared first; then its
// entries, availability and state.
export function circadianStartingOutputs(config: CircadianPublishingConfig, state: CircadianState): RetainedText[] {
  return [...circadianClears(config), ...circadian.starting(config, state)];
}

function circadianClears(config: CircadianPublishingConfig): RetainedText[] {
  if (!publishesDiscovery(config)) return [];
  const topics: string[] = [];
  if (config.timesFrom === "house") {
    topics.push(...circadianDiscovery({...config, timesFrom: "own"}).map(({topic}) => topic).filter((topic) => /\/time\//.test(topic)));
  }
  return [...new Set(topics)].map((topic) => retainedText(topic, ""));
}

export const circadianStoppingOutputs = circadian.stopping;
export const circadianRetainedTopics = circadian.retainedTopics;

// MQTT the policy reads, as its own events: ON or OFF on the circadian and
// sleep set topics, and a time on its own wake and bed set topics. Read only
// while it publishes; retained messages and other payloads are ignored with a
// trace. Anything else is not for these topics.
export function circadianInbound(
  msg: {topic?: unknown; payload?: unknown; retain?: unknown},
  config: CircadianPublishingConfig
): {event: CircadianEvent; traces: TraceEntry[]} | null {
  if (!publishesState(config) || typeof msg.topic !== "string") return null;
  const sets: Array<[string, string, (text: string) => CircadianEvent | null, string]> = [
    [circadianSwitchTopic(config, "circadian", "set"), "circadian-set", (text) => onOff("circadian", text), "not-on-or-off"],
    [circadianSwitchTopic(config, "sleep", "set"), "sleep-set", (text) => onOff("sleep", text), "not-on-or-off"]
  ];
  if (config.timesFrom !== "house") {
    sets.push(
      [circadianTimeTopic(config, "wake-time", "set"), "wake-time-set", (text) => time("wakeTime", text), "not-a-time"],
      [circadianTimeTopic(config, "bed-time", "set"), "bed-time-set", (text) => time("bedTime", text), "not-a-time"]
    );
  }
  const set = sets.find(([topic]) => topic === msg.topic);
  if (!set) return null;
  const [, name, read, invalid] = set;
  const ignored = (reason: string, details: Record<string, unknown> = {}) =>
    ({event: {kind: "ignored"}, traces: [{event: name, outcome: "ignored", reason, details}]});
  if (msg.retain === true) return ignored("retained-message");
  const text = typeof msg.payload === "string" ? msg.payload.trim() : "";
  const event = read(text);
  return event ? {event, traces: []} : ignored(invalid, {payload: text});
}

function onOff(kind: Switch, text: string): CircadianEvent | null {
  const requested = text.toUpperCase();
  return requested === "ON" || requested === "OFF" ? {kind, enabled: requested === "ON"} : null;
}

function time(key: "wakeTime" | "bedTime", text: string): CircadianEvent | null {
  const value = timeEntityValue(text);
  return value === null ? null : {kind: "schedule", [key]: value};
}
