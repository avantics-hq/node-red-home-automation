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
import {DisplayTransport} from "../lib/transports/display-transport";
import {screenCoverCommand, screenFromCover, type SentScreenCommand} from "../lib/display-screen-cover";
import {guarded, invalidConfig, objectField, onInput, optionalArea, runReducer, type Send} from "./adapter";
import {numberSetting} from "../lib/settings";

interface DisplayControllerConfig extends NodeDef {
  area?: string;
  tvHost?: string;
  screenHost?: string;
  projectorPowerMeterHost?: string;
  // The name before 5.0, removed in 6.0: present without the new one, an
  // invalid configuration rather than a quiet switch to no meter.
  projectorMeterHost?: string;
  transportTimeoutMs?: number | string;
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

interface DisplayCredentials {
  tvPsk: string;
}

interface DisplayControllerNode extends Node<DisplayCredentials> {}

type DisplayStatus = ReturnType<typeof transitionDisplay>["status"];

const registerDisplayModeController: NodeInitializer = (RED) => {
  function HomeDisplayModeController(this: DisplayControllerNode, config: DisplayControllerConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    // Defaults and limits come from the reducer's own normalisation.
    let controllerConfig: DisplayConfig;

    let transport: DisplayTransport;
    let projectorPowerMeterHost: string;
    try {
      controllerConfig = normaliseConfig(config);
      // Optional: without a meter of its own, the node asks the flow for the
      // projector's power on its third output, and reads what comes back.
      projectorPowerMeterHost = String(config.projectorPowerMeterHost ?? "").trim();
      if (!projectorPowerMeterHost && String(config.projectorMeterHost ?? "").trim()) {
        throw new Error("projectorMeterHost was removed in 6.0: set Projector power meter host");
      }
      transport = new DisplayTransport({
        // No defaults: these name the user's own devices.
        // Optional: without it, the TV's commands go out on output 3, to a
        // sony bravia node.
        tvHost: String(config.tvHost ?? "").trim(),
        tvPsk: String(node.credentials?.tvPsk ?? ""),
        // Optional: without it, the screen's commands go out on output 3 as
        // cover commands, to a cover device node such as shelly cover.
        screenHost: String(config.screenHost ?? "").trim(),
        projectorMeterHost: projectorPowerMeterHost,
        timeoutMs: numberSetting(config.transportTimeoutMs, "transport timeout", 5000)
      });
    } catch (error) {
      invalidConfig(node, error);
      return;
    }

    // Its own device connections are deprecated (removed in 7.0): each told
    // once per deploy, and on the status. They still work until then.
    const builtInTv = transport.tvHost !== "";
    const builtInScreen = transport.screenHost !== "";
    const builtInMeter = transport.projectorMeterHost !== "";
    const powerToggle = controllerConfig.projectorPower === "toggle";
    const deprecated = [builtInTv ? "TV host" : "", builtInScreen ? "screen host" : "", builtInMeter ? "meter host" : "",
      powerToggle ? "power toggle" : ""].filter(Boolean);
    if (powerToggle) {
      node.warn("Projector power by toggle (output 1) is deprecated and will be removed in 7.0: set Projector power to " +
        "set_power, and wire a broadlink ir node, with its Confirm press after, from output 3 back into this node");
    }
    if (builtInTv) {
      node.warn("TV host is deprecated and will be removed in 7.0: clear it, and wire a sony bravia node from output 3 " +
        "back into this node");
    }
    if (builtInScreen) {
      node.warn("Screen controller host is deprecated and will be removed in 7.0: clear it, and wire a cover node for the " +
        "screen, such as shelly cover, from output 3 back into this node");
    }
    if (builtInMeter) {
      node.warn("Projector power meter host is deprecated and will be removed in 7.0: clear it, and wire a power meter " +
        "node, such as shelly power, from output 3 back into this node (for the same meter: Switch ID 1, with MQTT " +
        "turned on on the Shelly)");
    }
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
      node.status({...appearance, text: status.text +
        (deprecated.length ? ` · ${deprecated.join(", ")} ${deprecated.length > 1 ? "are" : "is"} deprecated` : "")});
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

    async function dispatch(command: DisplayCommand): Promise<void> {
      if (command.device === "projector" && command.operation === "power_toggle") {
        node.send([{
          payload: "power",
          display_command: command
        }, null, null]);
        return;
      }
      if (command.device === "projector" && command.operation === "query_power" && !projectorPowerMeterHost) {
        // power: {kind: "read"} too, so a power meter node (such as a
        // zigbee2mqtt power node) can be wired straight to it.
        node.send([null, null, {payload: "query", display_command: command, power: {kind: "read"}}]);
        return;
      }
      if (command.device === "projector" && command.operation === "set_power") {
        // To the projector's device node (broadlink ir), which presses.
        node.send([null, null, {payload: "set", display_command: command}]);
        return;
      }
      if (command.device === "screen" && !builtInScreen) {
        // To the screen's cover node, which answers with msg.cover.
        // The controller sends the screen nothing else.
        const coverCommand = screenCoverCommand(command);
        if (!coverCommand) throw new Error(`no cover command for the screen's ${command.operation}`);
        sentScreen = {operation: command.operation};
        node.send([null, null, {payload: coverCommand.operation, cover_command: coverCommand}]);
        return;
      }
      if (command.device === "tv" && !builtInTv) {
        // To the TV's device node, such as sony bravia, which answers with
        // msg.display.
        node.send([null, null, {payload: command.operation === "query_power" ? "query" : "set", display_command: command}]);
        return;
      }
      const result = await transport.execute(command);
      if (!closed && result) process(result, node.send.bind(node));
    }

    function process(msg: DisplayMessage, send: Send) {
      const result = runReducer(node, {area: optionalArea(config), component: "display-mode-controller"},
        (saved: Partial<DisplayState> | undefined, now) => transitionDisplay(saved, msg, controllerConfig, now));
      const outputs = [...result.events, ...result.targetStates, ...result.observations];
      if (outputs.length) {
        send([null, outputs.map((event) => ({payload: undefined, ...event})), null]);
      }
      updateStatus(result.status);
      schedule(result.state);
      for (const command of result.commands) {
        dispatch(command).catch((error) => node.error(error));
      }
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
      closed = true;
      clearTimeout(timer);
      done();
    });
  }

  RED.nodes.registerType("home-display-mode-controller", HomeDisplayModeController, {
    credentials: {tvPsk: {type: "password"}}
  });
};

export = registerDisplayModeController;
