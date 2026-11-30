"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {
  BUTTON_MODELS,
  NOT_A_PRESS,
  UNKNOWN_ACTION,
  normaliseZ2mButtonConfig,
  transitionZ2mButton,
  z2mButtonTopics,
  type Z2mButtonConfig,
  type Z2mButtonState
} from "../lib/z2m-button";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deviceBroker, deviceSide} from "./device-side";
import {inputNotice} from "./input-notice";
import type {BrokerNode} from "./mqtt-broker-link";

interface Z2mButtonNodeConfig extends NodeDef {
  baseTopic?: string;
  friendlyName?: string;
  model?: string;
  button?: string;
  // Node-RED's mqtt-broker node, to subscribe itself.
  broker?: string;
}

const registerZ2mButton: NodeInitializer = (RED) => {
  function HomeZ2mButton(this: Node, config: Z2mButtonNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let device: Z2mButtonConfig;
    let broker: BrokerNode | null;
    try {
      device = normaliseZ2mButtonConfig(config);
      broker = deviceBroker(RED, config.broker);
      if (!broker) throw new Error("choose its MQTT broker");
    } catch (error) {
      invalidConfig(node, error);
      // A model this version doesn't list is said on the status itself.
      const model = String(config.model ?? "").trim();
      if (model && !BUTTON_MODELS[model]) node.status({fill: "red", shape: "ring", text: `unsupported model ${model}`});
      return;
    }
    const trace = {area: "", component: "z2m-button"};
    node.status({fill: "grey", shape: "ring", text: "waiting for the device"});
    // An action the node won't send as a press: said once per deploy.
    const tell = inputNotice(node, trace);

    // Exactly its own topics: a friendly name can contain "/". A button can't
    // be asked for anything: it only reports its presses.
    const topics = z2mButtonTopics(device);
    const side = deviceSide(node, broker, topics.device, [topics.device, topics.availability], trace, (msg, send) => handle(msg, send));

    function handle(msg: InputMessage, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<Z2mButtonState> | undefined, now) => transitionZ2mButton(saved, msg, device, now));
      // One output: the switch policy's gestures and availability.
      if (result.outputs.length) send([result.outputs.map((output) => ({...output}))]);
      const state = result.state;
      if (state.online === false) node.status({fill: "grey", shape: "ring", text: "offline"});
      else if (state.last) node.status({fill: "green", shape: "dot", text: state.last});
      for (const entry of result.traces) {
        const action = String(entry.details.action ?? "");
        if (entry.reason === NOT_A_PRESS) {
          tell(NOT_A_PRESS, `${action} isn't a press: the switch policy has no gesture for it, so it isn't sent. ` +
            "Each model's presses are listed in the node's help", "not a press", {action}, false);
        } else if (entry.reason === UNKNOWN_ACTION) {
          tell(UNKNOWN_ACTION, `${action} isn't an action this node knows for ${BUTTON_MODELS[device.model]!.label}: it isn't ` +
            "sent. Check the Model setting", "unknown action", {action}, false);
        }
      }
    }
    onInput(node, (msg, send) => {
      // Its device's messages come from the broker: an MQTT in node wired in
      // changes nothing.
      if (!side.fromBroker(msg)) handle(msg, send);
    });
  }

  RED.nodes.registerType("home-device-z2m-button", HomeZ2mButton);
};

export = registerZ2mButton;
