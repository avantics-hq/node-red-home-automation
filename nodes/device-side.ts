"use strict";

// A device adapter's MQTT side, through its Broker (Node-RED's mqtt-broker
// node), required since 7.0 (deviceBroker): it subscribes to its device's
// topics and publishes on them itself (mqtt-broker-link.ts). Its output 1,
// once for an MQTT out node, stays quiet so no saved wire moves; a device
// message arriving on its input (an MQTT in still wired in) or a Status
// node's message is refused visibly, so nothing is doubled. Its own commands
// come back through its subscription, as through an MQTT in node before, so
// its echo handling is unchanged.

import {NO_BROKER_REQUIRED, STATUS_NODE_REFUSED, inputNotice} from "./input-notice";
import type {Node} from "node-red";
import type {TraceMetadata} from "../lib/bounded-trace";
import {objectField, type InputMessage, type Send} from "./adapter";
import {brokerLink, type BrokerNode} from "./mqtt-broker-link";

export interface DevicePublication {
  topic: string;
  payload: unknown;
  retain?: boolean;
}

export interface DeviceSide {
  broker: boolean;
  // Its publications, to the broker: always null, for its quiet output 1.
  publish(publications: readonly DevicePublication[]): Array<Record<string, unknown>> | null;
  // Whether a message is one it gets from the broker itself: refused, and
  // said.
  fromBroker(msg: InputMessage): boolean;
  // Subscribes to one more topic, as one learned after start (an ESPHome
  // device's discovered state topics).
  subscribe(topic: string): void;
}

// MQTT payloads as text: an object as JSON, as the broker node would.
function text(payload: unknown): string {
  if (payload === null || payload === undefined) return "";
  if (typeof payload === "string") return payload;
  if (typeof payload === "object") return JSON.stringify(payload);
  return String(payload);
}

export function deviceSide(
  node: Node,
  broker: BrokerNode,
  // Every topic of its device lies under this prefix (or is it): a message
  // on its input there is one it now gets from the broker.
  prefix: string,
  // What it subscribes to: its device's topics.
  subscriptions: string[],
  trace: TraceMetadata,
  // The node's own input handling, for a device message from the broker.
  handle: (msg: InputMessage, send: Send) => void,
  // On each connect, reconnects included: whatever it does at startup.
  onConnected?: () => void
): DeviceSide {
  const link = brokerLink(broker, node.id, (error) => node.error(error));
  const tell = inputNotice(node, trace);
  const subscribe = (topic: string) => {
    link.subscribe(topic, (message) => handle({topic: message.topic, payload: message.payload, retain: message.retain} as InputMessage, node.send.bind(node)));
  };
  for (const topic of subscriptions) subscribe(topic);
  if (onConnected) link.onConnected(onConnected);
  node.on("close", (removed: boolean, done: () => void) => link.close(removed, done));
  return {
    broker: true,
    subscribe,
    publish(publications) {
      for (const {topic, payload, retain} of publications) link.publish(topic, text(payload), {retain: retain === true});
      return null;
    },
    // With a Broker, the device's topics are the node's own, read from the
    // broker: a device message by wire (an MQTT in still wired in) isn't
    // acted on, as some aren't idempotent (a button press twice), and is
    // said. A flow sends the node's own messages (msg.light, msg.cover...).
    fromBroker(msg) {
      const status = objectField<{source?: unknown; text?: unknown}>(msg, "status");
      if (status && status.source && typeof status.source === "object") {
        tell("status-node", STATUS_NODE_REFUSED, "Status node not used", {status: String(status.text ?? "")});
        return true;
      }
      const device = typeof msg.topic === "string" && (msg.topic === prefix || msg.topic.startsWith(prefix + "/"));
      if (!device) return false;
      tell("device-topic-by-wire", `With a Broker set, this node reads ${prefix}/... itself: ${msg.topic} by wire was ignored. ` +
        "Remove the MQTT in node wired into it", "wired device topic ignored", {topic: msg.topic});
      return true;
    }
  };
}

// The Broker setting of an adapter: the mqtt-broker node, required.
export function deviceBroker(RED: {nodes: {getNode(id: string): unknown}}, value: unknown): BrokerNode {
  const id = typeof value === "string" ? value.trim() : "";
  // 7.0 (E1): a device node talks MQTT only through its Broker.
  if (!id) throw new Error(NO_BROKER_REQUIRED);
  const broker = RED.nodes.getNode(id) as BrokerNode | null;
  if (!broker) throw new Error("its MQTT broker node isn't in the flows: choose one");
  return broker;
}
