"use strict";

// The appliance finished policy (lib/appliance-finished.ts) as a flow node:
// msg.power in, msg.alert out, on its own timer.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {applianceReported, applianceStatus, normaliseApplianceConfig, transitionAppliance, type ApplianceConfig, type ApplianceEvent, type ApplianceState} from "../lib/appliance-finished";
import {guarded, invalidConfig, objectField, onInput, runReducer, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import {inputNotice} from "./input-notice";

const TICK_MS = 60_000;

const registerApplianceFinished: NodeInitializer = (RED) => {
  function HomeApplianceFinished(this: Node, config: NodeDef & Record<string, unknown>) {
    RED.nodes.createNode(this, config);
    const node = this;
    let appliance: ApplianceConfig;
    try {
      appliance = normaliseApplianceConfig(config, node.id);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: appliance.area, component: "appliance-finished"};
    const tell = inputNotice(node, trace);
    let timer: ReturnType<typeof setInterval> | undefined;

    function process(event: ApplianceEvent, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<ApplianceState> | undefined, now) => transitionAppliance(saved, event, appliance, now));
      if (result.alerts.length) send([result.alerts.map((alert) => ({topic: alert.id, payload: alert.kind, alert}))]);
      const status = applianceStatus(result.state, appliance.input);
      node.status({fill: status.fill, shape: "dot", text: status.text});
    }

    onInput(node, (msg: InputMessage, send) => {
      const power = objectField<{kind?: unknown; watts?: unknown}>(msg, "power");
      const alert = objectField<{kind?: unknown; id?: unknown; all?: unknown}>(msg, "alert");
      // Its reported state: msg.payload, or {source: "state", payload}.
      const reported = msg.source === undefined || msg.source === "state" ? applianceReported(msg.payload) : null;
      if (appliance.input === "state" && reported) {
        process({kind: "state", state: reported}, send);
      } else if (appliance.input === "state" && power) {
        tell("power-in-state-mode", "this appliance finished policy follows its reported state (Input: state): msg.power isn't used; set Input to power to follow a power node",
          "power not used: Input is state");
      } else if (appliance.input === "power" && reported) {
        tell("state-in-power-mode", `this appliance finished policy follows its power (Input: power): a reported state ("${reported}") isn't used; set Input to state to follow it`,
          "state not used: Input is power");
      } else if (appliance.input === "power" && power && power.kind === "observed" && typeof power.watts === "number" && Number.isFinite(power.watts) && power.watts >= 0) {
        process({kind: "power", watts: power.watts}, send);
      } else if (msg.payload === "acknowledge" || (alert?.kind === "acknowledge" && (alert.all === true || alert.id === appliance.id))) {
        process({kind: "acknowledge"}, send);
      } else if (alert?.kind === "acknowledge") {
        // Another alert's acknowledge: not this one's.
      } else {
        tell("not-power", appliance.input === "state"
          ? "an appliance finished policy (Input: state) takes msg.payload \"running\", \"finished\" or \"idle\", or \"acknowledge\""
          : "an appliance finished policy takes msg.power {kind: \"observed\", watts} from a power node, or msg.payload \"acknowledge\"",
          "input not understood");
      }
    });
    whenFlowsStarted(RED, node, () => {
      process({kind: "tick"}, node.send.bind(node));
      timer = setInterval(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), TICK_MS);
    });
    node.on("close", (_removed: boolean, done: () => void) => {
      clearInterval(timer);
      done();
    });
  }

  RED.nodes.registerType("home-alerts-appliance-finished", HomeApplianceFinished);
};

export = registerApplianceFinished;
