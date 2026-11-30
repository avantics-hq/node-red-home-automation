"use strict";

// How a node says it won't act on an input (traced), or that an input it
// acted on is deprecated (its handling has its own trace): warned in the log
// once per reason per deploy, and, for the rest of the deploy, a short note
// after the node's own status ("on · 3h 59m left · topic by wire is
// deprecated"), as the motion and display deprecations show theirs. The
// node's own status is never hidden, so a wired message arriving often
// doesn't make it flicker. Never silent.

import type {Node, NodeStatus} from "node-red";
import {appendTrace, type TraceMetadata} from "../lib/bounded-trace";

// What a node that talks MQTT says when it has no Broker, which 7.0 requires
// (the inventory's D12-D14): once per deploy, in the log and on its status.
export const NO_BROKER = "no-broker";
export const STATUS_NODE_STARTUP = "status-node-startup";
export const NO_BROKER_NOTE = "choose a Broker before upgrading: 7.0 requires one";

export function noBrokerWarning(what: string): string {
  return `${what} without a Broker: 7.0 requires one for nodes that talk MQTT. Choose this node's Broker (Node-RED's ` +
    "MQTT broker node) before upgrading to 7.0, then remove the MQTT in and out nodes, and any Status node, wired to " +
    "it: a node upgraded without one can't publish that it is offline, and Home Assistant keeps showing its last state";
}

export const STATUS_NODE_STARTUP_WARNING = "a Status node's \"connected\" is this node's startup only without a Broker, which " +
  "7.0 removes: choose this node's Broker before upgrading to 7.0 (it runs its startup on each connect), then remove the " +
  "Status node";

export function inputNotice(node: Node, trace: TraceMetadata) {
  const warned = new Set<string>();
  // The notes in order of first appearance, and the node's own last status.
  const notes: string[] = [];
  let last: NodeStatus | null = null;
  let own: ((status: NodeStatus | string) => void) | null = null;

  const withNotes = (status: NodeStatus): NodeStatus => {
    if (!notes.length || typeof status.text !== "string" || !status.text) return status;
    return {...status, text: `${status.text} · ${notes.join(" · ")}`};
  };

  // Every status the node sets is remembered, and from the first note on
  // gets the notes; with none, it is set as it is.
  function follow() {
    own = node.status.bind(node);
    node.status = ((status: NodeStatus | string) => {
      if (typeof status === "string") return own!(status);
      last = status;
      own!(withNotes(status));
    }) as typeof node.status;
  }

  follow();
  // untilStatus: said when the node starts, before it may have a status the
  // notice has seen: the note waits for the node's next status rather than
  // hiding the one it set first.
  return function tell(reason: string, warning: string, note: string, details: Record<string, unknown> = {}, traced = true, untilStatus = false) {
    if (traced) appendTrace(node.context(), trace, [{event: "input", outcome: "ignored", reason, details}]);
    if (warned.has(reason)) return;
    warned.add(reason);
    node.warn(warning);
    // Two reasons can share a note (no Broker, and a Status node standing in
    // for one): shown once.
    if (!notes.includes(note)) notes.push(note);
    if (!last && untilStatus) return;
    // With no status of the node's own yet, the notes alone, once each; the
    // node's next status carries them after it.
    own!(last ? withNotes(last) : {fill: "yellow", shape: "ring", text: notes.join(" · ").replace(/^./, (first) => first.toUpperCase())});
  };
}
