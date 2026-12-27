"use strict";

import {topicRoot} from "./topic-root";
import type {Node, NodeDef, NodeInitializer} from "node-red";
import {ID_SCHEMES, discoveryPrefixSetting} from "../lib/ha-discovery";
import {publishesState} from "../lib/publishing-node";
import {normaliseSceneConfig, sceneTickAt, transitionScene, type SceneConfig, type SceneEvent, type SceneState} from "../lib/scene";
import {
  sceneAnswerOutputs,
  sceneCommandTopic,
  sceneInbound,
  sceneRetainedTopics,
  sceneStartingOutputs,
  sceneStateOutputs,
  sceneStoppingOutputs,
  type ScenePublishingConfig
} from "../lib/scene-publishing";
import {showsAnswer} from "../lib/request-core";
import {optionalChoiceSetting, textSetting} from "../lib/settings";
import {refusal} from "../lib/bounded-trace";
import {areaId, publishingArea} from "../lib/topic-names";
import {invalidConfig, objectField, onInput, optionalArea, runReducer, wasDeleted, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import {deadlineTimer} from "./deadline-timer";
import {requestMessages} from "./request-messages";
import {brokerSetting, publishingSide} from "./publishing-side";
import type {BrokerNode} from "./mqtt-broker-link";
import {publishingChoice} from "../lib/home-assistant-setting";

interface SceneNodeConfig extends NodeDef {
  lights?: string;
  safetyHours?: number | string;
  // Its power end: msg.power below this many watts, for endBelowSeconds.
  endBelowWatts?: number | string;
  endBelowSeconds?: number | string;
  area?: string;
  // Publish: off, state or discovery; not set: from publishState and
  // discovery, which it replaced.
  homeAssistant?: string | null;
  // Node-RED's mqtt-broker node, to publish and read its set topic itself.
  broker?: string;
  publishState?: boolean | string | null;
  discovery?: boolean | string | null;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

const registerScene: NodeInitializer = (RED) => {
  // Its topics' root, from settings.js.
  function HomeScene(this: Node, config: SceneNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    const context = node.context();
    // Its next end (by its safety timer or its power), on one timer.
    const timer = deadlineTimer(node, () => process({kind: "tick"}, node.send.bind(node)));
    // Home Assistant's requests, numbered; the request Last request shows.
    let haRequests = 0;
    let shownAnswer: string | null = null;
    // Each request's own message, for its answer.
    const messages = requestMessages();

    let scene: SceneConfig;
    let publishing: ScenePublishingConfig;
    let area: string;
    let broker: BrokerNode | null;
    try {
      // No default: it names the scene to its rooms, motion policies and
      // Home Assistant.
      const name = textSetting(config.name, "name");
      if (!areaId(name)) throw new Error("name must contain a letter or digit");
      scene = normaliseSceneConfig({owner: "scene:" + name, lights: config.lights, safetyHours: config.safetyHours,
        endBelowWatts: config.endBelowWatts, endBelowSeconds: config.endBelowSeconds});
      area = optionalArea(config);
      const publish = publishingChoice(config);
      if (publish.needsArea) publishingArea(area, true);
      broker = brokerSetting(RED, config.broker, publish.publishState);
      publishing = {
        topicRoot: topicRoot(RED),
        area,
        name,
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
    const trace = {area, component: "scene"};
    const saved = () => context.get("state") as Partial<SceneState> | undefined;
    const active = () => saved()?.active === true;
    // Which scene, beside its answers and its state: its name, and its area
    // if it has one.
    const which = {name: publishing.name, ...(area ? {area} : {})};

    // Its switch, available and clear of what it no longer publishes once
    // it can be (with a broker, on each connect; without one, on output 3
    // once the flows have started), offline as it stops, nothing left
    // behind when deleted.
    const lifecycle = publishingSide(RED, node, broker, {
      retainedTopics: () => sceneRetainedTopics(publishing),
      possible: {owner: publishing, topics: () => publishesState(publishing) ? sceneRetainedTopics({...publishing, discovery: true}) : []},
      starting: () => sceneStartingOutputs(publishing, active()),
      stopping: () => sceneStoppingOutputs(publishing),
      startupMessage: {scene: {kind: "startup"}},
      statusTopic: publishing.discovery ? publishing.discoveryPrefix + "/status" : null,
      // A scene still on renews its pause and timer as the flows start,
      // never waiting on MQTT: its broker's connects only announce (#287).
      reconnect: "announce",
      connect: "announce",
      // What a flow sends instead of a set topic.
      wiredForm: 'msg.scene = {kind: "start"} or {kind: "end"}',
      setTopics: publishesState(publishing) ? [sceneCommandTopic(publishing)] : []
    }, trace, (msg, send) => handle(msg, send));

    function process(event: SceneEvent, send: Send) {
      const wasActive = active();
      const result = runReducer(node, trace, (state: Partial<SceneState> | undefined, now) => transitionScene(state, {scene: event}, scene, now));
      // Whether it is on, for flows: when that changes, and as the flows
      // start, so a flow following it starts from the scene's own state.
      const isActive = result.state.active;
      const state = isActive !== wasActive || event.kind === "startup"
        ? {topic: publishing.name, payload: isActive, scene: {kind: "state", ...which, active: isActive,
          ...(!isActive && result.state.ended ? {by: result.state.ended.by} : {})}}
        : null;
      // Owner intents and releases for room controllers on output 1, owner
      // pauses for motion policies on output 2, its answer to a request on
      // output 3, its state on output 4.
      if (result.lighting.length || result.motion.length || result.answer || state) {
        send([result.lighting.length ? result.lighting : null, result.motion.length ? result.motion : null,
          result.answer ? messages.answer(result.answer, {scene: {kind: "answer", ...which}}) : null, state] as Parameters<Send>[0]);
      }
      if (result.state.active !== wasActive) lifecycle.publish(send, sceneStateOutputs(publishing, result.state.active));
      // The newest request's answer, as Last request.
      if (result.answer && showsAnswer(shownAnswer, result.answer)) {
        shownAnswer = result.answer.requestId;
        lifecycle.publish(send, sceneAnswerOutputs(publishing, result.answer));
      }
      node.status(result.status as Parameters<Node["status"]>[0]);
      timer.at(sceneTickAt(result.state, Date.now(), scene));
    }

    // A scene on when the flows stopped is still on: renew its pause and its
    // timer, or end it if its time ran out meanwhile.
    whenFlowsStarted(RED, node, () => process({kind: "startup"}, node.send.bind(node)));

    function handle(msg: InputMessage, send: Send) {
      // A power meter's reading, for its End below.
      const power = objectField<{kind?: unknown; watts?: unknown}>(msg, "power");
      if (power?.kind === "observed" && !objectField(msg, "scene")) {
        process({kind: "power", watts: power.watts}, send);
        return;
      }
      const event = objectField<SceneEvent>(msg, "scene");
      if (event) {
        if (event.kind === "startup") lifecycle.startup(send, sceneStartingOutputs(publishing, active()));
        process(event, send);
        return;
      }
      // Home Assistant's switch, on the scene's set topic.
      const inbound = sceneInbound(msg, publishing);
      if (inbound?.kind) {
        // Home Assistant's sets carry no request ID: each is named for it.
        const requestId = `ha-${Date.now()}-${++haRequests}`;
        process(inbound.kind === "end" ? {kind: "end", by: "home-assistant", requestId} : {kind: "start", requestId}, send);
      } else if (inbound) {
        runReducer(node, trace, (state: unknown) => ({state, traces: inbound.traces}));
      } else {
        runReducer(node, trace, (state: unknown) => ({state, traces: [refusal("input", "not-a-scene-message", {
          warning: "a scene takes msg.scene ({kind: \"start\"} or {kind: \"end\"}) or a power reading (msg.power); this message is neither, and isn't acted on",
          note: "input not understood"})]}));
      }
    }
    onInput(node, (msg, send) => {
      // With a broker, its set topic comes from the broker: an MQTT in or a
      // Status node still wired in changes nothing.
      messages.take(objectField<{requestId?: unknown}>(msg, "scene")?.requestId, msg, () => lifecycle.input(msg, send, handle));
    });

    node.on("close", (removed: boolean, done: () => void) => {
      // Deleted while on: let its lights and motion go. Best effort: it
      // reaches nodes still running, as in a deploy of modified nodes.
      if (wasDeleted(RED, node, removed) && active()) process({kind: "end", by: "deleted"}, node.send.bind(node));
      done();
    });
  }

  RED.nodes.registerType("home-lighting-scene", HomeScene);
};

export = registerScene;
