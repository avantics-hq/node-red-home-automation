"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {refusal, type TraceEntry} from "../lib/bounded-trace";
import {ID_SCHEMES, discoveryPrefixSetting} from "../lib/ha-discovery";
import {publishingChoice} from "../lib/home-assistant-setting";
import {publishesState} from "../lib/publishing-node";
import {normaliseRoutineConfig, routineMessages, routineRunId, type RoutineConfig} from "../lib/routine";
import {
  routineInbound,
  routineRetainedTopics,
  routineRunOutputs,
  routineRunTopic,
  routineStartingOutputs,
  routineStoppingOutputs,
  type RoutinePublishingConfig,
  type RoutineRun
} from "../lib/routine-publishing";
import {optionalChoiceSetting} from "../lib/settings";
import {publishingArea} from "../lib/topic-names";
import {invalidConfig, objectField, onInput, optionalArea, runReducer, type InputMessage, type Send} from "./adapter";
import type {BrokerNode} from "./mqtt-broker-link";
import {brokerSetting, publishingSide} from "./publishing-side";
import {topicRoot} from "./topic-root";

interface RoutineNodeConfig extends NodeDef {
  targets?: unknown;
  requests?: unknown;
  area?: string;
  // Publish: off, state or discovery.
  homeAssistant?: string | null;
  broker?: string;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

const clock = (at: Date) => `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

const registerRoutine: NodeInitializer = (RED) => {
  function HomeRoutine(this: Node, config: RoutineNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    // Runs started here are numbered, for their IDs.
    let runs = 0;

    let routine: RoutineConfig;
    let publishing: RoutinePublishingConfig;
    let area: string;
    let broker: BrokerNode | null;
    try {
      routine = normaliseRoutineConfig(config);
      area = optionalArea(config);
      const publish = publishingChoice(config);
      if (publish.needsArea) publishingArea(area, true);
      broker = brokerSetting(RED, config.broker, publish.publishState);
      publishing = {
        topicRoot: topicRoot(RED),
        area,
        name: routine.name,
        publishState: publish.publishState,
        discovery: publish.discovery,
        discoveryPrefix: discoveryPrefixSetting(config.discoveryPrefix),
        nodeId: node.id,
        idScheme: optionalChoiceSetting(config.idScheme, "ID scheme", ID_SCHEMES) ?? "node"
      };
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area, component: "routine"};
    const traced = (traces: TraceEntry[]) => runReducer(node, trace, (state: unknown) => ({state, traces}));

    // Its Run button and Last run, available once it can be (with a broker,
    // on each connect), offline as it stops, nothing left behind when
    // deleted. It has no startup of its own: every connect only announces.
    const lifecycle = publishingSide(RED, node, broker, {
      retainedTopics: () => routineRetainedTopics(publishing),
      possible: {owner: publishing, topics: () => publishesState(publishing) ? routineRetainedTopics({...publishing, discovery: true}) : []},
      starting: () => routineStartingOutputs(publishing),
      stopping: () => routineStoppingOutputs(publishing),
      startupMessage: {},
      statusTopic: publishing.discovery ? publishing.discoveryPrefix + "/status" : null,
      reconnect: "announce",
      connect: "announce",
      // What a flow sends instead of its run topic.
      wiredForm: "any message",
      setTopics: publishesState(publishing) ? [routineRunTopic(publishing)] : []
    }, trace, (msg, send) => handle(msg, send));
    node.status({fill: "grey", shape: "ring", text: `${routine.requests.length} requests`});

    // Every request once, at once, in list order, each on its target's
    // output; then Last run and the status. Nothing is kept or awaited.
    function run(runId: string, from: RoutineRun["from"], send: Send) {
      const at = new Date();
      const messages = routineMessages(routine, runId);
      for (const {port, msg} of messages) {
        const envelope: Array<Record<string, unknown> | null> = routine.targets.map(() => null);
        envelope[port] = msg;
        send(envelope as Parameters<Send>[0]);
      }
      traced([{event: "run", outcome: "sent", reason: null, details: {runId, from, sent: messages.length}}]);
      lifecycle.publish(send, routineRunOutputs(publishing, {runId, at: at.toISOString(), from, sent: messages.length}));
      node.status({fill: "green", shape: "dot", text: `ran ${clock(at)} · ${messages.length} sent`});
    }

    function handle(msg: InputMessage, send: Send) {
      // Home Assistant's Run button, on its run topic.
      const inbound = routineInbound(msg, publishing);
      if (inbound?.run) {
        run(`ha-${Date.now()}-${++runs}`, "home-assistant", send);
        return;
      }
      if (inbound) {
        traced(inbound.traces);
        return;
      }
      // Any other message runs it, under the caller's ID if it gives one.
      const given = objectField<{requestId?: unknown}>(msg, "routine")?.requestId;
      const runId = routineRunId(routine, given, (prefix) => `${prefix}-${Date.now()}-${++runs}`);
      if (runId) {
        run(runId, "flow", send);
        return;
      }
      const shown = typeof given === "string" ? given.slice(0, 64) : typeof given;
      traced([refusal("run", "invalid-request-id", {
        warning: `msg.routine.requestId ${JSON.stringify(shown)} can't name this routine's requests: a letter or digit, then letters, digits, ".", "_", ":" or "-", ` +
          `with room for ".${routine.requests.length}" within 128 characters; not run`,
        note: "request ID not valid"}, {requestId: shown})]);
    }
    onInput(node, (msg, send) => {
      // With a broker, its run topic comes from the broker: an MQTT in or a
      // Status node wired in changes nothing.
      lifecycle.input(msg, send, handle);
    });
  }

  RED.nodes.registerType("home-routine", HomeRoutine);
};

export = registerRoutine;
