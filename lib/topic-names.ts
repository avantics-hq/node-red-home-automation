"use strict";

// How areas and names become parts of MQTT topics and IDs. Shared by every
// node that publishes, whether or not Home Assistant reads what it publishes.

// A lowercase identifier: safe in MQTT topics, unique IDs and entity IDs.
export const IDENTIFIER = /^[a-z][a-z0-9_-]*$/;

// The form of an area used in topics, unique IDs, object IDs and device
// identifiers: lowercase, each run of characters other than letters, digits,
// "_" and "-" as one "_", with no "_" or "-" at either end. "Living Room"
// becomes "living_room", and an area that is already an identifier, such as
// "living-room", stays as it is. The area as typed is kept for names shown
// to people.
export function areaId(area: string): string {
  return area.toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^[_-]+|[_-]+$/g, "");
}

// The root of every <root>/<area ID>/... topic: "home" unless Node-RED's
// settings.js sets homeAutomation.topicRoot (one per Node-RED instance, so
// two instances on one broker, or an existing topic scheme, can each have
// their own). Each publishing node reads it (nodes/topic-root.ts) and passes
// it in its config: these functions depend on their inputs only.
export const DEFAULT_TOPIC_ROOT = "home";

// A topic root: one or more levels, with no wildcards and no empty level.
export function topicRootSetting(value: unknown): string {
  if (value === undefined || value === null || value === "") return DEFAULT_TOPIC_ROOT;
  const root = String(value).trim();
  if (!root || /[+#]/.test(root) || root.split("/").some((level) => level === "")) {
    throw new Error(`homeAutomation.topicRoot must be MQTT topic levels with no + or # and no empty level, such as "home" or "site-a/house": got ${JSON.stringify(value)}`);
  }
  return root;
}

// Where a node publishes: its topic root and its area (or, for the house
// schedule, its name).
export interface TopicPlace {
  topicRoot: string;
  area: string;
}

// The one place a <root>/<area ID>/... topic is named, for every node that
// publishes under its area: the rest of the path follows as given.
export function homeTopic(place: TopicPlace, ...path: string[]): string {
  return [place.topicRoot, areaId(place.area), ...path].join("/");
}

// The area of a node that publishes under it, as typed. `needed` says
// whether this node's publishing needs one at all.
export function publishingArea(area: string, needed: boolean): string {
  if (!area && needed) throw new Error("area is required");
  if (area && !areaId(area)) throw new Error("area must contain a letter or digit");
  return area;
}

// A request ID a caller gives: a letter or digit, then up to 127 more of
// letters, digits and . _ : -. Safe in topics and logs.
export const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
