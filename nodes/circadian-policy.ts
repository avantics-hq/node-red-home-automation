"use strict";

import {topicRoot} from "./topic-root";
import type {Node, NodeDef, NodeInitializer} from "node-red";
import {scheduledLighting} from "../lib/circadian";
import {createCircadianState, styleMessage, transitionCircadian, type CircadianConfig, type CircadianEvent, type CircadianState} from "../lib/circadian-policy";
import {
  circadianAnswerOutputs,
  circadianInbound,
  circadianRetainedTopics,
  circadianSwitchTopic,
  circadianTimeTopic,
  circadianStartingOutputs,
  circadianStateOutputs,
  circadianStoppingOutputs,
  type CircadianPublishingConfig
} from "../lib/circadian-publishing";
import {resolveSchedule} from "../lib/circadian-schedule";
import {discoveryPrefixSetting} from "../lib/ha-discovery";
import type {LightLevels} from "../lib/light-styling";
import {publishesState} from "../lib/publishing-node";
import {showsAnswer} from "../lib/request-core";
import {booleanSetting, numberSetting, optionalBooleanSetting, textSetting} from "../lib/settings";
import {areaId, publishingArea} from "../lib/topic-names";
import {guarded, invalidConfig, objectField, onInput, optionalArea, runReducer, wasDeleted, whenFlowsStarted, type Send, type InputMessage} from "./adapter";
import {brokerSetting, publishingSide} from "./publishing-side";
import type {BrokerNode} from "./mqtt-broker-link";
import {publishingChoice} from "../lib/home-assistant-setting";
import {refusedEnables} from "./refused-enable";
import {requestMessages} from "./request-messages";
import {referencedSchedule} from "./shared-schedule";

