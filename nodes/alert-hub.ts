"use strict";

// The alert hub (lib/alert-hub.ts) as a flow node: msg.alert in from any
// policy or flow; notifications on its first output, the active list on its
// second. Its timing runs on its own timer; quiet hours follow its house
// schedule, when it has one.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {activeList, normaliseAlertHubConfig, notificationText, transitionAlertHub, type AlertHubConfig, type HubEvent, type HubState} from "../lib/alert-hub";
import {guarded, invalidConfig, objectField, onInput, runReducer, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import {inputNotice} from "./input-notice";
import {referencedSchedule} from "./shared-schedule";

interface AlertHubNodeConfig extends NodeDef {
  houseSchedule?: string | null;
  flapMinutes?: string | number;
  urgentEveryMinutes?: string | number;
  urgentRepeats?: string | number;
  warningEveryMinutes?: string | number;
  warningRepeats?: string | number;
  infoEveryMinutes?: string | number;
  infoRepeats?: string | number;
}

const TICK_MS = 60_000;

const registerAlertHub: NodeInitializer = (RED) => {
  function HomeAlertHub(this: Node, config: AlertHubNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let hub: AlertHubConfig;
    const {schedule: house, missing} = referencedSchedule(RED, config.houseSchedule);
    try {
      if (missing) throw new Error("its house schedule isn't running: choose one, or none for no quiet hours");
      hub = normaliseAlertHubConfig(config as unknown as Record<string, unknown>);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "alert-hub"};
    const tell = inputNotice(node, trace);
    let timer: ReturnType<typeof setInterval> | undefined;

    function process(event: HubEvent, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<HubState> | undefined, now) => transitionAlertHub(saved, event, hub, house ? house.schedule() : null, now));
      const told = result.notifications.map((alert) => ({topic: alert.id ?? "summary", payload: notificationText(alert), alert}));
      const list = activeList(result.state);
      if (told.length || result.changed) send([told.length ? told : null, result.changed ? {topic: "alerts", payload: list} : null]);
      const waiting = list.filter((alert) => !alert.acknowledged).length;
      node.status({fill: list.length ? "yellow" : "green", shape: result.state.quiet ? "ring" : "dot",
        text: (list.length ? `${list.length} active${waiting < list.length ? ` · ${list.length - waiting} acknowledged` : ""}` : "no alerts") + (result.state.quiet ? " · quiet hours" : "")});
    }

    onInput(node, (msg: InputMessage, send) => {
      const alert = objectField<Record<string, unknown>>(msg, "alert");
      if (!alert) {
        tell("not-alert", "the alert hub takes msg.alert: raised, cleared or acknowledge", "input not understood");
        return;
      }
      process({kind: "alert", alert}, send);
    });
    // As the flows start: the list again, nothing told; then its own timer.
    whenFlowsStarted(RED, node, () => {
      process({kind: "start"}, node.send.bind(node));
      timer = setInterval(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), TICK_MS);
    });
    node.on("close", (_removed: boolean, done: () => void) => {
      clearInterval(timer);
      done();
    });
  }

  RED.nodes.registerType("home-alerts-hub", HomeAlertHub);
};

export = registerAlertHub;
