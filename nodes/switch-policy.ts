"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {wallInputStatus, type WallInputStatus} from "../lib/wall-input";
import {
  DEVICE_ACTION_PAYLOAD,
  transitionSwitchPolicy,
  type SwitchPolicyConfig,
  type SwitchPolicyInput,
  type SwitchPolicyState
} from "../lib/switch-policy";
import {guarded, invalidConfig, onInput, optionalArea, runReducer, type Send} from "./adapter";
import {inputNotice} from "./input-notice";
import {registerRenamed} from "./renamed";
import {jsonSetting, numberSetting} from "../lib/settings";

interface SwitchLightingPolicyConfig extends NodeDef {
  area?: string;
  targets?: string;
  switchWindowMs?: number | string;
  switchFreshnessSeconds?: number | string;
}

interface SwitchLightingPolicyNode extends Node {}

function ageText(ageMs: number | null): string {
  if (ageMs === null) return "age ?";
  if (ageMs < 60_000) return `${Math.floor(ageMs / 1000)}s`;
  if (ageMs < 3_600_000) return `${Math.floor(ageMs / 60_000)}m`;
  return `${Math.floor(ageMs / 3_600_000)}h`;
}

function parseTargets(value: unknown): string[] {
  const parsed = jsonSetting(value, "targets", ["main"]);
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some((item) => typeof item !== "string")) {
    throw new Error("targets must be a non-empty JSON array of strings");
  }
  return parsed as string[];
}

const registerSwitchPolicy: NodeInitializer = (RED) => {
  function HomeSwitchLightingPolicy(this: SwitchLightingPolicyNode, config: SwitchLightingPolicyConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    const context = node.context();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let statusTimer: ReturnType<typeof setInterval> | undefined;

    let policyConfig: SwitchPolicyConfig & {area: string};
    try {
      policyConfig = {
        area: optionalArea(config),
        targets: parseTargets(config.targets),
        switchWindowMs: numberSetting(config.switchWindowMs, "switch window", 500),
        switchFreshnessMs: numberSetting(config.switchFreshnessSeconds, "switch freshness", 3600) * 1000
      };
      if (!Number.isFinite(policyConfig.switchWindowMs) || policyConfig.switchWindowMs < 0) {
        throw new Error("switch window must be a non-negative number");
      }
      if (!Number.isFinite(policyConfig.switchFreshnessMs) || policyConfig.switchFreshnessMs <= 0) {
        throw new Error("switch freshness must be a positive number");
      }
    } catch (error) {
      invalidConfig(node, error);
      return;
    }

    // What it refuses, such as a device's own report as the action (removed
    // in 7.0): said once per deploy, and on the status.
    const tell = inputNotice(node, {area: policyConfig.area, component: "switch-policy"});

    function updateStatus(status: WallInputStatus) {
      if (status.phase === "fresh") {
        node.status({fill: "green", shape: "dot", text: `switch fresh · ${ageText(status.ageMs)}`});
      } else if (status.phase === "stale") {
        node.status({fill: "yellow", shape: "ring", text: `switch stale · ${ageText(status.ageMs)}`});
      } else if (status.phase === "unavailable") {
        node.status({fill: "red", shape: "ring", text: "switch unavailable"});
      } else {
        node.status({fill: "yellow", shape: "ring", text: "awaiting switch baseline"});
      }
    }

    function process(input: SwitchPolicyInput, send: Send) {
      const result = runReducer(node, {area: policyConfig.area, component: "switch-policy"},
        (saved: Partial<SwitchPolicyState> | undefined, now) =>
          transitionSwitchPolicy(saved, input, policyConfig, now.getTime()));

      for (const effect of result.effects) {
        if (effect.kind === "cancel-switch-timer") {
          clearTimeout(timer);
          timer = undefined;
        } else if (effect.kind === "schedule-switch-timer") {
          clearTimeout(timer);
          timer = setTimeout(guarded(node, () => {
            timer = undefined;
            process({
              source: "switch-timer",
              generation: effect.generation,
              switchAt: effect.switchAt
            }, node.send.bind(node));
          }), effect.delayMs);
        } else {
          send({payload: undefined, ...effect.message});
        }
      }
      updateStatus(result.status);
      // A press it has no use for (long, so far): said once per deploy, and
      // on the status, never ignored in silence.
      // One note for every unused press, so the status doesn't grow with
      // each kind; the warning names the first.
      for (const entry of result.traces.filter(({reason}) => reason === "unsupported-action")) {
        const action = String(entry.details.action ?? "") || "an empty action";
        tell("unsupported-action", `a ${action} press isn't used by the switch policy: it acts on single (toggle) ` +
          "and double (on, full brightness) only, so nothing was done (nor for any other press it doesn't use). Wire the " +
          "same button to your own flow if you want it to do something", "unused presses ignored", {action}, false);
      }
      if (result.traces.some((entry) => entry.reason === DEVICE_ACTION_PAYLOAD)) {
        tell(DEVICE_ACTION_PAYLOAD, "a device's own report as a switch-action payload (an object beside its action, such as " +
          // compat: device-report-inputs
          "a Zigbee2MQTT state) was removed in 7.0 and isn't acted on: wire a zigbee2mqtt button node, which sends {action} " +
          "alone, or a change node keeping only the action", "device report not used: send {action}", {}, false);
      }
      return result;
    }

    process({source: "switch-startup"}, node.send.bind(node));
    statusTimer = setInterval(() => {
      const saved = context.get("state") as Partial<SwitchPolicyState> | undefined;
      updateStatus(wallInputStatus(
        saved?.wallInput,
        policyConfig.switchFreshnessMs
      ));
    }, Math.max(1000, Math.min(60_000, policyConfig.switchFreshnessMs)));

    onInput(node, (msg, send) => {
      process({
        source: String(msg.source ?? ""),
        payload: msg.payload,
        retain: msg.retain === true,
        baseline: msg.baseline === true,
        observedAt: msg.observedAt
      }, send);
    });

    node.on("close", (_removed: boolean, done: () => void) => {
      clearTimeout(timer);
      clearInterval(statusTimer);
      done();
    });
  }

  RED.nodes.registerType("home-lighting-switch-policy", HomeSwitchLightingPolicy);
  // compat: renamed-types
  // Its name before 7.0, still working through 7.x.
  registerRenamed(RED, {oldType: "home-switch-lighting-policy", newType: "home-lighting-switch-policy"}, HomeSwitchLightingPolicy as never);
};

export = registerSwitchPolicy;