interface CircadianPolicyConfig extends NodeDef {
  area?: string;
  // The house schedule it follows, a config node's ID; "" or absent: none.
  houseSchedule?: string | null;
  wakeTime?: string;
  bedTime?: string;
  maxBrightnessPct?: number | string;
  maxColorTempKelvin?: number | string;
  sleepBrightnessPct?: number | string;
  sleepColorTempKelvin?: number | string;
  refreshTransitionSeconds?: number | string;
  refreshSeconds?: number | string;
  initialSleep?: boolean | string;
  // Publish: off, state or discovery; not set: from publishState and
  // discovery, which it replaced.
  homeAssistant?: string | null;
  // Node-RED's mqtt-broker node, to publish and read its set topics itself.
  broker?: string;
  publishState?: boolean | string | null;
  discovery?: boolean | string | null;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

const registerCircadianPolicy: NodeInitializer = (RED) => {
  // Its topics' root, from settings.js.
  function HomeCircadianLightingPolicy(this: Node, config: CircadianPolicyConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    const context = node.context();
    let tickTimer: ReturnType<typeof setInterval> | undefined;
    // Home Assistant's requests, numbered; the request Last request shows.
    let haRequests = 0;
    let shownAnswer: string | null = null;
    // Each request's own message, for its answer.
    const messages = requestMessages();

    // A schedule that is set but not running, as when it was deleted: the
    // policy keeps to its own times and says so.
    const {schedule: house, missing: houseMissing} = referencedSchedule(RED, config.houseSchedule);
    let policyConfig: CircadianConfig;
    let publishing: CircadianPublishingConfig;
    let broker: BrokerNode | null;
    try {
      const area = optionalArea(config);
      const levels: LightLevels = {
        maxBrightnessPct: numberSetting(config.maxBrightnessPct, "daytime brightness", 100),
        maxColorTempKelvin: numberSetting(config.maxColorTempKelvin, "daytime colour temperature", 6500),
        sleepBrightnessPct: numberSetting(config.sleepBrightnessPct, "sleep brightness", 1),
        sleepColorTempKelvin: numberSetting(config.sleepColorTempKelvin, "sleep colour temperature", 2200)
      };
      const schedule = house
        ? house.schedule()
        : resolveSchedule(textSetting(config.wakeTime, "wake time", "07:00"), textSetting(config.bedTime, "bed time", "23:00"));
      policyConfig = {
        lighting: scheduledLighting(schedule, levels),
        schedule,
        timesFrom: house ? "house" : "own",
        initialSleep: booleanSetting(config.initialSleep, "initial sleep", false),
        transitionSeconds: numberSetting(config.refreshTransitionSeconds, "restyle transition", 60),
        intervalSeconds: Math.max(10, numberSetting(config.refreshSeconds, "restyle interval", 60))
      };
      // Off unless switched on; a new node, so its entities are named after
      // it.
      const publish = publishingChoice(config);
      if (publish.needsArea) publishingArea(area, true);
      broker = brokerSetting(RED, config.broker, publish.publishState);
      publishing = {
        topicRoot: topicRoot(RED),
        area,
        publishState: publish.publishState,
        discovery: publish.discovery,
        discoveryPrefix: discoveryPrefixSetting(config.discoveryPrefix),
        nodeId: node.id,
        // Always named after the node.
        idScheme: "node",
        timesFrom: policyConfig.timesFrom
      };
    } catch (error) {
      invalidConfig(node, error);
      return;
    }

    function savedState(): CircadianState {
      return createCircadianState(policyConfig, context.get("state") as Partial<CircadianState> | undefined);
    }


    // Styles go to rooms on the first output; MQTT publications on the
    // second.
    const trace = {area: publishing.area, component: "circadian-policy"};
    const lifecycle = publishingSide(RED, node, broker, {
      retainedTopics: () => circadianRetainedTopics(publishing),
      possible: {owner: publishing, topics: () => publishesState(publishing) ? circadianRetainedTopics({...publishing, publishState: true, discovery: true}) : []},
      starting: () => circadianStartingOutputs(publishing, savedState()),
      stopping: () => circadianStoppingOutputs(publishing),
      startupMessage: {lighting: {kind: "startup"}},
      statusTopic: publishing.discovery ? publishing.discoveryPrefix + "/status" : null,
      // Following a house, the wake and bed times are the house's to set.
      // Its style and the house's times go out as the flows start, never
      // waiting on MQTT: its broker's connects only announce (#287).
      reconnect: "announce",
      connect: "announce",
      // What a flow sends instead of a set topic.
      wiredForm: 'msg.lighting = {kind: "circadian" or "sleep", enabled} or {kind: "schedule", wakeTime, bedTime}',
      setTopics: publishesState(publishing) ? [
        circadianSwitchTopic(publishing, "circadian", "set"),
        circadianSwitchTopic(publishing, "sleep", "set"),
        ...(publishing.timesFrom !== "house"
          ? [circadianTimeTopic(publishing, "wake-time", "set"), circadianTimeTopic(publishing, "bed-time", "set")]
          : [])
      ] : []
    }, trace, (msg, send) => handle(msg, send));

    function updateStatus(status: ReturnType<typeof transitionCircadian>["status"]) {
      const values = status.values;
      node.status(values
        ? {fill: "green", shape: "dot", text: (status.sleeping ? "sleep" : "day") + " · " +
            Math.round(values.brightnessPct) + "% " + Math.round(values.colorTempKelvin) + "K" +
            (houseMissing ? " · schedule missing: own times" : "")}
        : {fill: "grey", shape: "dot", text: "off" + (houseMissing ? " · schedule missing: own times" : "")});
    }
    const showRefused = refusedEnables(node, (source) => `${source}'s enabled`);

    function process(event: CircadianEvent, send: Send, inboundTraces: Array<{event: string; outcome: string; reason: string | null; details: Record<string, unknown>}> = [], fromSetTopic = false) {
      const result = runReducer(node, {area: publishing.area, component: "circadian-policy"},
        (saved: Partial<CircadianState> | undefined, now) => {
          const decided = transitionCircadian(saved, event, policyConfig, now);
          return {...decided, traces: [...inboundTraces, ...decided.traces]};
        });
      // Styles on output 1, then its answer to a request on output 2.
      if (result.style || result.answer) {
        send([result.style ? {payload: undefined, lighting: result.style} : null,
          result.answer ? messages.answer(result.answer, {lighting: {kind: "answer", area: publishing.area}}) : null]);
      }
      // Published whenever it changes, and in answer to a set, so Home
      // Assistant shows what is in use.
      if (result.stateChanged || fromSetTopic) lifecycle.publish(send, circadianStateOutputs(publishing, result.state));
      // The newest request's answer, as Last request.
      if (result.answer && showsAnswer(shownAnswer, result.answer)) {
        shownAnswer = result.answer.requestId;
        lifecycle.publish(send, circadianAnswerOutputs(publishing, result.answer));
      }
      updateStatus(result.status);
      showRefused(result.traces);
      return result;
    }


    // Once the flows have started: the house's times (this node may have
    // restarted alone) and the style, with a broker or without; its
    // broker's connect only announces (#287).
    whenFlowsStarted(RED, node, guarded(node, () => {
      const send = node.send.bind(node);
      if (house) process({kind: "schedule", ...house.schedule()}, send);
      process({kind: "tick"}, send);
    }));
    if (house) {
      node.on("close", house.subscribe(guarded(node, () => {
        process({kind: "schedule", ...house.schedule()}, node.send.bind(node));
      })));
    }

    function handle(msg: InputMessage, send: Send) {
      const lighting = objectField<CircadianEvent>(msg, "lighting");
      if (lighting?.kind === "startup") {
        lifecycle.startup(send, circadianStartingOutputs(publishing, savedState()));
        process({kind: "tick"}, send);
        return;
      }
      // compat: lasting-history
      // Home Assistant's set topics become the policy's own events; a flow
      // sends the same shapes the room controller took before 6.0.
      const inbound = circadianInbound(msg, publishing);
      if (inbound) {
        // Home Assistant's sets carry no request ID: each is named for it.
        const event = inbound.event.kind === "ignored" ? inbound.event : {...inbound.event, requestId: `ha-${Date.now()}-${++haRequests}`};
        process(event, send, inbound.traces, true);
      } else {
        process(lighting ?? {kind: undefined}, send);
      }
    }
    onInput(node, (msg, send) => {
      // With a broker, its set topics come from the broker: an MQTT in or a
      // Status node still wired in changes nothing.
      messages.take(objectField<{requestId?: unknown}>(msg, "lighting")?.requestId, msg, () => lifecycle.input(msg, send, handle));
    });

    tickTimer = setInterval(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), policyConfig.intervalSeconds * 1000);

    // Deleted: rooms stop styling at once rather than when the last style
    // runs out.
    node.on("close", (removed: boolean, done: () => void) => {
      clearInterval(tickTimer);
      if (wasDeleted(RED, node, removed)) {
        node.send([{payload: undefined, lighting: {...styleMessage(policyConfig, savedState(), new Date()), values: null}}]);
      }
      done();
    });
    updateStatus(transitionCircadian(context.get("state") as Partial<CircadianState> | undefined, {kind: "tick"}, policyConfig).status);
  }

  RED.nodes.registerType("home-lighting-circadian-policy", HomeCircadianLightingPolicy);
};

export = registerCircadianPolicy;
