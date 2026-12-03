"use strict";

// A publishing node's MQTT side. Since 7.0 it publishes and reads its set
// topics only through its Broker (Node-RED's mqtt-broker node:
// home-assistant-discovery.ts over mqtt-broker-link.ts); a node set to
// publish without one is an invalid configuration (brokerSetting), and with
// Publish off it talks no MQTT at all. Its publication output stays where it
// was, quiet, so no saved wire moves (removed in a later major).
//
// A node's input is the flow's: the package's own messages (wiredForm). A
// set topic sent by wire, a Status node's message, and a retained set
// message are refused visibly: a warning once per deploy and a note on the
// status, naming what to do instead.

import type {Node, NodeAPI} from "node-red";
import {appendTrace, type TraceMetadata} from "../lib/bounded-trace";
import {objectField, type InputMessage, type Send} from "./adapter";
import {homeAssistantDiscovery} from "./home-assistant-discovery";
import {NOT_PUBLISHING, NOT_PUBLISHING_NOTE, NOT_PUBLISHING_WARNING, STATUS_NODE_REFUSED, inputNotice} from "./input-notice";
import {brokerLink, type BrokerNode} from "./mqtt-broker-link";
import type {PublishingLifecycle, PublishingNode} from "./publishing-lifecycle";

export interface PublishingSideParts extends PublishingNode {
  // Home Assistant's status topic while it announces entities, else null.
  statusTopic: string | null;
  // The topics it reads requests on (its set topics).
  setTopics: string[];
  // Its startup message: each connect of its Broker runs it through the
  // node's own input handling (its announcement, and whatever else its
  // startup does). A Status node's "connected" no longer does (7.0).
  startupMessage: Record<string, unknown>;
  // The message a flow sends instead of a set topic, as the refusal names
  // it, such as 'msg.scene = {kind: "start"} or {kind: "end"}'.
  wiredForm: string;
  // What a broker reconnect runs, after the first connect (the node's real
  // start, which runs its startup message): "startup" again, for a node
  // whose startup only refreshes (asks its lights, republishes, restyles);
  // "announce" for one whose startup would abandon work in flight (a move,
  // a volume change), which only republishes its current state and
  // discovery, as when Home Assistant restarts.
  reconnect: "startup" | "announce";
  // "announce" for a node whose own work runs as the flows start (its
  // style, a scene's renewal), so it never waits on MQTT: with a broker,
  // every connect, its first included, only clears and announces, and
  // reconnect isn't used (#287).
  connect?: "announce";
}

export interface PublishingSide extends PublishingLifecycle {
  broker: boolean;
  // A wired message: handled, unless it's one the node doesn't act on: a
  // set topic or a Status node's message, refused and said.
  input(msg: InputMessage, send: Send, handle: (msg: InputMessage, send: Send) => void): void;
}

// The Broker setting: the mqtt-broker node while the node publishes; null
// while it doesn't, or has none (7.0, E1: it then runs without publishing,
// and publishingSide says so).
export function brokerSetting(RED: NodeAPI, value: unknown, publishing: boolean): BrokerNode | null {
  const id = typeof value === "string" ? value.trim() : "";
  if (!publishing || !id) return null;
  const broker = RED.nodes.getNode(id) as unknown as BrokerNode | null;
  if (!broker) throw new Error("its MQTT broker node isn't in the flows: choose one, or set Publish to Don't publish");
  return broker;
}

export function publishingSide(
  RED: NodeAPI,
  node: Node,
  broker: BrokerNode | null,
  parts: PublishingSideParts,
  trace: TraceMetadata,
  // The node's own input handling: a message on one of its set topics from
  // the broker, as if from an MQTT in node, and its startup message on each
  // connect.
  handle: (msg: InputMessage, send: Send) => void
): PublishingSide {
  const tell = inputNotice(node, trace);
  const setTopic = (msg: InputMessage) => typeof msg.topic === "string" && parts.setTopics.includes(msg.topic);
  // What it refuses by wire, with a Broker or without: said, never acted on.
  const refused = (msg: InputMessage): boolean => {
    const status = objectField<{source?: unknown; text?: unknown}>(msg, "status");
    if (status && status.source && typeof status.source === "object") {
      tell("status-node", STATUS_NODE_REFUSED, "Status node not used", {status: String(status.text ?? "")});
      return true;
    }
    if (setTopic(msg)) {
      tell("topic-by-wire", `${msg.topic} sent by wire isn't acted on since 7.0: send ${parts.wiredForm} instead, or let ` +
        "its Broker read the topic. Remove the MQTT in node wired into it", "topic by wire not used", {topic: msg.topic});
      return true;
    }
    return false;
  };
  if (!broker) {
    // No MQTT: Publish off, or on with no Broker (E1), which is said once
    // and noted on its status. Whether it publishes: its own Publish
    // setting, or, for a node that has no choice (the theatre contract),
    // whether it has topics at all.
    const owner = parts.possible?.owner as {publishState?: unknown; discovery?: unknown} | undefined;
    const publishes = owner ? owner.publishState === true || owner.discovery === true : parts.retainedTopics().length > 0;
    if (publishes) tell(NOT_PUBLISHING, NOT_PUBLISHING_WARNING, NOT_PUBLISHING_NOTE, {}, false, true);
    return {
      startup() {},
      publish() {},
      broker: false,
      input(msg, send, handleInput) {
        if (!refused(msg)) handleInput(msg, send);
      }
    };
  }
  // The first connect is the node's real start; later ones are reconnects.
  let started = false;
  const homeAssistant = homeAssistantDiscovery(RED, node, brokerLink(broker, node.id, (error) => node.error(error)), {
    retainedTopics: parts.retainedTopics,
    possible: parts.possible,
    announcement: parts.starting,
    stopping: parts.stopping,
    statusTopic: parts.statusTopic,
    setTopics: parts.setTopics,
    onSet: (message) => handle({topic: message.topic, payload: message.payload, retain: false} as InputMessage, node.send.bind(node)),
    // Without onConnected, every connect only clears and announces.
    onConnected: parts.connect === "announce" ? undefined : () => {
      if (started && parts.reconnect === "announce") {
        homeAssistant.publish(parts.starting());
        appendTrace(node.context(), trace, [{event: "broker", outcome: "reconnected", reason: "announced", details: {}}]);
        return;
      }
      started = true;
      handle(structuredClone(parts.startupMessage) as InputMessage, node.send.bind(node));
    }
  }, trace);
  return {
    broker: true,
    startup(_send, announce = []) {
      homeAssistant.publish(announce);
    },
    publish(_send, publications) {
      homeAssistant.publish(publications);
    },
    input(msg, send, handleInput) {
      if (!refused(msg)) handleInput(msg, send);
    }
  };
}
