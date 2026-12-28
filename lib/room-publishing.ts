"use strict";

// The room's MQTT and Home Assistant side, as the theatre state contract is
// for the theatre: it turns the room controller's decisions into the
// retained topics other systems read. The room controller itself only
// decides about lights. Its circadian, sleep, wake and bed entities and set
// topics moved to the circadian lighting policy in 6.0.

import {DEFAULT_DISCOVERY_PREFIX, type IdScheme} from "./ha-discovery";
import type {TraceEntry} from "./bounded-trace";
import {
  createRoomState,
  transitionRoom,
  type LightingEvent,
  type RoomConfig,
  type RoomMessage,
  type RoomOutput,
  type RoomState
} from "./room-controller";
import {
  roomAvailabilityMessage,
  roomAvailabilityTopic,
  roomControlTopic,
  roomDiscovery,
  roomLightDiscovery,
  roomLightTopic,
  type RoomDiscoveryConfig
} from "./room-lighting-discovery";
import {areaId} from "./topic-names";

type PublishSettings = {topicRoot: string; area: string; publishState?: boolean; discovery?: boolean};

// What the room's publishing needs beyond the controller's own settings: the
// Node-RED node it runs in and how it names its Home Assistant device and
// entity. Absent means the area scheme every room used before node IDs.
export interface RoomPublishingConfig {
  // Its topics' root (settings.js homeAutomation.topicRoot).
  topicRoot: string;
  nodeId?: string;
  idScheme?: IdScheme;
  // Where Home Assistant listens for discovery. Absent means its default.
  discoveryPrefix?: string;
  // Publish each light's control state over MQTT, and its Home Assistant
  // discovery (which needs the state). Both are named after the area. Unset
  // means on, as before these settings existed.
  publishState?: boolean;
  discovery?: boolean;
  // A light entity for each light and one for the room, whose taps are
  // requests to the room: with its state published. Unset means off.
  lightEntities?: boolean;
}

type PublishingRoomConfig = RoomConfig & RoomPublishingConfig;

function targetIds(config: RoomConfig): string[] {
  return config.targets.map((target) => target.id);
}

function discoveryConfig(config: PublishingRoomConfig): RoomDiscoveryConfig {
  return {...config, discoveryPrefix: config.discoveryPrefix ?? DEFAULT_DISCOVERY_PREFIX};
}

// Every retained topic the room publishes, for clearing those it no longer
// does after a change. The discovery entries count whenever the room has an
// area, as they are published or cleared at each start.
export function roomRetainedTopics(config: PublishingRoomConfig): string[] {
  const topics = areaId(config.area) ? allDiscovery(config).map(({topic}) => topic) : [];
  if (roomPublishesState(config)) {
    topics.push(roomAvailabilityTopic(config));
    topics.push(...config.targets.map((target) => roomControlTopic(config, target.id)));
  }
  if (roomPublishesLights(config)) topics.push(...lightStateTopics(config));
  return topics;
}

// Whether it has light entities: with its state published and the setting on.
export function roomPublishesLights(config: PublishSettings & {lightEntities?: boolean}): boolean {
  return roomPublishesState(config) && config.lightEntities === true;
}

function lightStateTopics(config: PublishingRoomConfig): string[] {
  return [...config.targets.map((target) => roomLightTopic(config, target.id, "state")), roomLightTopic(config, null, "state")];
}

// The set topics its light entities send on, while it has them.
export function roomLightSetTopics(config: PublishingRoomConfig): string[] {
  return roomPublishesLights(config)
    ? [...config.targets.map((target) => roomLightTopic(config, target.id, "set")), roomLightTopic(config, null, "set")]
    : [];
}

// Its control sensors, then its light entities.
function allDiscovery(config: PublishingRoomConfig) {
  return [...roomDiscovery(discoveryConfig(config), targetIds(config)), ...roomLightDiscovery(discoveryConfig(config), targetIds(config))];
}

// A tap on a light entity: ON or OFF on a light's set topic, or the room's,
// as a person's intent (as a wall switch sends) for that light or all of
// them. Anything else: not used, with why.
export function roomLightRequest(config: PublishingRoomConfig, topic: string, payload: string, requestId: string):
  {event: LightingEvent} | {traces: TraceEntry[]} {
  const state = payload.trim().toUpperCase();
  const target = topic === roomLightTopic(config, null, "set")
    ? null
    : config.targets.find((entry) => roomLightTopic(config, entry.id, "set") === topic)?.id;
  if (target === undefined || (state !== "ON" && state !== "OFF")) {
    return {traces: [{event: "set", outcome: "ignored", reason: target === undefined ? "unknown-set-topic" : "not-on-or-off",
      details: {topic, payload: payload.slice(0, 64)}}]};
  }
  return {event: {kind: "intent", state, person: true, source: "home-assistant", requestId, ...(target === null ? {} : {targets: [target]})}};
}

// Whether the room publishes its control states and availability under its
// area, and their discovery.
export function roomPublishesState(config: PublishSettings): boolean {
  return config.area !== "" && config.publishState !== false;
}

export function roomPublishesDiscovery(config: PublishSettings): boolean {
  return roomPublishesState(config) && config.discovery !== false;
}

