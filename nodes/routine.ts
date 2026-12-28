"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {refusal, type TraceEntry} from "../lib/bounded-trace";
import {ID_SCHEMES, discoveryPrefixSetting} from "../lib/ha-discovery";
import {publishingChoice} from "../lib/home-assistant-setting";
import {publishesState} from "../lib/publishing-node";
import {RUN_ID_MAX, nestedRunId, normaliseRoutineConfig, parentRun, routineRunId, type RoutineConfig, type RunChain} from "../lib/routine";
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
  area?: string;
  // Publish: off, state or discovery.
  homeAssistant?: string | null;
  broker?: string;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

const clock = (at: Date) => `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

// Every routine's nested runs, numbered in one count, so no two nested runs
// since Node-RED started share an ID.
let nestedRuns = 0;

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

    // A run: the message passed on, named for the run (and, nested, where it
    // sits), then Last run and the status. What follows it on the wires is
    // the run's to do.
    function run(runId: string, chain: RunChain | null, from: RoutineRun["from"], msg: InputMessage, send: Send) {
      const at = new Date();
      msg.routine = {name: routine.name, runId, ...chain};
      send(msg);
      traced([{event: "run", outcome: "started", reason: null, details: {runId, from, ...chain}}]);
      lifecycle.publish(send, routineRunOutputs(publishing, {runId, at: at.toISOString(), from, ...chain}));
      node.status({fill: "green", shape: "dot", text: `ran ${clock(at)} · ${chain ? `level ${chain.depth} · ` : ""}${runId}`});
    }

    function handle(msg: InputMessage, send: Send) {
      // Home Assistant's Run button, on its run topic: a message of its own.
      const inbound = routineInbound(msg, publishing);
      if (inbound?.run) {
        run(`ha-${Date.now()}-${++runs}`, null, "home-assistant", {}, send);
        return;
      }
      if (inbound) {
        traced(inbound.traces);
        return;
      }
      // A message from an earlier routine's run starts a run nested in it.
      const caller = objectField<{runId?: unknown; rootRunId?: unknown; depth?: unknown; requestId?: unknown}>(msg, "routine");
      const parent = parentRun(caller);
      if (parent === "invalid") {
        const shown = typeof caller!.runId === "string" ? caller!.runId.slice(0, 64) : typeof caller!.runId;
        traced([refusal("run", "invalid-parent-run", {
          warning: `msg.routine.runId ${JSON.stringify(shown)} can't start a nested run: a letter or digit, then letters, digits, ".", "_", ":" or "-", ` +
            `its first run's ID at most ${RUN_ID_MAX} characters; not run`,
          note: "parent run not valid"}, {runId: shown})]);
        return;
      }
      if (parent) {
        const {path, ...chain} = parent;
        run(nestedRunId(parent, ++nestedRuns), {...chain, depth: chain.depth + 1}, "flow", msg, send);
        return;
      }
      // Any other message runs it, under the caller's ID if it gives one.
      const given = caller?.requestId;
      const runId = routineRunId(routine, given, (prefix) => `${prefix}-${Date.now()}-${++runs}`);
      if (runId) {
        run(runId, null, "flow", msg, send);
        return;
      }
      const shown = typeof given === "string" ? given.slice(0, 64) : typeof given;
      traced([refusal("run", "invalid-request-id", {
        warning: `msg.routine.requestId ${JSON.stringify(shown)} can't name this routine's runs: a letter or digit, then letters, digits, ".", "_", ":" or "-", ` +
          `at most ${RUN_ID_MAX} characters, so each request's name fits after it; not run`,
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
