"use strict";

import type {
  Node,
  NodeDef,
  NodeInitializer,
  NodeStatusFill,
  NodeStatusShape
} from "node-red";
import {
  normaliseActivityProfiles,
  transitionTheatre,
  type TheatreConfig,
  type TheatreMessage,
  type TheatreState
} from "../lib/theatre-activity-controller";
import {guarded, invalidConfig, objectField, onInput, optionalArea, runReducer, type Send} from "./adapter";
import {inputNotice} from "./input-notice";
import {requestMessages} from "./request-messages";
import type {RequestAnswer} from "../lib/request-core";
import {jsonSetting, numberSetting} from "../lib/settings";

interface TheatreActivityNodeConfig extends NodeDef {
  area?: string;
  freshnessMs?: number | string;
  activityProfiles?: string;
}

interface TheatreActivityNode extends Node {}
type TheatreStatus = ReturnType<typeof transitionTheatre>["status"];

const registerTheatreActivityController: NodeInitializer = (RED) => {
  // Other events their output 2 carries beside msg.theatre: passed over.
  const TARGET_EVENTS = ["avr", "display", "backlighting", "sourceCapability", "activityLighting", "cover", "lighting"];

  function HomeTheatreActivityController(this: TheatreActivityNode, config: TheatreActivityNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    const context = node.context();
    let timer: ReturnType<typeof setInterval> | undefined;

    let controllerConfig: TheatreConfig;
    try {
      controllerConfig = {
        area: optionalArea(config),
        freshnessMs: Math.max(1000, numberSetting(config.freshnessMs, "freshness", 30000)),
        activityProfiles: normaliseActivityProfiles(jsonSetting(config.activityProfiles, "activity profiles", {}))
      };
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    // Its notice before its first status, so a note joins the status it has.
    const tell = inputNotice(node, {area: controllerConfig.area, component: "theatre-activity-controller"});
    // Each request's own message, for its final answer.
    const messages = requestMessages();

    function updateStatus(status: TheatreStatus) {
      const appearances: Record<string, {fill: NodeStatusFill; shape: NodeStatusShape}> = {
        idle: {fill: "grey", shape: "dot"},
        transitioning: {fill: "blue", shape: "dot"},
        confirming: {fill: "blue", shape: "ring"},
        waiting_for_source: {fill: "yellow", shape: "ring"},
        recovering: {fill: "yellow", shape: "ring"},
        manual_override: {fill: "yellow", shape: "ring"},
        ready: {fill: "green", shape: "dot"},
        failed: {fill: "red", shape: "ring"}
      };
      const appearance = appearances[status.phase] ?? {fill: "grey", shape: "ring"};
      node.status({...appearance, text: status.text});
    }

    function process(msg: TheatreMessage, send: Send) {
      const result = runReducer(node, {area: controllerConfig.area, component: "theatre-activity-controller"},
        (saved: Partial<TheatreState> | undefined, now) => transitionTheatre(saved, msg, controllerConfig, now));
      if (result.commands.length) {
        send([
          result.commands.map((theatreCommand) => ({payload: undefined, theatreCommand})),
          null
        ]);
      }
      if (result.events.length) {
        send([null, result.events.map((event) => {
          const {answer, ...fields} = event as {answer?: RequestAnswer};
          return answer ? messages.answer(answer, fields) : {payload: undefined, ...event};
        })]);
      }
      updateStatus(result.status);
      return result;
    }

    onInput(node, (msg, send) => {
      // Target controllers' output 2 also carries their own events (such as
      // msg.avr and msg.display) beside target state; only msg.theatre is
      // for this controller, and those are passed over. Anything else is
      // refused, and said (#331).
      if (!msg.theatre || typeof msg.theatre !== "object") {
        if (!TARGET_EVENTS.some((key) => objectField(msg, key))) {
          tell("not-theatre", "a theatre activity controller takes msg.theatre " +
            "(an activity intent, or target state from its target controllers' output 2); this message has none, and isn't acted on", "input not understood");
        }
        return;
      }
      const theatre = objectField<TheatreMessage["theatre"]>(msg, "theatre");
      messages.take((theatre as {kind?: unknown; requestId?: unknown}).kind === "intent" ? (theatre as {requestId?: unknown}).requestId : null, msg,
        () => process({theatre}, send));
    });

    timer = setInterval(guarded(node, () => {
      const saved = context.get("state") as Partial<TheatreState> | undefined;
      // Recovering has no desired activity yet but still needs ticks to time out.
      if (!saved?.desired && saved?.phase !== "recovering") return;
      process({theatre: {kind: "tick", generation: saved.generation}}, node.send.bind(node));
    }), Math.max(1000, Math.floor(controllerConfig.freshnessMs / 2)));

    node.on("close", (_removed: boolean, done: () => void) => {
      clearInterval(timer);
      done();
    });
  }

  RED.nodes.registerType("home-theatre-activity-controller", HomeTheatreActivityController);
};

export = registerTheatreActivityController;
