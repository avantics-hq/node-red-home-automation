"use strict";

// The heating and hot water nodes' shared wiring: each follows one channel
// of a zigbee2mqtt heating node (msg.heating), passes its readings on, shows
// them on its status, and, with a Broker, gives Home Assistant when it last
// reported and whether its reporting is a problem. Read-only: neither ever
// writes to the receiver. Each node says only what differs (heating.ts,
// hot-water.ts).

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {ID_SCHEMES, discoveryPrefixSetting} from "../lib/ha-discovery";
import {
  heatingRetainedTopics,
  heatingStartingOutputs,
  heatingStateOutputs,
  heatingStoppingOutputs,
  reportingProblem,
  transitionChannelReport,
  type ChannelReport,
  type HeatingInput,
  type HeatingPublishingConfig
} from "../lib/heating-reporting";
import {publishingChoice} from "../lib/home-assistant-setting";
import {publishesState} from "../lib/publishing-node";
import {optionalChoiceSetting} from "../lib/settings";
import {publishingArea} from "../lib/topic-names";
import {formatClock} from "../lib/wall-clock";
import type {HeatingChannel} from "../lib/z2m-heating";
import {invalidConfig, objectField, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {inputNotice} from "./input-notice";
import {brokerSetting, publishingSide} from "./publishing-side";
import {topicRoot} from "./topic-root";

export interface ChannelNodeSpec {
  type: string;
  channel: HeatingChannel;
  // Its name in topics and its Home Assistant device's label.
  name: HeatingPublishingConfig["name"];
  label: string;
  // The reading's fields it keeps and passes on.
  fields: readonly string[];
  // Its status for a reading (offline and waiting are shared).
  status(reading: Record<string, unknown>): string;
}

interface ChannelNodeConfig extends NodeDef {
  area?: string;
  homeAssistant?: string | null;
  broker?: string;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

const clock = (iso: string) => {
  const at = new Date(iso);
  return formatClock(at.getHours() * 60 + at.getMinutes());
};

export function channelNode(spec: ChannelNodeSpec): NodeInitializer {
  return (RED) => {
    function ChannelNode(this: Node, config: ChannelNodeConfig) {
      RED.nodes.createNode(this, config);
      const node = this;
      let publishing: HeatingPublishingConfig;
      let broker: ReturnType<typeof brokerSetting>;
      const area = typeof config.area === "string" ? config.area.trim() : "";
      try {
        const publish = publishingChoice(config, {publishState: false, discovery: false});
        if (publish.needsArea) publishingArea(area, true);
        broker = brokerSetting(RED, config.broker, publish.publishState);
        publishing = {
          topicRoot: topicRoot(RED),
          area,
          name: spec.name,
          label: spec.label,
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
      const trace = {area, component: spec.name};
      const tell = inputNotice(node, trace);
      node.status({fill: "grey", shape: "ring", text: "waiting for a reading"});
      const saved = () => (node.context().get("state") as Partial<ChannelReport> | undefined) ?? {};
      const asReport = (state: Partial<ChannelReport>): ChannelReport => ({reading: state.reading ?? null, online: state.online ?? null, lastReportedAt: state.lastReportedAt ?? null});

      // Its two entities, through its Broker: announced on each connect from its context.
      const lifecycle = publishingSide(RED, node, broker, {
        retainedTopics: () => heatingRetainedTopics(publishing),
        possible: {owner: publishing, topics: () => publishesState(publishing) ? heatingRetainedTopics({...publishing, publishState: true, discovery: true}) : []},
        starting: () => heatingStartingOutputs(publishing, asReport(saved())),
        stopping: () => heatingStoppingOutputs(publishing),
        startupMessage: {source: "startup"},
        statusTopic: publishing.discovery ? publishing.discoveryPrefix + "/status" : null,
        reconnect: "announce",
        connect: "announce",
        wiredForm: "msg.heating, from a zigbee2mqtt heating node",
        setTopics: []
      }, trace, (msg, send) => handle(msg, send));

      function show(report: ChannelReport) {
        const reported = report.lastReportedAt ? ` · reported ${clock(report.lastReportedAt)}` : "";
        if (reportingProblem(report)) node.status({fill: "red", shape: "ring", text: `offline${reported}`});
        else if (report.reading) node.status({fill: report.reading.running ? "yellow" : "green", shape: "dot", text: spec.status(report.reading) + reported});
        else if (report.lastReportedAt) node.status({fill: "grey", shape: "dot", text: `reporting${reported}`});
      }

      function handle(msg: InputMessage, send: Send) {
        if (msg.source === "startup") {
          lifecycle.startup(send, heatingStartingOutputs(publishing, asReport(saved())));
          return;
        }
        const heating = objectField<HeatingInput>(msg, "heating");
        if (!heating) {
          tell("not-heating", `a ${spec.label.toLowerCase()} node takes msg.heating from a zigbee2mqtt heating node's ${spec.channel === "heat" ? "first" : "second"} output`,
            "input not understood");
          return;
        }
        const before = asReport(saved());
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined) => {
          const next = transitionChannelReport(state, heating, spec.channel, spec.fields);
          return {...next, state: next.report};
        });
        if (result.wrongChannel !== null) {
          tell("other-channel", `this ${spec.label.toLowerCase()} node takes the ${spec.channel} channel, not ${result.wrongChannel}: wire it to the zigbee2mqtt heating node's ` +
            `${spec.channel === "heat" ? "first" : "second"} output`, `wired to the ${result.wrongChannel} output`);
          return;
        }
        if (result.out) send({topic: spec.name, payload: result.out.kind === "availability" ? result.out.online : result.out.running, heating: result.out});
        // Home Assistant hears of a change in what it shows.
        if (before.lastReportedAt !== result.report.lastReportedAt || reportingProblem(before) !== reportingProblem(result.report)) {
          lifecycle.publish(send, heatingStateOutputs(publishing, result.report));
        }
        show(result.report);
      }
      onInput(node, (msg, send) => lifecycle.input(msg, send, handle));
    }
    RED.nodes.registerType(spec.type, ChannelNode);
  };
}
