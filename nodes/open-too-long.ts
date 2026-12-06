"use strict";

// The open too long policy (lib/open-too-long.ts) as a flow node: a contact
// in, msg.alert out. Its clock runs on its own timer.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {contactReading} from "../lib/contact";
import {normaliseOpenTooLongConfig, openTooLongStatus, transitionOpenTooLong, type OpenTooLongConfig, type OpenTooLongEvent, type OpenTooLongState} from "../lib/open-too-long";
import {guarded, invalidConfig, onInput, runReducer, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import {inputNotice} from "./input-notice";
import {referencedSchedule} from "./shared-schedule";

interface OpenTooLongNodeConfig extends NodeDef {
  area?: string;
  minutes?: string | number;
  severity?: string;
  atBedtime?: boolean | string;
  beforeBedtime?: string | number;
  houseSchedule?: string | null;
}

const TICK_MS = 60_000;

const registerOpenTooLong: NodeInitializer = (RED) => {
  function HomeOpenTooLong(this: Node, config: OpenTooLongNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let policy: OpenTooLongConfig;
    const {schedule: house, missing} = referencedSchedule(RED, config.houseSchedule);
    try {
      if (missing) throw new Error("its house schedule isn't running: choose one, or none");
      policy = normaliseOpenTooLongConfig(config, node.id);
      if (policy.atBedtime && !house) throw new Error("At bedtime needs a house schedule, for its bed and wake times");
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: policy.area, component: "open-too-long"};
    const tell = inputNotice(node, trace);
    let timer: ReturnType<typeof setInterval> | undefined;

    function process(event: OpenTooLongEvent, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<OpenTooLongState> | undefined, now) =>
        transitionOpenTooLong(saved, event, policy, house ? house.schedule() : null, now));
      if (result.alerts.length) send([result.alerts.map((alert) => ({topic: alert.id, payload: alert.kind, alert}))]);
      const status = openTooLongStatus(result.state, policy, new Date());
      node.status({fill: status.fill, shape: "dot", text: status.text});
    }

    onInput(node, (msg: InputMessage, send) => {
      const state = contactReading(msg.payload);
      if (state === null) {
        tell("contact-unreadable", `a contact must be "open", "closed", "unavailable", true (open) or false (closed) in msg.payload, not ${JSON.stringify(msg.payload)}`,
          "contact not understood");
        return;
      }
      process({kind: "contact", state}, send);
    });
    // Its clock, from the flows' start: a contact open before a restart
    // carries on from its context.
    whenFlowsStarted(RED, node, () => {
      process({kind: "tick"}, node.send.bind(node));
      timer = setInterval(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), TICK_MS);
    });
    node.on("close", (_removed: boolean, done: () => void) => {
      clearInterval(timer);
      done();
    });
  }

  RED.nodes.registerType("home-alerts-open-too-long", HomeOpenTooLong);
};

export = registerOpenTooLong;
