"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {BACKLIGHTING_COMMAND_REMOVED, normaliseWledConfig, readWledState, transitionWled, wledTopics, type WledConfig, type WledState} from "../lib/wled";
import {safeReason} from "../lib/transports/http-json";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deviceBroker, deviceSide} from "./device-side";
import {inputNotice} from "./input-notice";
import {registerRenamed} from "./renamed";
import type {BrokerNode} from "./mqtt-broker-link";

interface WledNodeConfig extends NodeDef {
  deviceTopic?: string;
  // WLED's address, optional: to read its state over HTTP before it has
  // reported anything over MQTT.
  host?: string;
  // The light contract's id for it: required since 7.0.
  target?: string;
  // The WLED preset applied as it turns on; empty: just on.
  onPreset?: string | number;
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
      broker = deviceBroker(RED, config.broker);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "wled"};
    node.status({fill: "grey", shape: "ring", text: "waiting for the device"});
    const tell = inputNotice(node, trace);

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
          node.warn(`couldn't read WLED's state from ${device.host} (${reason}): it is read again at the next observe; until WLED reports, its light has no reading`);
        }
      });
    }

    function handle(msg: InputMessage, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<WledState> | undefined, now) => transitionWled(saved, msg, device, now));
      // Its commands to WLED through the broker; the light's readings on its
      // output, together as [[...]].
      side.publish(result.publications);
      if (result.lights.length) send([result.lights.map((light) => ({payload: undefined, light}))]);
      if (result.traces.some(({reason}) => reason === BACKLIGHTING_COMMAND_REMOVED)) {
        // compat: backlighting-device-messages
        tell(BACKLIGHTING_COMMAND_REMOVED, "a backlighting command (msg.backlightingCommand) was removed in 7.0 and isn't acted " +
          "on: set the backlighting controller's Drives to a light, with this node's Target, and wire it to this node and back",
          "backlighting command not used: send msg.light", {}, false);
      }
      const state = result.state;
      if (state.online === false) node.status({fill: "grey", shape: "ring", text: "offline"});
      else if (state.power) {
        // On at the preset it asked for, it says which.
        const preset = state.power === "on" && state.lightOn === true && state.lightPreset ? ` · preset ${state.lightPreset}` : "";
        node.status({fill: state.power === "on" ? "green" : "grey", shape: "dot", text: state.power + preset});
      }
      if (result.read) readOverHttp();
    }
    onInput(node, (msg, send) => {
      // WLED's messages come from the broker: an MQTT in node wired in
      // changes nothing.
      if (!side.fromBroker(msg)) handle(msg, send);
    });
  }

  RED.nodes.registerType("home-device-wled", HomeWled);
  // compat: renamed-types
  // Its name before 7.0, still working through 7.x.
  registerRenamed(RED, {oldType: "home-wled", newType: "home-device-wled"}, HomeWled as never);
};

export = registerWled;
