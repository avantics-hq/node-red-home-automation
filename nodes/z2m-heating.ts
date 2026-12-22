"use strict";

// A Zigbee2MQTT heating receiver (lib/z2m-heating.ts) as a device node:
// read-only, its heating channel on output 1 and its hot water channel on
// output 2.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {CHANNELS, heatingStatus, normaliseZ2mHeatingConfig, transitionZ2mHeating, z2mHeatingTopics, type Z2mHeatingConfig, type Z2mHeatingEvent, type Z2mHeatingState} from "../lib/z2m-heating";
import {formatClock} from "../lib/wall-clock";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deadlineTimer} from "./deadline-timer";
import {deviceBroker, deviceSide} from "./device-side";
import {scheduleRecheckAt} from "../lib/weekly-schedule";
import {inputNotice} from "./input-notice";
import type {BrokerNode} from "./mqtt-broker-link";

interface Z2mHeatingNodeConfig extends NodeDef {
  baseTopic?: string;
  friendlyName?: string;
  // Node-RED's mqtt-broker node, to subscribe itself.
  broker?: string;
}

const registerZ2mHeating: NodeInitializer = (RED) => {
  function HomeZ2mHeating(this: Node, config: Z2mHeatingNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let receiver: Z2mHeatingConfig;
    let broker: BrokerNode;
    try {
      receiver = normaliseZ2mHeatingConfig(config);
      broker = deviceBroker(RED, config.broker);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "z2m-heating"};
    const tell = inputNotice(node, trace);
    node.status({fill: "grey", shape: "ring", text: "waiting for a report"});

    function process(event: Z2mHeatingEvent, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<Z2mHeatingState> | undefined, now) => transitionZ2mHeating(saved, event, receiver, now));
      // Only ever a get: it reads, and never sets.
      side.publish(result.publications);
      if (result.readings.length) {
        send(CHANNELS.map((channel) => {
          const mine = result.readings.filter((reading) => reading.channel === channel);
          return mine.length ? mine.map((heating) => ({topic: receiver.friendlyName, payload: heating.kind === "observed" ? heating.running
            : heating.kind === "availability" ? heating.online : heating.kind === "schedule" ? heating.currentSetpointC : undefined, heating})) : null;
        }));
      }
      // Its schedules' next change (or midnight): said again then, with no message.
      const due = Math.min(...CHANNELS.map((channel) => result.state.schedules[channel] ? scheduleRecheckAt(result.state.schedules[channel]!, Date.now()) ?? Infinity : Infinity));
      scheduleTimer.at(Number.isFinite(due) ? due : null);
      const status = heatingStatus(result.state, (at) => formatClock(new Date(at).getHours() * 60 + new Date(at).getMinutes()));
      node.status({fill: status.fill, shape: status.fill === "grey" ? "ring" : "dot", text: status.text});
    }

    // Exactly its own topics, and Zigbee2MQTT's device list (for what it can read).
    const topics = z2mHeatingTopics(receiver);
    const side = deviceSide(node, broker, topics.device, [topics.device, topics.availability, topics.devices], trace,
      (msg, send) => process({kind: "message", topic: msg.topic, payload: msg.payload, retain: msg.retain}, send),
      () => process({kind: "connect"}, node.send.bind(node)));
    // How often it reports is measured from this start.
    const scheduleTimer = deadlineTimer(node, () => process({kind: "tick"}, node.send.bind(node)));
    process({kind: "start"}, node.send.bind(node));

    onInput(node, (msg: InputMessage) => {
      // Zigbee2MQTT's messages come from the broker: an MQTT in node wired in changes nothing.
      if (side.fromBroker(msg)) return;
      tell("input-not-used", "a zigbee2mqtt heating node takes no input: it reads the receiver itself, through its Broker, and never sets it",
        "input not used");
    });
  }

  RED.nodes.registerType("home-device-z2m-heating", HomeZ2mHeating);
};

export = registerZ2mHeating;
