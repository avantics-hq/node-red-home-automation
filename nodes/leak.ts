"use strict";

// The leak policy (lib/leak.ts) as a flow node: a leak reading or a clear
// in, msg.alert out.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {leakReading, leakStatus, normaliseLeakConfig, transitionLeak, type LeakConfig, type LeakEvent, type LeakState} from "../lib/leak";
import {invalidConfig, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {inputNotice} from "./input-notice";

const registerLeak: NodeInitializer = (RED) => {
  function HomeLeak(this: Node, config: NodeDef & {area?: string; severity?: string}) {
    RED.nodes.createNode(this, config);
    const node = this;
    let leak: LeakConfig;
    try {
      leak = normaliseLeakConfig(config, node.id);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: leak.area, component: "leak"};
    const tell = inputNotice(node, trace);
    const show = (state: LeakState) => {
      const status = leakStatus(state);
      node.status({fill: status.fill, shape: "dot", text: status.text});
    };
    // Latched across a restart: what its context holds.
    const saved = node.context().get("state") as Partial<LeakState> | undefined;
    if (saved?.raised) show({reading: saved.reading ?? null, raised: saved.raised});

    function process(event: LeakEvent, send: Send) {
      const result = runReducer(node, trace, (state: Partial<LeakState> | undefined, now) => transitionLeak(state, event, leak, now));
      if (result.alerts.length) send([result.alerts.map((alert) => ({topic: alert.id, payload: alert.kind, alert}))]);
      show(result.state);
      if (result.refused) {
        tell("clear-refused", `${leak.name}: the leak alert can't be cleared while the sensor is ${result.refused}; clear it once it reads dry`,
          `clear refused: ${result.refused}`, {}, false);
      }
    }

    onInput(node, (msg: InputMessage, send) => {
      if (msg.payload === "clear") {
        process({kind: "clear"}, send);
        return;
      }
      const reading = leakReading(msg.payload);
      if (reading === null) {
        tell("not-leak", `a leak policy takes msg.payload "wet", "dry", "unavailable", true (wet) or false (dry), or "clear" from a person; not ${JSON.stringify(msg.payload)}`,
          "input not understood");
        return;
      }
      process({kind: "reading", reading}, send);
    });
  }

  RED.nodes.registerType("home-alerts-leak", HomeLeak);
};

export = registerLeak;
