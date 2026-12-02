"use strict";

// A publishing node's MQTT side, either way it is set up:
// - with a Broker (Node-RED's mqtt-broker node), it publishes and reads its
//   set topics itself (home-assistant-discovery.ts over mqtt-broker-link.ts):
//   its publication output is quiet;
// - without one, as before 6.2: publications on its output, from the flows
//   start and its startup message (publishing-lifecycle.ts).
// The node calls startup and publish the same either way.
//
// A node's input is the flow's: the package's own messages (wiredForm).
// Its topics are its Broker's. A set topic sent by wire is still acted on in
// 6.x, either way, as every set action is idempotent (an MQTT in still wired
// in beside the Broker changes nothing by doubling it), but it is
// deprecated: said, naming the message to send. With a Broker, a Status
// node's message and a retained set message aren't acted on, and are said.

import type {Node, NodeAPI} from "node-red";
import {appendTrace, type TraceMetadata} from "../lib/bounded-trace";
import {objectField, type InputMessage, type Send} from "./adapter";
import {homeAssistantDiscovery} from "./home-assistant-discovery";
import {NO_BROKER, NO_BROKER_NOTE, STATUS_NODE_STARTUP, STATUS_NODE_STARTUP_WARNING, inputNotice, noBrokerWarning} from "./input-notice";
import {brokerLink, type BrokerNode} from "./mqtt-broker-link";
import {publishingLifecycle, type PublishingLifecycle, type PublishingNode} from "./publishing-lifecycle";

export interface PublishingSideParts extends PublishingNode {
  // Home Assistant's status topic while it announces entities, else null.
  statusTopic: string | null;
  // The topics it reads requests on (its set topics).
  setTopics: string[];
  // Its startup message. With a broker, each connect runs it through the
  // node's own input handling, as a Status node's "connected" did before:
  // its announcement, and whatever else its startup does.
  startupMessage: Record<string, unknown>;
  // The message a flow sends instead of a set topic, as the warning names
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
  // A wired message: handled, unless it's one the node doesn't act on (said);
  // a set topic sent by wire is handled, then said to be deprecated, so the
  // note stays on the status.
  input(msg: InputMessage, send: Send, handle: (msg: InputMessage, send: Send) => void): void;
  // onInput's startup option: none with a broker, which announces on each
  // connect instead of a Status node's.
  startupOption(message: Record<string, unknown>): {message: Record<string, unknown>; trace: TraceMetadata; reconnect?: (send: Send) => void} | undefined;
}

// The Broker setting: the mqtt-broker node, or null without one (as before
// 6.2). Only read while the node publishes.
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
  const deprecatedTopic = (msg: InputMessage) => tell("topic-by-wire",
    `${msg.topic} sent by wire is deprecated: send ${parts.wiredForm} instead. From 7.0, a node that talks MQTT requires a ` +
    "Broker and reads its topics only through it", "topic by wire is deprecated", {topic: msg.topic}, false);
  const handled = (msg: InputMessage, send: Send, handleInput: (msg: InputMessage, send: Send) => void) => {
    handleInput(msg, send);
    if (setTopic(msg)) deprecatedTopic(msg);
  };
  if (!broker) {
    const lifecycle = publishingLifecycle(RED, node, parts);
    // Publishing through its output, which 7.0 removes (D12): said once.
    // Whether it publishes: its own Publish setting, or, for a node that has
    // no choice (the theatre contract), whether it has topics at all.
    const owner = parts.possible?.owner as {publishState?: unknown; discovery?: unknown} | undefined;
    const publishes = owner ? owner.publishState === true || owner.discovery === true : parts.retainedTopics().length > 0;
    if (publishes) tell(NO_BROKER, noBrokerWarning("It publishes through its output"), NO_BROKER_NOTE, {}, false, true);
    return {
      ...lifecycle,
      broker: false,
      input: handled,
      // Without a broker, a Status node's "connected": the same rule as a
      // broker's connect, its first the start, a later one a reconnect.
      startupOption: (message) => ({message, trace,
        viaStatusNode: () => tell(STATUS_NODE_STARTUP, STATUS_NODE_STARTUP_WARNING, NO_BROKER_NOTE, {}, false),
        ...(parts.reconnect === "announce" ? {reconnect: (send: Send) => lifecycle.startup(send, parts.starting())} : {})})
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
      const status = objectField<{source?: unknown; text?: unknown}>(msg, "status");
      if (status && status.source && typeof status.source === "object") {
        tell("status-node", "A Status node wired into this node isn't needed with a Broker set: the node announces itself " +
          "whenever the broker connects. Remove it", "Status node not needed", {status: String(status.text ?? "")});
        return;
      }
      if (setTopic(msg) && msg.retain === true) {
        tell("retained-set", `${msg.topic}: a retained message was ignored, as it would replay on every reconnect`,
          "retained set ignored", {topic: msg.topic});
        return;
      }
      handled(msg, send, handleInput);
    },
    startupOption: () => undefined
  };
}
