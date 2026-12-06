"use strict";

import type {
  Node,
  NodeDef,
  NodeInitializer,
  NodeStatusFill,
  NodeStatusShape
} from "node-red";
import {
  normaliseConfig,
  transitionDisplay,
  type DisplayCommand,
  type DisplayConfig,
  type DisplayMessage,
  type DisplayState
} from "../lib/display-mode-controller";
import {screenCoverCommand, screenFromCover, type SentScreenCommand} from "../lib/display-screen-cover";
import {registerRenamed} from "./renamed";
import {guarded, invalidConfig, objectField, onInput, optionalArea, runReducer, type Send} from "./adapter";

interface DisplayControllerConfig extends NodeDef {
  area?: string;
  // compat: display-own-devices
  // Its own connections to the devices, removed in 7.0: still saved on a
  // node, each is ignored and its status names the device node to add.
  tvHost?: string;
  screenHost?: string;
  projectorPowerMeterHost?: string;
  // compat: display-own-devices
  // The meter host's name before 5.0.
  projectorMeterHost?: string;
  // compat: display-own-devices
  // "set-power" (a new node's): set_power on its device output. Anything else, as a
  // node saved before it existed or with "toggle" (removed in 7.0): the
  // projector is sent nothing until it is switched (its IR node is still on
  // output 1, and can't use set_power).
  projectorPower?: string;
  screenOpenPosition?: number | string;
  screenTolerance?: number | string;
  pollMs?: number | string;
  queryTimeoutMs?: number | string;
  tvTimeoutMs?: number | string;
  screenTimeoutMs?: number | string;
  projectorWarmupMs?: number | string;
  projectorMinimumWarmupMs?: number | string;
  projectorShutdownConfirmMs?: number | string;
  projectorCooldownMs?: number | string;
  maxAttempts?: number | string;
  projectorOnWatts?: number | string;
  projectorOffWatts?: number | string;
  projectorPowerFallback?: boolean;
}

interface DisplayControllerNode extends Node {}

type DisplayStatus = ReturnType<typeof transitionDisplay>["status"];

