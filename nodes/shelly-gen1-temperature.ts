"use strict";

// A Shelly Gen1 temperature add-on probe (lib/shelly-gen1-temperature.ts) as
// a device node: the readings contract's temperature on its one output.
// Read-only: it never publishes.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {
  normaliseShellyGen1TemperatureConfig,
  shellyGen1TemperatureStatus,
  shellyGen1TemperatureTopics,
  transitionShellyGen1Temperature,
  type ShellyGen1TemperatureConfig,
  type ShellyGen1TemperatureEvent,
  type ShellyGen1TemperatureState
} from "../lib/shelly-gen1-temperature";
import {formatClock} from "../lib/wall-clock";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deviceBroker, deviceSide} from "./device-side";
import {inputNotice} from "./input-notice";
import type {BrokerNode} from "./mqtt-broker-link";

interface ShellyGen1TemperatureNodeConfig extends NodeDef {
  deviceId?: string;
  probe?: string;
  // celsius (missing: celsius) or fahrenheit.
  unit?: string;
  // Node-RED's mqtt-broker node, to subscribe itself.
  broker?: string;
}

const clock = (iso: string) => {
  const at = new Date(iso);
  return formatClock(at.getHours() * 60 + at.getMinutes());
};

const registerShellyGen1Temperature: NodeInitializer = (RED) => {
  function HomeShellyGen1Temperature(this: Node, config: ShellyGen1TemperatureNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let probe: ShellyGen1TemperatureConfig;
    let broker: BrokerNode;
    try {
      probe = normaliseShellyGen1TemperatureConfig(config);
      broker = deviceBroker(RED, config.broker);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "shelly-gen1-temperature"};
    const tell = inputNotice(node, trace);
    node.status({fill: "grey", shape: "ring", text: "waiting for a reading"});

    function process(event: ShellyGen1TemperatureEvent, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<ShellyGen1TemperatureState> | undefined, now) => transitionShellyGen1Temperature(saved, event, probe, now));
      for (const refusal of result.refusals) {
        if (refusal.reason === "probe-not-listed") {
          tell("probe-not-listed", `no probe with hardware ID ${refusal.detail} on ${probe.deviceId}: check the ID, or follow it by its index`, "probe not listed");
        } else {
          tell("not-a-number", `${probe.deviceId} sent ${refusal.detail}, not a temperature: not passed on`, "reading not a number");
        }
      }
      if (result.readings.length) send([result.readings.map((reading) => ({topic: probe.deviceId, ...reading}))]);
      if (!result.refusals.length) node.status(shellyGen1TemperatureStatus(result.state, clock, probe.unit));
    }

    // Exactly its probe's topic and its availability: never its relay or input.
    const topics = shellyGen1TemperatureTopics(probe);
    const side = deviceSide(node, broker, topics.base, [topics.value, topics.online], trace,
      (msg, send) => process({kind: "message", topic: msg.topic, payload: msg.payload, retain: msg.retain}, send));
    // The first reading after this start says so.
    process({kind: "start"}, node.send.bind(node));

    onInput(node, (msg: InputMessage) => {
      if (side.fromBroker(msg)) return;
      tell("input-not-used", "a shelly gen1 temperature node takes no input: it reads the probe itself, through its Broker",
        "input not used");
    });
  }

  RED.nodes.registerType("home-device-shelly-gen1-temperature", HomeShellyGen1Temperature);
};

export = registerShellyGen1Temperature;
