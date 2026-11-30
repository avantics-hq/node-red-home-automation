"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {normaliseWledConfig, readWledState, transitionWled, wledTopics, type WledConfig, type WledState} from "../lib/wled";
import {safeReason} from "../lib/transports/http-json";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deviceBroker, deviceSide} from "./device-side";
import type {BrokerNode} from "./mqtt-broker-link";

interface WledNodeConfig extends NodeDef {
  deviceTopic?: string;
  // WLED's address, optional: to read its state over HTTP before it has
  // reported anything over MQTT.
  host?: string;
  // The light contract's id for it, optional (6.8).
  target?: string;
  // Node-RED's mqtt-broker node, to subscribe and publish itself.
  broker?: string;
}

const registerWled: NodeInitializer = (RED) => {
  function HomeWled(this: Node, config: WledNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let device: WledConfig;
    let broker: BrokerNode | null;
    try {
      device = normaliseWledConfig(config);
      // Newer than the MQTT in and out way of wiring adapters: it needs its
      // broker.
      broker = deviceBroker(RED, config.broker);
      if (!broker) throw new Error("choose its MQTT broker");
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "wled"};
    node.status({fill: "grey", shape: "ring", text: "waiting for the device"});

    // Exactly its own topics: its brightness and its availability. Its
    // device topic is where its commands go.
    const topics = wledTopics(device);
    const side = deviceSide(node, broker, topics.device, [topics.brightness, topics.status], trace, (msg, send) => handle(msg, send));
    // An HTTP read of WLED's state in flight, and whether a failed one has
    // been told this deploy.
    let reading = false;
    let warnedRead = false;
    let closed = false;
    node.on("close", () => { closed = true; });

    // Its answer comes after the input that asked is done: sent as the node's own.
    function readOverHttp() {
      if (reading || !device.host) return;
      reading = true;
      readWledState(device.host, globalThis.fetch).then((state) => {
        reading = false;
        if (!closed) handle({wledState: state} as InputMessage, node.send.bind(node));
      }, (error: unknown) => {
        reading = false;
        if (closed) return;
        // As without a Host: the observe goes unanswered, never guessed.
        const reason = safeReason(error);
        node.status({fill: "yellow", shape: "ring", text: `waiting for the device · HTTP read failed: ${reason}`});
        if (!warnedRead) {
          warnedRead = true;
          node.warn(`couldn't read WLED's state from ${device.host} (${reason}): it is read again at the next observe; until WLED reports, the backlighting controller has no reading`);
        }
      });
    }

    function handle(msg: InputMessage, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<WledState> | undefined, now) => transitionWled(saved, msg, device, now));
      // Its commands to WLED through the broker; readings for the
      // backlighting controller on its output.
      side.publish(result.publications);
      // One output: its messages together on it, as [[...]].
      const out = [
        ...result.readings.map((reading) => ({payload: undefined, ...reading})),
        ...result.lights.map((light) => ({payload: undefined, light}))
      ];
      if (out.length) send([out]);
      const state = result.state;
      if (state.online === false) node.status({fill: "grey", shape: "ring", text: "offline"});
      else if (state.power) node.status({fill: state.power === "on" ? "green" : "grey", shape: "dot", text: state.power});
      if (result.read) readOverHttp();
    }
    onInput(node, (msg, send) => {
      // WLED's messages come from the broker: an MQTT in node wired in
      // changes nothing.
      if (!side.fromBroker(msg)) handle(msg, send);
    });
  }

  RED.nodes.registerType("home-wled", HomeWled);
};

export = registerWled;
