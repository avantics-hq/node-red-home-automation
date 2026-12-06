"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {networkHealthSummary, networkHealthTopics, normaliseNetworkHealthConfig, transitionNetworkHealth, type NetworkHealthConfig, type NetworkHealthState} from "../lib/z2m-network-health";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deviceBroker, deviceSide} from "./device-side";
import {inputNotice} from "./input-notice";
import type {BrokerNode} from "./mqtt-broker-link";

interface NetworkHealthNodeConfig extends NodeDef {
  baseTopic?: string;
  // Node-RED's mqtt-broker node, to subscribe itself.
  broker?: string;
}

const registerZ2mNetworkHealth: NodeInitializer = (RED) => {
  function HomeZ2mNetworkHealth(this: Node, config: NetworkHealthNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let network: NetworkHealthConfig;
    let broker: BrokerNode;
    try {
      network = normaliseNetworkHealthConfig(config);
      broker = deviceBroker(RED, config.broker);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "z2m-network-health"};
    node.status({fill: "grey", shape: "ring", text: "waiting for bridge/devices"});
    const tell = inputNotice(node, trace);

    // It only listens: it never publishes, so it never wakes a battery
    // device or touches a plug. The device list first, then exactly each
    // device's availability, and the state of battery devices, as the list
    // names them.
    const topics = networkHealthTopics(network);
    const side = deviceSide(node, broker, network.baseTopic, [topics.devices], trace, (msg, send) => handle(msg, send));
    const subscribed = new Set<string>();

    function handle(msg: InputMessage, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<NetworkHealthState> | undefined, now) => transitionNetworkHealth(saved, msg, network, now));
      for (const topic of result.subscribe) {
        if (subscribed.has(topic)) continue;
        subscribed.add(topic);
        side.subscribe(topic);
      }
      if (result.readings.length) send([result.readings.map((health) => ({topic: health.name, payload: health.kind === "device" ? health.online : null, health}))]);
      const summary = networkHealthSummary(result.state);
      node.status({fill: summary.fill, shape: summary.fill === "grey" ? "ring" : "dot", text: summary.text});
    }
    onInput(node, (msg) => {
      // Zigbee2MQTT's messages come from the broker: an MQTT in node wired in
      // changes nothing.
      if (side.fromBroker(msg)) return;
      tell("input-not-understood", "zigbee2mqtt network health takes no input: it reads Zigbee2MQTT itself, through its Broker", "input not used");
    });
  }

  RED.nodes.registerType("home-device-z2m-network-health", HomeZ2mNetworkHealth);
};

export = registerZ2mNetworkHealth;
