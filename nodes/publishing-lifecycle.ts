"use strict";

// What every node that publishes retained MQTT state says about what it
// publishes, so its Broker side (home-assistant-discovery.ts) can clear
// what it no longer publishes, announce it, and go offline or clear it all
// as it stops. Until 7.0 it also published through the node's output.

import type {DiscoveryOwner} from "../lib/ha-discovery";
import type {Send} from "./adapter";

interface RetainedPublication {
  topic: string;
  payload: unknown;
  retain: boolean;
}

export interface PublishingNode {
  // Every retained topic the node publishes with its current settings.
  retainedTopics(): string[];
  // What it could publish with its publishing switched on, to clear what it
  // no longer publishes without needing a record of what it published
  // before. Only the discovery topics named after this node itself are used
  // (see ownDiscoveryTopics), so the clear never touches another node's
  // topics: none under the area scheme.
  possible?: {owner: DiscoveryOwner; topics(): string[]};
  // What it publishes once the flows have started, and as it stops.
  starting(): RetainedPublication[];
  stopping(): RetainedPublication[];
}

export interface PublishingLifecycle {
  // At a startup message: the clears, then anything else to announce.
  startup(send: Send, announce?: RetainedPublication[]): void;
  // Any other publications, such as a state change, on the publishing output.
  publish(send: Send, publications: RetainedPublication[]): void;
}