// The circadian, sleep, wake and bed entities the room published before
// 6.0, cleared at every start: the circadian lighting policy publishes its
// own, and no 6.0 node publishes these, so clearing them is always safe.
// Each light's control sensor, or with discovery switched off, empty
// retained entries that remove them; the same for its light entities, also
// removed while Home Assistant lights are off, so switching them off removes
// them with nothing recorded (a redeploy without a context store).
function roomDiscoveryOutputs(config: PublishingRoomConfig): RoomOutput[] {
  if (areaId(config.area) === "") return [];
  const clear = (entry: RoomOutput): RoomOutput => ({topic: entry.topic, payload: "", retain: true});
  const lights = roomPublishesDiscovery(config) && roomPublishesLights(config);
  return [
    ...roomDiscovery(discoveryConfig(config), targetIds(config)).map((entry) => (roomPublishesDiscovery(config) ? entry : clear(entry))),
    ...roomLightDiscovery(discoveryConfig(config), targetIds(config)).map((entry) => (lights ? entry : clear(entry)))
  ];
}

// What the room publishes as the flows start and as it stops: its old
// circadian entries cleared, then with discovery on, its entries, and when it
// publishes at all, its availability, so Home Assistant shows its entities as
// available only while it runs. Removing its entries when discovery is off
// waits for the startup message: under the area scheme, another room could
// publish them.
export function roomStartingOutputs(config: PublishingRoomConfig): RoomOutput[] {
  const entries = roomPublishesDiscovery(config) ? roomDiscoveryOutputs(config) : [];
  return [...entries, ...(roomPublishesState(config) ? [roomAvailabilityMessage(config, true)] : [])];
}

// At the startup message: as at the flows start, and with discovery off,
// its entries removed.
function roomStartupOutputs(config: PublishingRoomConfig): RoomOutput[] {
  return [...roomDiscoveryOutputs(config), ...(roomPublishesState(config) ? [roomAvailabilityMessage(config, true)] : [])];
}

// Everything the room announces when its broker connects, or Home
// Assistant comes back: as at the startup message, then every light's
// control state, so Home Assistant has all of it again.
export function roomAnnouncement(config: PublishingRoomConfig, saved: Partial<RoomState> | undefined): RoomOutput[] {
  const state = createRoomState(config, saved);
  return [
    ...roomStartupOutputs(config),
    ...(roomPublishesState(config) ? config.targets.map((target) => controlMessage(config, state, target.id)) : []),
    ...lightStates(config, state, null)
  ];
}

// Its light entities' states: each light ON or OFF as it last reported, and
// the room ON while any is on. All of them, or (with `before`) those that
// changed; a light it has no reading for has none.
function lightStates(config: PublishingRoomConfig, state: RoomState, before: RoomState | null): RoomOutput[] {
  if (!roomPublishesLights(config)) return [];
  const on = (from: RoomState, id: string) => from.observed[id]?.on;
  const room = (from: RoomState) => {
    const known = config.targets.map((target) => on(from, target.id)).filter((value) => value !== undefined);
    return known.length ? known.some(Boolean) : undefined;
  };
  const message = (targetId: string | null, value: boolean | undefined, was: boolean | undefined): RoomOutput[] =>
    value === undefined || (before && value === was) ? [] : [{topic: roomLightTopic(config, targetId, "state"), payload: value ? "ON" : "OFF", retain: true}];
  return [
    ...config.targets.flatMap((target) => message(target.id, on(state, target.id), before ? on(before, target.id) : undefined)),
    ...message(null, room(state), before ? room(before) : undefined)
  ];
}

export function roomStoppingOutputs(config: PublishSettings): RoomOutput[] {
  return roomPublishesState(config) ? [roomAvailabilityMessage(config, false)] : [];
}

// A light's retained control state: in-control, overridden or manual.
function controlMessage(config: PublishingRoomConfig, state: RoomState, targetId: string): RoomOutput {
  const entry = state.control[targetId];
  const available = state.available[targetId];
  return {
    topic: roomControlTopic(config, targetId),
    // Its availability once its adapter has reported it: shown, never acted on.
    payload: {state: entry?.state ?? "in-control", owner: entry?.state === "overridden" ? entry.owner : null,
      ...(available !== undefined ? {available} : {})},
    retain: true
  };
}

// The room's transition with its MQTT side. At startup, the discovery
// entries (or their removal) and availability come first and every light's
// control state last; any light whose control state changed has it
// published after the commands.
export function publishRoom(
  saved: Partial<RoomState> | undefined,
  msg: RoomMessage,
  config: PublishingRoomConfig,
  now?: Date | string | number
) {
  const result = transitionRoom(saved, msg, config, now);
  const kind = msg.lighting?.kind;
  const publishes = roomPublishesState(config);
  const before: RoomOutput[] = kind === "startup" ? roomStartupOutputs(config) : [];
  const controls = publishes
    ? config.targets
      .filter((target) => kind === "startup" || result.controlChanged.includes(target.id))
      .map((target) => controlMessage(config, result.state, target.id))
    : [];
  const lights = roomPublishesLights(config) ? lightStates(config, result.state, kind === "startup" ? null : createRoomState(config, saved)) : [];
  return {
    ...result,
    outputs: [...before, ...result.outputs, ...controls, ...lights]
  };
}
