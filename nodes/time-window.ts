"use strict";

// A daily window of fixed clock times (lib/time-window.ts) as a flow node:
// it sends as the window opens and closes, and its state as the flows start.
// One timer to its next change, worked out again at each, so it never drifts.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {normaliseTimeWindowConfig, startMessage, sunNote, windowAt, windowMessage, windowStatus, type TimeWindowConfig, type WindowState} from "../lib/time-window";
import type {HomeLocation} from "./home-location";
import {guarded, invalidConfig, onInput, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import {inputNotice} from "./input-notice";

interface TimeWindowNodeConfig extends NodeDef {
  // "time", "sunrise" or "sunset"; missing in a node saved before them: time.
  onKind?: string;
  onTime?: string;
  onOffset?: string | number;
  offKind?: string;
  offTime?: string;
  offOffset?: string | number;
  // A home location configuration node, for sunrise and sunset.
  location?: string;
  // window (missing: as saved before) or start; state (missing) or nothing.
  mode?: string;
  onStart?: string;
  // The days it opens on: sun,mon,...
  days?: string;
  // "1 Dec" and "6 Jan", or both empty for all year.
  fromDate?: string;
  toDate?: string;
  // boolean or scene.
  send?: string;
}

// A start whose timer fires later than this (the host asleep, the event loop
// stalled) is skipped, as a start missed while Node-RED was down is.
const LATE_START_MS = 5 * 60_000;

// setTimeout's longest wait, about 24.8 days: a later change is waited for in steps.
const MAX_WAIT_MS = 2_147_483_647;

const registerTimeWindow: NodeInitializer = (RED) => {
  function HomeTimeWindow(this: Node, config: TimeWindowNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let window: TimeWindowConfig;
    try {
      const location = typeof config.location === "string" && config.location
        ? RED.nodes.getNode(config.location) as (Node & Partial<HomeLocation>) | null : null;
      window = normaliseTimeWindowConfig(config, typeof location?.place === "function" ? location.place() : null);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const name = String(config.name ?? "").trim() || "time window";
    const tell = inputNotice(node, {area: "", component: "time-window"});
    let timer: ReturnType<typeof setTimeout> | undefined;
    // What it last sent: it sends only when that changes.
    let last: boolean | null = null;

    function show(state: WindowState, now: Date) {
      // Near the poles, a day with no sunrise or sunset doesn't open: it says so.
      const note = sunNote(window, now);
      const notes = [note, window.mode === "start" ? skipped : null].filter(Boolean);
      node.status({fill: state.open ? "green" : "grey", shape: state.open ? "dot" : "ring", text: windowStatus(state, now, window.mode) + notes.map((text) => ` · ${text}`).join("")});
    }

    // Its state now, sent if it changed (or `deploy`, or asked for again).
    // Start only: the start its timer waits for, and the last one skipped as late.
    let due: Date | null = null;
    let skipped: string | null = null;

    function check(send: Send, deploy: boolean, again = false) {
      const now = new Date();
      const state = windowAt(window, now);
      if (window.mode === "start") {
        // Its moment has come: one start. Never as the flows start, so a
        // restart never starts anything again.
        if (!deploy && due && now >= due) {
          const late = now.getTime() - due.getTime();
          if (late <= LATE_START_MS) {
            send(startMessage(window, state.next, now, name));
            skipped = null;
          } else {
            const at = `${String(due.getHours()).padStart(2, "0")}:${String(due.getMinutes()).padStart(2, "0")}`;
            skipped = `skipped the ${at} start: ${Math.round(late / 60_000)} min late`;
            node.warn(`${skipped} (the host asleep or busy?): a start isn't sent more than ${LATE_START_MS / 60_000} minutes late`);
          }
        }
        due = state.next;
      } else if (deploy || again || state.open !== last) {
        // A scene it started and hasn't ended (the off time passed while
        // Node-RED was down) is ended as it starts; one it didn't start
        // never is. Kept in its context, as the scene keeps its own.
        const started = node.context().get("sceneStarted") === true;
        // On start "nothing": as the flows start it sends nothing, but for
        // ending that scene, which closes what it left on.
        const silent = deploy && !again && window.onStart === "nothing";
        const msg = silent
          ? (started && !state.open ? windowMessage(window, state, now, name, false) : null)
          : windowMessage(window, state, now, name, deploy && !started);
        if (msg) send(msg);
        if (msg?.scene) node.context().set("sceneStarted", msg.scene.kind === "start");
        last = state.open;
      }
      show(state, now);
      clearTimeout(timer);
      if (state.next) {
        timer = setTimeout(guarded(node, () => check(node.send.bind(node), false)), Math.min(Math.max(state.next.getTime() - now.getTime(), 0), MAX_WAIT_MS));
      }
    }

    whenFlowsStarted(RED, node, () => check(node.send.bind(node), true));
    onInput(node, (msg: InputMessage, send) => {
      // Its state again, as at deploy: a scene's start while open, nothing while closed.
      if (msg.payload === "refresh" && window.mode === "start") {
        tell("refresh-start-only", "a start-only time window has no state to send again: it sends only at its On time", "refresh not used: start only");
      } else if (msg.payload === "refresh") check(send, true, true);
      else tell("input-not-understood", `a time window takes only msg.payload "refresh", which sends its state again; not ${JSON.stringify(msg.payload)}`, "input not understood");
    });
    node.on("close", (_removed: boolean, done: () => void) => {
      clearTimeout(timer);
      done();
    });
  }

  RED.nodes.registerType("home-house-time-window", HomeTimeWindow);
};

export = registerTimeWindow;
