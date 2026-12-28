"use strict";

// A daily window of fixed clock times (lib/time-window.ts) as a flow node:
// it sends as the window opens and closes, and its state as the flows start.
// One timer to its next change, worked out again at each, so it never drifts.
// With a house schedule time, it follows every change of the schedule's times
// at once, as a timer's change, not as a start.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {LATE_START_MS, closedNote, lateStart, normaliseTimeWindowConfig, onToday, startMessage, wantsSchedule, windowAt, windowMessage, windowStatus, type TimeWindowConfig, type WindowState} from "../lib/time-window";
import type {HomeLocation} from "./home-location";
import {invalidConfig, onInput, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import {deadlineTimer} from "./deadline-timer";
import {inputNotice} from "./input-notice";
import {referencedSchedule} from "./shared-schedule";

interface TimeWindowNodeConfig extends NodeDef {
  // compat: lasting-defaults
  // "time", "sunrise", "sunset" or "schedule"; missing in a node saved before them: time.
  onKind?: string;
  onTime?: string;
  // With "schedule": which of its times, "wake" or "bed".
  onScheduleTime?: string;
  onOffset?: string | number;
  offKind?: string;
  offTime?: string;
  offScheduleTime?: string;
  offOffset?: string | number;
  // A home location configuration node, for sunrise and sunset.
  location?: string;
  // A house schedule configuration node, for its times.
  houseSchedule?: string;
  // compat: lasting-defaults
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

const registerTimeWindow: NodeInitializer = (RED) => {
  function HomeTimeWindow(this: Node, config: TimeWindowNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let window: TimeWindowConfig;
    const {schedule: house, missing} = referencedSchedule(RED, config.houseSchedule);
    try {
      if (missing && wantsSchedule(config)) throw new Error("its house schedule isn't running: choose another, or another kind of time");
      const location = typeof config.location === "string" && config.location
        ? RED.nodes.getNode(config.location) as (Node & Partial<HomeLocation>) | null : null;
      window = normaliseTimeWindowConfig(config, typeof location?.place === "function" ? location.place() : null, house?.schedule() ?? null);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const name = String(config.name ?? "").trim() || "time window";
    const tell = inputNotice(node, {area: "", component: "time-window"});
    // One timer to its next change, worked out again at each.
    const timer = deadlineTimer(node, () => check(node.send.bind(node), false));
    // What it last sent: it sends only when that changes.
    let last: boolean | null = null;
    // Until the flows start it sends nothing, even for a schedule change.
    let started = false;

    function show(state: WindowState, now: Date) {
      // Near the poles, a day with no sunrise or sunset doesn't open, nor one
      // whose schedule times leave On and Off together: it says so.
      const note = closedNote(window, now);
      const notes = [note, window.mode === "start" ? skipped : null].filter(Boolean);
      node.status({fill: state.open ? "green" : "grey", shape: state.open ? "dot" : "ring", text: windowStatus(state, now, window.mode) + notes.map((text) => ` · ${text}`).join("")});
    }

    // Its state now, sent if it changed (or `deploy`, or asked for again).
    // Start only: the start its timer waits for, the last one skipped as
    // late, and the last one sent: one start a day, however its time moves.
    let due: Date | null = null;
    let skipped: string | null = null;
    let lastStart: Date | null = null;
    const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

    // `moved`: the schedule's times changed.
    function check(send: Send, deploy: boolean, again = false, moved = false) {
      const now = new Date();
      const state = windowAt(window, now);
      if (window.mode === "start") {
        const today = moved ? onToday(window, now) : null;
        // Its moment has come: one start. Never as the flows start, so a
        // restart never starts anything again.
        if (!deploy && due && now >= due) {
          const late = lateStart(due, now);
          if (!late) {
            send(startMessage(window, state.next, now, name));
            lastStart = due;
          } else node.warn(`${late} (the host asleep or busy?): a start isn't sent more than ${LATE_START_MS / 60_000} minutes late`);
          skipped = late;
        } else if (today && today <= now && due && due > now && sameDay(due, now)) {
          // The schedule moved today's start, still to come (so not yet
          // sent), to now or earlier: it's that time already, so it starts now.
          send(startMessage(window, state.next, now, name));
          lastStart = today;
          skipped = null;
        }
        // Its time moved later the same day, after that day's start: the next day's.
        if (state.next && lastStart && sameDay(state.next, lastStart)) state.next = windowAt(window, state.next).next;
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
      timer.at(state.next ? state.next.getTime() : null);
    }

    whenFlowsStarted(RED, node, () => {
      started = true;
      check(node.send.bind(node), true);
    });
    if (house && window.schedule) {
      // New schedule times: worked out again at once, sending only a change.
      const stop = house.subscribe((times) => {
        window = {...window, schedule: times};
        if (started) check(node.send.bind(node), false, false, true);
      });
      node.on("close", () => stop());
    }
    onInput(node, (msg: InputMessage, send) => {
      // Its state again, as at deploy: a scene's start while open, nothing while closed.
      if (msg.payload === "refresh" && window.mode === "start") {
        tell("refresh-start-only", "a start-only time window has no state to send again: it sends only at its On time", "refresh not used: start only");
      } else if (msg.payload === "refresh") check(send, true, true);
      else tell("input-not-understood", `a time window takes only msg.payload "refresh", which sends its state again; not ${JSON.stringify(msg.payload)}`, "input not understood");
    });
  }

  RED.nodes.registerType("home-house-time-window", HomeTimeWindow);
};

export = registerTimeWindow;