const registerDisplayModeController: NodeInitializer = (RED) => {
  function HomeDisplayModeController(this: DisplayControllerNode, config: DisplayControllerConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Defaults and limits come from the reducer's own normalisation.
    let controllerConfig: DisplayConfig;

    try {
      controllerConfig = normaliseConfig(config);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }

    // What 7.0 removed, still saved on the node: each said once per deploy,
    // and on its status, naming what to do. The rest of its job carries on.
    const saved = (value: unknown) => String(value ?? "").trim() !== "";
    const projectorSwitched = config.projectorPower === "set-power";
    // Its device output is its last (output 3 on its 6.x type, 2 since).
    const removed: Array<[boolean, string, string]> = [
      [!projectorSwitched, "projector: wire broadlink ir to its device output, then set Projector power to set power",
        // compat: display-own-devices
        "Projector power by toggle (on its first output, before 7.0) was removed in 7.0, so this node sends the projector nothing: move its broadlink " +
        "ir node from its old first output to its device output (the last) and set its Confirm press after, then set Projector power to set power"],
      [saved(config.tvHost), "TV host: add a sony bravia node on its device output",
        "TV host was removed in 7.0 and is ignored: wire a sony bravia node (with the TV's pre-shared key) from its device output " +
        "(the last) back into this node, then clear TV host"],
      [saved(config.screenHost), "screen host: add a shelly cover node on its device output",
        "Screen controller host was removed in 7.0 and is ignored: wire a cover node for the screen, such as shelly cover " +
        "(calibrated, on a metered channel), from its device output (the last) back into this node, then clear the host"],
      [saved(config.projectorPowerMeterHost) || saved(config.projectorMeterHost), "meter host: add a shelly power node on its device output",
        "Projector power meter host was removed in 7.0 and is ignored: wire a power meter node, such as shelly power " +
        "(Switch ID 1, with MQTT on on the Shelly), from its device output (the last) back into this node, then clear the host"]
    ];
    const notes = removed.filter(([on]) => on).map(([, note]) => note);
    for (const [on, , warning] of removed) if (on) node.warn(warning);
    // The screen's last command sent as a cover command, which a cover
    // node's failure answers.
    let sentScreen: SentScreenCommand | null = null;

    function updateStatus(status: DisplayStatus) {
      const appearances: Record<string, {fill: NodeStatusFill; shape: NodeStatusShape}> = {
        discovering: {fill: "grey", shape: "ring"},
        idle: {fill: "grey", shape: "dot"},
        transitioning: {fill: "blue", shape: "dot"},
        ready: {fill: "green", shape: "dot"},
        manual_override: {fill: "yellow", shape: "ring"},
        failed: {fill: "red", shape: "ring"}
      };
      const appearance = appearances[status.phase] ?? {fill: "grey", shape: "ring"};
      node.status({...appearance, text: [status.text, ...notes].join(" · ")});
    }

    function schedule(state: DisplayState) {
      clearTimeout(timer);
      timer = undefined;
      // The pending step's next check or the discovery deadline, whichever is first.
      const due = [state.pending?.nextAt, state.discovery?.nextAt].filter((at): at is number => Number.isFinite(at));
      if (!due.length) return;
      const delay = Math.max(0, Math.min(...due) - Date.now());
      const generation = state.desired?.generation || state.generation;
      timer = setTimeout(guarded(node, () => {
        process({display: {kind: "tick", generation}}, node.send.bind(node));
      }), delay);
    }

    // Every device's commands go out on its last output, to its device node,
    // which answers back into this node. Its 6.x type keeps a first output
    // that sends nothing since 7.0 (renamed.ts puts it back, so no saved wire
    // moves).
    function dispatch(command: DisplayCommand) {
      if (command.device === "projector" && command.operation === "query_power") {
        // power: {kind: "read"} too, so a power meter node (such as a
        // zigbee2mqtt power node) can be wired straight to it.
        node.send([null, {payload: "query", display_command: command, power: {kind: "read"}}]);
        return;
      }
      if (command.device === "projector") {
        // To the projector's device node (broadlink ir), which presses; none
        // until Projector power is switched (above).
        if (projectorSwitched) node.send([null, {payload: "set", display_command: command}]);
        return;
      }
      if (command.device === "screen") {
        // To the screen's cover node, which answers with msg.cover.
        const coverCommand = screenCoverCommand(command);
        if (!coverCommand) throw new Error(`no cover command for the screen's ${command.operation}`);
        sentScreen = {operation: command.operation};
        node.send([null, {payload: coverCommand.operation, cover_command: coverCommand}]);
        return;
      }
      // To the TV's device node, such as sony bravia, which answers with
      // msg.display.
      node.send([null, {payload: command.operation === "query_power" ? "query" : "set", display_command: command}]);
    }

    function process(msg: DisplayMessage, send: Send) {
      const result = runReducer(node, {area: optionalArea(config), component: "display-mode-controller"},
        (saved: Partial<DisplayState> | undefined, now) => transitionDisplay(saved, msg, controllerConfig, now));
      const outputs = [...result.events, ...result.targetStates, ...result.observations];
      if (outputs.length) {
        send([outputs.map((event) => ({payload: undefined, ...event})), null]);
      }
      updateStatus(result.status);
      schedule(result.state);
      for (const command of result.commands) dispatch(command);
      return result;
    }

    onInput(node, (msg, send) => {
      // A cover node's reading (msg.cover) is its screen's.
      const cover = objectField<unknown>(msg, "cover");
      if (cover !== undefined && !objectField(msg, "display")) {
        const reading = screenFromCover(cover, sentScreen);
        if (reading) process(reading, send);
        return;
      }
      // A power meter node's reading (msg.power) is its projector's power.
      const power = objectField<{kind?: unknown; watts?: unknown; observedAt?: unknown}>(msg, "power");
      if (power?.kind === "observed" && !objectField(msg, "display")) {
        process({display: {kind: "observed", device: "projector", watts: power.watts,
          ...(typeof power.observedAt === "string" ? {observedAt: power.observedAt} : {})} as DisplayMessage["display"]}, send);
        return;
      }
      process({
        display: objectField<DisplayMessage["display"]>(msg, "display")
      }, send);
    });

    node.on("close", (_removed: boolean, done: () => void) => {
      clearTimeout(timer);
      done();
    });
  }

  RED.nodes.registerType("home-theatre-display-controller", HomeDisplayModeController);
  // compat: renamed-types
  // Its name before 7.0, still working through 7.x.
  registerRenamed(RED, {oldType: "home-display-mode-controller", newType: "home-theatre-display-controller", droppedFirstOutput: true}, HomeDisplayModeController as never);
};

export = registerDisplayModeController;
