"use strict";

// The alert hub (lib/alert-hub.ts) as a flow node: msg.alert in from any
// policy or flow; notifications on its first output, the active list on its
// second. Its timing runs on its own timer; quiet hours follow its house
// schedule, when it has one.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {activeList, normaliseAlertHubConfig, notificationText, transitionAlertHub, type AlertHubConfig, type HubEvent, type HubState} from "../lib/alert-hub";
import {guarded, invalidConfig, objectField, onInput, runReducer, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import {alertHubInbound, alertHubRetainedTopics, alertHubStartingOutputs, alertHubStateOutputs, alertHubStoppingOutputs, alertsAcknowledgeTopic, type AlertHubPublishingConfig} from "../lib/alert-hub-publishing";
import {ID_SCHEMES, discoveryPrefixSetting} from "../lib/ha-discovery";
import {publishingChoice} from "../lib/home-assistant-setting";
import {publishesState} from "../lib/publishing-node";
import {optionalChoiceSetting} from "../lib/settings";
import {publishingArea} from "../lib/topic-names";
import {inputNotice} from "./input-notice";
import {brokerSetting, publishingSide} from "./publishing-side";
import {referencedSchedule} from "./shared-schedule";
import {topicRoot} from "./topic-root";

interface AlertHubNodeConfig extends NodeDef {
  houseSchedule?: string | null;
  flapMinutes?: string | number;
  urgentEveryMinutes?: string | number;
  urgentRepeats?: string | number;
  warningEveryMinutes?: string | number;
  warningRepeats?: string | number;
  infoEveryMinutes?: string | number;
  infoRepeats?: string | number;
  // Home Assistant, through its Broker: off (missing), state or discovery.
  homeAssistant?: string | null;
  broker?: string;
  // Its name in topics, home/<area>/alerts/..., needed to publish.
  area?: string;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

const TICK_MS = 60_000;

const registerAlertHub: NodeInitializer = (RED) => {
  function HomeAlertHub(this: Node, config: AlertHubNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let hub: AlertHubConfig;
    let publishing: AlertHubPublishingConfig;
    let broker: ReturnType<typeof brokerSetting>;
    const area = typeof config.area === "string" ? config.area.trim() : "";
    const {schedule: house, missing} = referencedSchedule(RED, config.houseSchedule);
    try {
      if (missing) throw new Error("its house schedule isn't running: choose one, or none for no quiet hours");
      hub = normaliseAlertHubConfig(config as unknown as Record<string, unknown>);
      const publish = publishingChoice(config, {publishState: false, discovery: false});
      if (publish.needsArea) publishingArea(area, true);
      broker = brokerSetting(RED, config.broker, publish.publishState);
      publishing = {
        topicRoot: topicRoot(RED),
        area,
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
    const trace = {area, component: "alert-hub"};
    const tell = inputNotice(node, trace);
    let timer: ReturnType<typeof setInterval> | undefined;

    const saved = () => node.context().get("state") as Partial<HubState> | undefined;
    const published = (state: Partial<HubState> | undefined) => ({active: activeList({active: state?.active ?? {}} as HubState), last: state?.last ?? null});
    // Home Assistant's entities, through its Broker: announced on each
    // connect from its context, which tells nobody anything.
    const lifecycle = publishingSide(RED, node, broker, {
      retainedTopics: () => alertHubRetainedTopics(publishing),
      possible: {owner: publishing, topics: () => publishesState(publishing) ? alertHubRetainedTopics({...publishing, publishState: true, discovery: true}) : []},
      starting: () => alertHubStartingOutputs(publishing, published(saved())),
      stopping: () => alertHubStoppingOutputs(publishing),
      startupMessage: {source: "startup"},
      statusTopic: publishing.discovery ? publishing.discoveryPrefix + "/status" : null,
      reconnect: "announce",
      connect: "announce",
      wiredForm: 'msg.alert = {kind: "acknowledge", id} or {kind: "acknowledge", all: true}',
      setTopics: publishesState(publishing) ? [alertsAcknowledgeTopic(publishing)] : []
    }, trace, (msg, send) => handle(msg, send));

    function process(event: HubEvent, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<HubState> | undefined, now) => transitionAlertHub(saved, event, hub, house ? house.schedule() : null, now));
      const told = result.notifications.map((alert) => ({topic: alert.id ?? "summary", payload: notificationText(alert), alert}));
      const list = activeList(result.state);
      if (told.length || result.changed) send([told.length ? told : null, result.changed ? {topic: "alerts", payload: list} : null]);
      if (result.changed) lifecycle.publish(send, alertHubStateOutputs(publishing, published(result.state)));
      if (result.unknown.length) {
        tell("acknowledge-not-active", `acknowledge: no active alert ${result.unknown.join(", ")}: nothing acknowledged (a typo, or one already cleared?)`,
          `acknowledge: no active alert ${result.unknown[0]}`, {ids: result.unknown}, false);
      }
      const waiting = list.filter((alert) => !alert.acknowledged).length;
      node.status({fill: list.length ? "yellow" : "green", shape: result.state.quiet ? "ring" : "dot",
        text: (list.length ? `${list.length} active${waiting < list.length ? ` · ${list.length - waiting} acknowledged` : ""}` : "no alerts") + (result.state.quiet ? " · quiet hours" : "")});
    }

    function handle(msg: InputMessage, send: Send) {
      if (msg.source === "startup") {
        lifecycle.startup(send, alertHubStartingOutputs(publishing, published(saved())));
        return;
      }
      // Home Assistant's Acknowledge all, or an id, on its set topic.
      const inbound = alertHubInbound(msg, publishing);
      if (inbound) {
        if (inbound.acknowledge) process({kind: "alert", alert: inbound.acknowledge}, send);
        else runReducer(node, trace, (state: unknown) => ({state, traces: inbound.traces}));
        return;
      }
      const alert = objectField<Record<string, unknown>>(msg, "alert");
      if (!alert) {
        tell("not-alert", "the alert hub takes msg.alert: raised, cleared or acknowledge", "input not understood");
        return;
      }
      process({kind: "alert", alert}, send);
    }
    onInput(node, (msg, send) => {
      // With a broker, its set topic comes from the broker: an MQTT in or a
      // Status node wired in changes nothing.
      lifecycle.input(msg, send, handle);
    });
    // As the flows start: the list again, nothing told; then its own timer.
    whenFlowsStarted(RED, node, () => {
      process({kind: "start"}, node.send.bind(node));
      timer = setInterval(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), TICK_MS);
    });
    node.on("close", (_removed: boolean, done: () => void) => {
      clearInterval(timer);
      done();
    });
  }

  RED.nodes.registerType("home-alerts-hub", HomeAlertHub);
};

export = registerAlertHub;
