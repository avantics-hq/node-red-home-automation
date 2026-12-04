"use strict";

// The home location: a config node, as Node-RED shares a broker between the
// nodes that use it. Nodes that need the sun (adaptive covers, and later
// cards) reference it; it has no wires. Node-RED starts it before the nodes
// that use it, and restarts them when it changes.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {sunDay, sunPosition, type Place, type SunDay, type SunPosition} from "../lib/sun-position";
import {invalidConfig} from "./adapter";

interface HomeLocationConfig extends NodeDef {
  latitude?: number | string;
  longitude?: number | string;
}

// What a node that uses the location reads from it.
export interface HomeLocation {
  place(): Place;
  // The sun now, or at an instant (UTC milliseconds).
  sun(at?: number): SunPosition;
  // Sunrise, solar noon and sunset on a calendar date, in UTC.
  day(date: {year: number; month: number; day: number}): SunDay;
}

// A coordinate in degrees, within its range; required, as no place is a
// sensible default.
function coordinate(value: unknown, label: string, limit: number): number {
  const text = String(value ?? "").trim();
  const number = text === "" ? Number.NaN : Number(text);
  if (!Number.isFinite(number) || Math.abs(number) > limit) {
    throw new Error(`${label} must be a number from -${limit} to ${limit} degrees`);
  }
  return number;
}

const registerHomeLocation: NodeInitializer = (RED) => {
  function HomeLocationNode(this: Node & Partial<HomeLocation>, config: HomeLocationConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let place: Place;
    try {
      place = {latitude: coordinate(config.latitude, "latitude", 90), longitude: coordinate(config.longitude, "longitude", 180)};
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const shared: HomeLocation = {
      place: () => ({...place}),
      sun: (at = Date.now()) => sunPosition(place, at),
      day: (date) => sunDay(place, date)
    };
    Object.assign(node, shared);
  }

  RED.nodes.registerType("home-location", HomeLocationNode);
};

export = registerHomeLocation;
