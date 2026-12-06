"use strict";

// The house schedule's MQTT and Home Assistant side: its wake and bed times
// as retained state under its own path, home/<name>/schedule/wake-time and
// bed-time, apart from any room's topics even when a room has the same name,
// with set topics Home Assistant commands and two time entities. Opt-in (see
// publishing-node.ts).

import {refusal, type TraceEntry} from "./bounded-trace";
import type {DaySchedule} from "./circadian-schedule";
import {timeEntityValue} from "./ha-discovery";
import type {HouseScheduleEvent} from "./house-schedule";
import {
  discoveryEntry,
  publishesState,
  publishingNode,
  retainedText,
  type OptInPublishingConfig,
  type RetainedText
} from "./publishing-node";
import {homeTopic, type TopicPlace} from "./topic-names";

type ScheduleTime = "wake-time" | "bed-time";

// The one place a house schedule topic is named.
// The house's place: its topic root, and its name as its area.
function houseTopic(place: TopicPlace, path: string): string {
  return homeTopic(place, "schedule", path);
}

export const houseStateTopic = (place: TopicPlace, which: ScheduleTime) => houseTopic(place, which + "/state");
export const houseCommandTopic = (place: TopicPlace, which: ScheduleTime) => houseTopic(place, which + "/set");

// `area` is the house's name in topics, such as "house".
export type HouseSchedulePublishingConfig = OptInPublishingConfig;

const DEVICE = {kind: "schedule", label: "Schedule", model: "House schedule"};

export const houseAvailabilityTopic = (place: TopicPlace) => houseTopic(place, "availability");

export function houseDiscovery(config: HouseSchedulePublishingConfig): RetainedText[] {
  const time = (which: ScheduleTime, id: string, name: string, icon: string) =>
    discoveryEntry(config, DEVICE, houseAvailabilityTopic(config), {component: "time", id, name, fields: {
      icon,
      command_topic: houseCommandTopic(config, which),
      state_topic: houseStateTopic(config, which),
      entity_category: "config"
    }});
  return [
    time("wake-time", "wake_time", "Wake time", "mdi:weather-sunset-up"),
    time("bed-time", "bed_time", "Bed time", "mdi:weather-night")
  ];
}

export function houseStateOutputs(config: HouseSchedulePublishingConfig, schedule: DaySchedule): RetainedText[] {
  // "HH:MM:SS", as Home Assistant's time entity reads it.
  return publishesState(config)
    ? [
      retainedText(houseStateTopic(config, "wake-time"), schedule.wakeTime + ":00"),
      retainedText(houseStateTopic(config, "bed-time"), schedule.bedTime + ":00")
    ]
    : [];
}

const house = publishingNode<DaySchedule>({
  entries: houseDiscovery,
  availabilityTopic: houseAvailabilityTopic,
  stateTopics: (config) => [houseStateTopic(config, "wake-time"), houseStateTopic(config, "bed-time")],
  stateOutputs: houseStateOutputs
});

export const houseStartingOutputs = house.starting;
export const houseStoppingOutputs = house.stopping;
export const houseRetainedTopics = house.retainedTopics;

// A time from Home Assistant on the house's wake-time or bed-time set topic,
// as a schedule event; retained messages and anything but a time are
// ignored with a trace. Read only while the house publishes.
export function houseInbound(
  msg: {topic?: unknown; payload?: unknown; retain?: unknown},
  config: HouseSchedulePublishingConfig
): {event: HouseScheduleEvent | null; traces: TraceEntry[]} | null {
  if (!publishesState(config)) return null;
  const which: ScheduleTime | null = msg.topic === houseCommandTopic(config, "wake-time") ? "wake-time"
    : msg.topic === houseCommandTopic(config, "bed-time") ? "bed-time"
    : null;
  if (!which) return null;
  const name = which + "-set";
  if (msg.retain === true) return {event: null, traces: [{event: name, outcome: "ignored", reason: "retained-message", details: {}}]};
  const time = timeEntityValue(msg.payload);
  if (time === null) {
    return {event: null, traces: [refusal(name, "not-a-time", {warning: `${houseCommandTopic(config, which)} takes a time, HH:MM or HH:MM:SS, not ${JSON.stringify(msg.payload)}: not acted on`,
      note: "set not a time"}, {payload: typeof msg.payload === "string" ? msg.payload : null})]};
  }
  return {event: which === "wake-time" ? {kind: "schedule", wakeTime: time} : {kind: "schedule", bedTime: time}, traces: []};
}
