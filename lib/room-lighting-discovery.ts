"use strict";

// The room controller's Home Assistant view: its availability, and a sensor
// for each light's control state (in-control, overridden or manual). With
// Home Assistant lights on, a light entity for each light and one for the
// whole room, on and off only, whose taps are requests to the room. Its
// circadian, sleep, wake and bed entities moved to the circadian lighting
// policy in 6.0 (circadian-publishing.ts).

import {DISCOVERY_ORIGIN, OFFLINE, ONLINE, discoveryDevice, discoveryEntity, type DiscoveryOwner} from "./ha-discovery";
import {homeTopic, type TopicPlace} from "./topic-names";

export interface DiscoveryMessage {
  topic: string;
  payload: unknown;
  retain: boolean;
}

// The one place a room topic is named: home/<area ID>/<name>.
export function roomTopic(place: TopicPlace, name: string): string {
  return homeTopic(place, name);
}

// The room's own availability, online or offline, for Home Assistant.
export function roomAvailabilityTopic(place: TopicPlace): string {
  return roomTopic(place, "lighting/availability");
}

export function roomAvailabilityMessage(place: TopicPlace, online: boolean): DiscoveryMessage {
  return {topic: roomAvailabilityTopic(place), payload: online ? ONLINE : OFFLINE, retain: true};
}

// A light's control state: in-control, overridden or manual.
export function roomControlTopic(place: TopicPlace, targetId: string): string {
  return roomTopic(place, "lighting/" + targetId + "/control");
}

// A light entity's state (ON or OFF) and set topics: a light's, or with no
// target, the whole room's.
export function roomLightTopic(place: TopicPlace, targetId: string | null, name: "state" | "set"): string {
  return roomTopic(place, "lighting/" + (targetId === null ? "" : targetId + "/") + name);
}

export interface RoomDiscoveryConfig extends DiscoveryOwner {
  // Its topics' root (settings.js homeAutomation.topicRoot).
  topicRoot: string;
  displayName: string;
}

function roomDevice(config: RoomDiscoveryConfig) {
  return {
    ...discoveryDevice(config, "lighting"),
    name: config.displayName + " Lighting Controller",
    manufacturer: "Node-RED",
    model: "Room lighting controller"
  };
}

// Each light's control state, as a sensor on the room's device.
export function roomDiscovery(config: RoomDiscoveryConfig, targetIds: string[]): DiscoveryMessage[] {
  return targetIds.map((id) => {
    const ids = discoveryEntity(config, "sensor", id + "_control");
    return {
      topic: ids.topic,
      payload: {
        name: config.displayName + " " + id + " control",
        unique_id: ids.uniqueId,
        default_entity_id: ids.defaultEntityId,
        icon: "mdi:account-lock-outline",
        state_topic: roomControlTopic(config, id),
        value_template: "{{ value_json.state }}",
        json_attributes_topic: roomControlTopic(config, id),
        json_attributes_template: "{{ {'owner': value_json.owner, 'available': value_json.available} | tojson }}",
        entity_category: "diagnostic",
        availability_topic: roomAvailabilityTopic(config),
        device: roomDevice(config),
        origin: DISCOVERY_ORIGIN
      },
      retain: true
    };
  });
}

// The light entities: one for each light, then the room's. On and off only,
// in Home Assistant's default schema (payloads ON and OFF). A light's
// control state is its attributes, from its control topic.
export function roomLightDiscovery(config: RoomDiscoveryConfig, targetIds: string[]): DiscoveryMessage[] {
  const entity = (targetId: string | null) => {
    const ids = discoveryEntity(config, "light", targetId === null ? "lights" : targetId + "_light");
    return {
      topic: ids.topic,
      payload: {
        name: config.displayName + (targetId === null ? " lights" : " " + targetId + " light"),
        unique_id: ids.uniqueId,
        default_entity_id: ids.defaultEntityId,
        command_topic: roomLightTopic(config, targetId, "set"),
        state_topic: roomLightTopic(config, targetId, "state"),
        ...(targetId === null ? {} : {
          json_attributes_topic: roomControlTopic(config, targetId),
          json_attributes_template: "{{ {'control': value_json.state, 'owner': value_json.owner} | tojson }}"
        }),
        availability_topic: roomAvailabilityTopic(config),
        device: roomDevice(config),
        origin: DISCOVERY_ORIGIN
      },
      retain: true
    };
  };
  return [...targetIds.map(entity), entity(null)];
}
