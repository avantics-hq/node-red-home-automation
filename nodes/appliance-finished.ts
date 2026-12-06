"use strict";

// The appliance finished policy (lib/appliance-finished.ts) as a flow node:
// msg.power in, msg.alert out, on its own timer.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {applianceStatus, normaliseApplianceConfig, transitionAppliance, type ApplianceConfig, type ApplianceEvent, type ApplianceState} from "../lib/appliance-finished";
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
      const status = applianceStatus(result.state);
      node.status({fill: status.fill, shape: "dot", text: status.text});
    }

    onInput(node, (msg: InputMessage, send) => {
      const power = objectField<{kind?: unknown; watts?: unknown}>(msg, "power");
      const alert = objectField<{kind?: unknown; id?: unknown; all?: unknown}>(msg, "alert");
      if (power && power.kind === "observed" && typeof power.watts === "number" && Number.isFinite(power.watts) && power.watts >= 0) {
        process({kind: "power", watts: power.watts}, send);
      } else if (msg.payload === "acknowledge" || (alert?.kind === "acknowledge" && (alert.all === true || alert.id === appliance.id))) {
        process({kind: "acknowledge"}, send);
      } else if (alert?.kind === "acknowledge") {
        // Another alert's acknowledge: not this one's.
      } else {
        tell("not-power", "an appliance finished policy takes msg.power {kind: \"observed\", watts} from a power node, or msg.payload \"acknowledge\"",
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
