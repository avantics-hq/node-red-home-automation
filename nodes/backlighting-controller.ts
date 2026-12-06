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
import {registerRenamed} from "./renamed";
import {inputNotice} from "./input-notice";

interface BacklightingNodeConfig extends NodeDef {
  area?: string;
  pollMs?: number | string;
  confirmationTimeoutMs?: number | string;
  maxAttempts?: number | string;
  // compat: backlighting-device-messages
  // What it drives: "light", a light through the light contract (a new
  // node's). "backlighting", its own device messages, or none (a node saved
  // before 6.8): removed in 7.0, so it sends the backlight nothing until
  // switched.
  drives?: string;
  // With a light, the light contract's id for it.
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
    // compat: backlighting-device-messages
    let legacy: boolean;
    try {
      const drives = config.drives === undefined || config.drives === null || config.drives === "" ? "backlighting" : config.drives;
      if (drives !== "light" && drives !== "backlighting") throw new Error("Drives must be a light or backlighting messages");
      legacy = drives === "backlighting";
      if (!legacy) {
        target = String(config.target ?? "").trim();
        if (!target) throw new Error("the light's Target is required when it drives a light");
      }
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
    // compat: backlighting-device-messages
    // Its own device messages (msg.backlightingCommand out, msg.backlighting
    // readings in) were removed in 7.0. A node saved on them (Drives
    // "backlighting", or none, which meant it) still has a device on output
    // 1 that can't use light commands: it sends the backlight nothing until
    // switched, says so, and runs the rest of its job (its theatre side).
    if (legacy) {
      tell("backlighting-messages", "driving the backlight through backlighting device messages was removed in 7.0, so this " +
        "node sends the backlight nothing: give the backlight's node (such as wled) a Target, wire it to output 1 and back, then " +
        "set Drives to a light with that Target", "backlight: wire a light to output 1, then set Drives to a light", {}, false, true);
    }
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
      // A device's reading on the removed contract: said, not acted on.
      if (backlighting && (backlighting.kind === "observed" || backlighting.kind === "command_result")) {
        tell("backlighting-readings", "backlighting device readings (msg.backlighting observed or command_result) were removed " +
          "in 7.0 and aren't read: wire the light's node, with a Target, back into this node, and set Drives to a light",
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
  // compat: renamed-types
  // Its name before 7.0, still working through 7.x.
  registerRenamed(RED, {oldType: "home-backlighting-controller", newType: "home-theatre-backlighting-controller"}, HomeBacklightingController as never);
};

export = registerBacklightingController;
