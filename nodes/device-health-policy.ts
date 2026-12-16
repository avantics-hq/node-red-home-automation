"use strict";

// The device health policy (lib/device-health-policy.ts) as a flow node:
// msg.health in, msg.alert out.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {deviceHealthSummary, normaliseDeviceHealthConfig, reconcileDeviceHealth, transitionDeviceHealth, type DeviceHealthConfig, type DeviceHealthState, type HealthInput} from "../lib/device-health-policy";
import {invalidConfig, objectField, onInput, runReducer, whenFlowsStarted, type InputMessage} from "./adapter";
import {inputNotice} from "./input-notice";

interface DeviceHealthNodeConfig extends NodeDef {
  area?: string;
  filter?: string;
  devices?: string;
  severity?: string;
}

const registerDeviceHealthPolicy: NodeInitializer = (RED) => {
  function HomeDeviceHealthPolicy(this: Node, config: DeviceHealthNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let policy: DeviceHealthConfig;
    try {
      policy = normaliseDeviceHealthConfig(config);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: policy.area, component: "device-health-policy"};
    const tell = inputNotice(node, trace);
    const show = (state: Partial<DeviceHealthState> | undefined) => {
      const summary = deviceHealthSummary({raised: state?.raised ?? {}});
      node.status({fill: summary.fill, shape: "dot", text: summary.text});
    };
    // What it raised before a restart, kept in its context.
    show(node.context().get("state") as Partial<DeviceHealthState> | undefined);

    // And what its settings have come to mean since: a device no longer
    // watched clears what was raised for it, though no health reading will
    // come for it while it stays offline.
    whenFlowsStarted(RED, node, () => {
      const result = runReducer(node, trace, (saved: Partial<DeviceHealthState> | undefined) => reconcileDeviceHealth(saved, policy));
      if (result.alerts.length) node.send([result.alerts.map((alert) => ({topic: alert.id, payload: alert.kind, alert}))]);
      show(result.state);
    });

    onInput(node, (msg: InputMessage, send) => {
      const health = objectField<HealthInput>(msg, "health");
      if (!health) {
        tell("not-health", "a device health policy takes msg.health, from a zigbee2mqtt network health node", "input not understood");
        return;
      }
      const result = runReducer(node, trace, (saved: Partial<DeviceHealthState> | undefined, now) => transitionDeviceHealth(saved, health, policy, now));
      if (result.alerts.length) send([result.alerts.map((alert) => ({topic: alert.id, payload: alert.kind, alert}))]);
      show(result.state);
    });
  }

  RED.nodes.registerType("home-alerts-device-health-policy", HomeDeviceHealthPolicy);
};

export = registerDeviceHealthPolicy;
