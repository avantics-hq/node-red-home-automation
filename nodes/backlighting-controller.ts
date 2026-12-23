"use strict";

import type {
  Node,
  NodeDef,
  NodeInitializer,
  NodeStatusFill,
  NodeStatusShape
} from "node-red";
import {
  transitionBacklighting,
  type BacklightingConfig,
  type BacklightingMessage,
  type BacklightingState
} from "../lib/backlighting-controller";
import {guarded, invalidConfig, objectField, onInput, optionalArea, runReducer, type Send} from "./adapter";
import {numberSetting} from "../lib/settings";
import {backlightingEventFor, lightCommandFor} from "../lib/backlight-light";
import {isLightReading} from "../lib/light-contract";
import {inputNotice} from "./input-notice";

interface BacklightingNodeConfig extends NodeDef {
  area?: string;
  pollMs?: number | string;
  confirmationTimeoutMs?: number | string;
  maxAttempts?: number | string;
  // The light it drives: the light contract's id for it.
  target?: string;
}

interface BacklightingNode extends Node {}
type BacklightingStatus = ReturnType<typeof transitionBacklighting>["status"];

const registerBacklightingController: NodeInitializer = (RED) => {
  function HomeBacklightingController(this: BacklightingNode, config: BacklightingNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    const context = node.context();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controllerConfig: BacklightingConfig;
    let target: string | null = null;
    try {
      target = String(config.target ?? "").trim();
      if (!target) throw new Error("the light's Target is required: the id its light's node (such as wled) has as its Target");
      controllerConfig = {
        pollMs: numberSetting(config.pollMs, "poll interval", 2000),
        confirmationTimeoutMs: numberSetting(config.confirmationTimeoutMs, "confirmation timeout", 15000),
        maxAttempts: numberSetting(config.maxAttempts, "max attempts", 2)
      };
    } catch (error) {
      invalidConfig(node, error);
      return;
    }

    const tell = inputNotice(node, {area: optionalArea(config), component: "backlighting-controller"});
    // The generation of its last command, which a light's reading that
    // answers no command of its own (a change made elsewhere, an observe's
    // answer) belongs to.
    let inHand = Number((context.get("state") as Partial<BacklightingState> | undefined)?.generation) || 0;

    function updateStatus(status: BacklightingStatus) {
      const appearances: Record<string, {fill: NodeStatusFill; shape: NodeStatusShape}> = {
        idle: {fill: "grey", shape: "dot"},
        transitioning: {fill: "blue", shape: "dot"},
        confirming: {fill: "blue", shape: "ring"},
        ready: {fill: "green", shape: "dot"},
        failed: {fill: "red", shape: "ring"}
      };
      const appearance = appearances[status.phase] ?? {fill: "grey", shape: "ring"};
      node.status({...appearance, text: status.text});
    }

    function schedule(state: BacklightingState) {
      clearTimeout(timer);
      timer = undefined;
      if (!state.pending) return;
      const dueAt = Math.min(state.pending.nextAt, state.pending.deadlineAt);
      const delay = Math.max(0, dueAt - Date.now());
      timer = setTimeout(guarded(node, () => {
        process({backlighting: {kind: "tick", generation: state.generation}}, node.send.bind(node));
      }), delay);
    }

    function process(msg: BacklightingMessage, send: Send) {
      const result = runReducer(node, {area: optionalArea(config), component: "backlighting-controller"},
        (saved: Partial<BacklightingState> | undefined, now) =>
          transitionBacklighting(saved, msg, controllerConfig, now));
      // Light commands, for its Target; none until it is switched (above).
      if (result.commands.length && target) {
        inHand = result.commands.at(-1)!.generation;
        send([result.commands.map((command) => ({payload: undefined, light: lightCommandFor(command, target!)})), null]);
      }
      const theatre = [...result.events, ...result.observations];
      if (theatre.length) {
        send([null, theatre.map((event) => ({payload: undefined, ...event}))]);
      }
      updateStatus(result.status);
      schedule(result.state);
      return result;
    }

    // A pending transition is here only if the node's context survived its
    // stop, which needs a configured context store (see the README); timers
    // never survive. Recover it with the reducer's own startup (re-observe,
    // never replay) rather than ticking old state; a later startup from the
    // flow repeats it.
    if ((context.get("state") as Partial<BacklightingState> | undefined)?.pending) {
      timer = setTimeout(guarded(node, () => {
        process({backlighting: {kind: "startup"}}, node.send.bind(node));
      }), 0);
    }

    onInput(node, (msg, send) => {
      // Driving a light: its readings for the Target are the device's.
      if (target && isLightReading(msg.light)) {
        const event = backlightingEventFor(msg.light, target, inHand);
        const saved = context.get("state") as Partial<BacklightingState> | undefined;
        if (event && (event.kind === "observed" || event.kind === "command_result") && event.generation < 1 && !saved?.probing) {
          // A report with no request in hand (nothing asked yet): nothing to
          // confirm.
          runReducer(node, {area: optionalArea(config), component: "backlighting-controller"}, (state: unknown) =>
            ({state, traces: [{event: "light", outcome: "ignored", reason: "no-request", details: {kind: event.kind}}]}));
        } else if (event) {
          process({backlighting: event}, send);
        } else {
          // Another light's, or a reading that tells it nothing (availability).
          runReducer(node, {area: optionalArea(config), component: "backlighting-controller"}, (state: unknown) =>
            ({state, traces: [{event: "light", outcome: "ignored", reason: msg.light && (msg.light as {target?: unknown}).target === target ? "not-a-power-reading" : "other-target",
              details: {kind: (msg.light as {kind?: unknown}).kind}}]}));
        }
        return;
      }
      const backlighting = objectField<BacklightingMessage["backlighting"]>(msg, "backlighting");
      // A device's own reading as msg.backlighting: not one it takes, said, not acted on.
      if (backlighting && (backlighting.kind === "observed" || backlighting.kind === "command_result")) {
        tell("backlighting-readings", "msg.backlighting observed or command_result isn't a reading this node takes, so it isn't read: " +
          "wire the light's node (such as wled), with this node's Target, back into this node, and its msg.light readings are read",
          "backlighting readings not used: wire the light back", {kind: backlighting.kind});
        return;
      }
      process({backlighting}, send);
    });

    node.on("close", (_removed: boolean, done: () => void) => {
      clearTimeout(timer);
      done();
    });
  }

  RED.nodes.registerType("home-theatre-backlighting-controller", HomeBacklightingController);
};

export = registerBacklightingController;
