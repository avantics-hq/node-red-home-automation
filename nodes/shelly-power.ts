"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {normaliseShellyPowerConfig, shellyPowerTopics, transitionShellyPower, type ShellyPowerConfig, type ShellyPowerState} from "../lib/shelly-power";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deviceBroker, deviceSide} from "./device-side";
import {registerRenamed} from "./renamed";
import type {BrokerNode} from "./mqtt-broker-link";

interface ShellyPowerNodeConfig extends NodeDef {
  topicPrefix?: string;
  channel?: number | string;
  // Node-RED's mqtt-broker node, to subscribe itself.
  broker?: string;
}

const registerShellyPower: NodeInitializer = (RED) => {
  function HomeShellyPower(this: Node, config: ShellyPowerNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let device: ShellyPowerConfig;
    let broker: BrokerNode | null;
    try {
      device = normaliseShellyPowerConfig(config);
      // Newer than the MQTT in and out way of wiring adapters: it needs its
      // broker.
      broker = deviceBroker(RED, config.broker);
      if (!broker) throw new Error("choose its MQTT broker");
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "shelly-power"};
    node.status({fill: "grey", shape: "ring", text: "waiting for the device"});

    // Exactly its own channel's topics. On each connect it asks the device
    // for the channel's status, so there is a reading at once.
    const topics = shellyPowerTopics(device);
    const side = deviceSide(node, broker, device.topicPrefix, [topics.status, topics.events, topics.online], trace,
      (msg, send) => handle(msg, send), () => handle({power: {kind: "read"}} as InputMessage, node.send.bind(node)));

    function handle(msg: InputMessage, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<ShellyPowerState> | undefined, now) => transitionShellyPower(saved, msg, device, now));
      // Its read requests to the device through the broker; its readings, as
      // msg.power, on its output.
      side.publish(result.publications);
      if (result.readings.length) send([result.readings.map((reading) => ({payload: reading.power.watts, ...reading}))]);
      const state = result.state;
      if (state.online === false) node.status({fill: "grey", shape: "ring", text: "offline"});
      else if (state.watts !== null) node.status({fill: state.watts > 0 ? "green" : "grey", shape: "dot", text: `${state.watts} W`});
    }
    onInput(node, (msg, send) => {
      // Its device's messages come from the broker: an MQTT in node wired in
      // changes nothing.
      if (!side.fromBroker(msg)) handle(msg, send);
    });
  }

  RED.nodes.registerType("home-device-shelly-power", HomeShellyPower);
  // compat: renamed-types
  // Its name before 7.0, still working through 7.x.
  registerRenamed(RED, {oldType: "home-shelly-power", newType: "home-device-shelly-power"}, HomeShellyPower as never);
};

export = registerShellyPower;
