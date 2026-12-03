"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {normaliseZ2mLightConfig, transitionZ2mLight, z2mLightTopics, type Z2mLightConfig, type Z2mLightState} from "../lib/z2m-light-adapter";
import {guarded, invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deviceBroker, deviceSide} from "./device-side";
import {registerRenamed} from "./renamed";
import type {BrokerNode} from "./mqtt-broker-link";

interface Z2mLightNodeConfig extends NodeDef {
  target?: string;
  baseTopic?: string;
  friendlyName?: string;
  group?: boolean | string;
  // Node-RED's mqtt-broker node, to subscribe and publish itself.
  broker?: string;
}

// How long a group waits for its state before its status says why it may
// have none.
const GROUP_HINT_MS = 30_000;

const registerZ2mLight: NodeInitializer = (RED) => {
  function HomeZ2mLight(this: Node, config: Z2mLightNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let light: Z2mLightConfig;
    let broker: BrokerNode | null;
    try {
      // Its start: a group answers a refresh only from a report received since.
      light = {...normaliseZ2mLightConfig(config), startedAt: Date.now()};
      broker = deviceBroker(RED, config.broker);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "z2m-light"};
    node.status({fill: "grey", shape: "ring", text: light.group ? "group · waiting for its state" : "waiting for the device"});
    // A group can't be asked for its state, so after a restart it has none
    // until it changes, unless Zigbee2MQTT retains it: say so if nothing
    // has come by then.
    let reported = false;
    const hint = light.group ? setTimeout(guarded(node, () => {
      if (!reported) node.status({fill: "yellow", shape: "ring", text: "group · no state yet: set retain: true for it in Zigbee2MQTT"});
    }), GROUP_HINT_MS) : undefined;
    node.on("close", (_removed: boolean, done: () => void) => {
      clearTimeout(hint);
      done();
    });

    // With a broker, it reads its device on each connect, reconnects
    // included, through its own observe: after a restart nothing reported it
    // while it was away, and the controller acts on the reading as on one it
    // asked for.
    // Exactly its own topics: a friendly name can contain "/", so <name>/#
    // would take in other devices' too.
    const topics = z2mLightTopics(light);
    const side = deviceSide(node, broker, topics.device, [topics.device, topics.set, ...(light.group ? [] : [topics.availability])],
      trace, (msg, send) => handle(msg, send),
      // A group can't be asked (traced, as for the room's observe).
      () => handle({light: {kind: "observe", target: light.target}} as InputMessage, node.send.bind(node)));

    function handle(msg: InputMessage, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<Z2mLightState> | undefined, now) => {
        const decided = transitionZ2mLight(saved, msg, light, now);
        // Another light's command: nothing to keep or trace, and the result
        // still says it was ignored.
        return decided.ignored ? {...decided, state: saved ?? decided.state, traces: []} : decided;
      }) as ReturnType<typeof transitionZ2mLight>;
      if (result.ignored) return;
      // MQTT publications for the device: to the broker, or on output 1 for
      // an MQTT out node; readings for the room controller on output 2.
      // Its commands to the device, through its Broker. Its outputs since 7.0
      // (renamed): readings first; the old type puts back its quiet output 1.
      side.publish(result.publications);
      const outputs = [
        result.readings.length ? result.readings.map((reading) => ({payload: undefined, light: reading})) : null
      ];
      if (outputs.some((output) => output !== null)) send(outputs);
      if (result.readings.some((reading) => reading.kind === "observed")) reported = true;
      const state = result.state;
      if (state.online === false) {
        node.status({fill: "grey", shape: "ring", text: "offline"});
      } else if (state.report) {
        const values = [
          typeof state.report.brightness === "number" ? Math.round(state.report.brightness * 100 / 254) + "%" : "",
          typeof state.report.color_temp === "number" && state.report.color_temp > 0 ? Math.round(1_000_000 / state.report.color_temp) + "K" : ""
        ].filter(Boolean).join(" ");
        node.status({fill: state.report.on ? "green" : "grey", shape: "dot", text: (state.report.on ? "on" : "off") + (state.report.on && values ? " · " + values : "")});
      }
    }
    onInput(node, (msg, send) => {
      // With a broker, its device's messages come from the broker: an MQTT
      // in or a Status node still wired in changes nothing.
      if (!side.fromBroker(msg)) handle(msg, send);
    });
  }

  RED.nodes.registerType("home-device-z2m-light", HomeZ2mLight);
  // Its name before 7.0, still working through 7.x.
  registerRenamed(RED, {oldType: "home-z2m-light", newType: "home-device-z2m-light", droppedFirstOutput: true}, HomeZ2mLight as never);
};

export = registerZ2mLight;
