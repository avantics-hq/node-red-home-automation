"use strict";

// The routine's MQTT and Home Assistant side: a Run button, whose press runs
// it like any other start, and a Last run sensor saying when it last ran,
// from where and how many requests it sent, and with Report answers on, what
// came of each. All of it is opt-in (see
// publishing-node.ts). An area may have several routines, so each is named
// in its topics: home/<area>/routine/<name>/...

import {refusal, type TraceEntry} from "./bounded-trace";
import type {ReportEntry} from "./routine-report";
import {discoveryEntry, publishesState, publishingNode, retainedText, type OptInPublishingConfig, type RetainedText} from "./publishing-node";
import {areaId, homeTopic, type TopicPlace} from "./topic-names";

export interface RoutinePublishingConfig extends OptInPublishingConfig {
  // The routine's name, such as "Good night".
  name: string;
}

// What a run did, as Last run shows it.
export interface RoutineRun {
  runId: string;
  at: string;
  // "home-assistant" for its Run button, "flow" for a message.
  from: "home-assistant" | "flow";
  sent: number;
  // With Report answers on: "done 14/15 · 1 sent", and each request.
  outcome?: string;
  requests?: Array<Pick<ReportEntry, "n" | "target" | "action" | "outcome" | "reason" | "answers">>;
}

export const RUN_PRESS = "PRESS";

function routineTopic(config: TopicPlace & {name: string}, path: string): string {
  return homeTopic(config, "routine", areaId(config.name), path);
}

export const routineRunTopic = (config: TopicPlace & {name: string}) => routineTopic(config, "run");
export const routineLastRunTopic = (config: TopicPlace & {name: string}) => routineTopic(config, "last-run");
export const routineAvailabilityTopic = (config: TopicPlace & {name: string}) => routineTopic(config, "availability");

export function routineDiscovery(config: RoutinePublishingConfig): RetainedText[] {
  const id = "routine_" + areaId(config.name);
  const device = {kind: id, label: "Routine " + config.name, model: "Routine"};
  const availability = routineAvailabilityTopic(config);
  return [
    discoveryEntry(config, device, availability, {component: "button", id, name: "Run", fields: {
      icon: "mdi:playlist-play",
      command_topic: routineRunTopic(config),
      payload_press: RUN_PRESS
    }}),
    discoveryEntry(config, device, availability, {component: "sensor", id: id + "_last_run", name: "Last run", fields: {
      icon: "mdi:history",
      device_class: "timestamp",
      state_topic: routineLastRunTopic(config),
      value_template: "{{ value_json.at if value_json else none }}",
      json_attributes_topic: routineLastRunTopic(config)
    }})
  ];
}

// It has no state of its own: Last run is published as each run is sent.
const routine = publishingNode<null, RoutinePublishingConfig>({
  entries: routineDiscovery,
  availabilityTopic: routineAvailabilityTopic,
  stateTopics: (config) => [routineLastRunTopic(config)],
  stateOutputs: () => []
});

export function routineRunOutputs(config: RoutinePublishingConfig, run: RoutineRun): RetainedText[] {
  return publishesState(config) ? [retainedText(routineLastRunTopic(config), JSON.stringify(run))] : [];
}

export const routineStartingOutputs = (config: RoutinePublishingConfig) => routine.starting(config, null);
export const routineStoppingOutputs = routine.stopping;
export const routineRetainedTopics = routine.retainedTopics;

// Home Assistant's Run button, on the routine's run topic: a press runs it.
// Read only while it publishes; a retained message and anything else are
// ignored with a trace. Anything on another topic passes through (null).
export function routineInbound(
  msg: {topic?: unknown; payload?: unknown; retain?: unknown},
  config: RoutinePublishingConfig
): {run: boolean; traces: TraceEntry[]} | null {
  if (!publishesState(config) || msg.topic !== routineRunTopic(config)) return null;
  if (msg.retain === true) return {run: false, traces: [{event: "run-set", outcome: "ignored", reason: "retained-message", details: {}}]};
  if (typeof msg.payload === "string" && msg.payload.trim().toUpperCase() === RUN_PRESS) return {run: true, traces: []};
  return {run: false, traces: [refusal("run-set", "not-a-press", {warning: `${routineRunTopic(config)} takes ${RUN_PRESS}, not ${JSON.stringify(msg.payload)}: not run`,
    note: "set not a press"}, {payload: typeof msg.payload === "string" ? msg.payload : typeof msg.payload})]};
}
