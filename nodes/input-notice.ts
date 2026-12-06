"use strict";

// compat: lasting-history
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
// 7.0: the reason a node that talks MQTT without a Broker is an invalid
// configuration.
export const NO_BROKER_REQUIRED = "choose its MQTT broker: 7.0 requires one for nodes that talk MQTT";
// 7.0 (E1): a logic node set to publish without a Broker keeps running its
// job, publishing nothing, and says so: once in the log, and on its status.
export const NOT_PUBLISHING = "not-publishing";
export const NOT_PUBLISHING_NOTE = "not publishing: choose a Broker";
export const NOT_PUBLISHING_WARNING = "Publish is on but this node has no Broker, so it publishes nothing and reads no set " +
  "topics: since 7.0 a node talks MQTT only through its Broker. It keeps running the rest of its job. Choose its Broker, " +
  "or set Publish to Don't publish";
// 7.0: a Status node's message is never a node's startup.
export const STATUS_NODE_REFUSED = "a Status node's message isn't used: since 7.0 a node runs its startup as its Broker " +
  "connects. Remove the Status node";

export type Tell = (reason: string, warning: string, note: string, details?: Record<string, unknown>, traced?: boolean, untilStatus?: boolean) => void;

// One notice per node, whoever asks for it (the node itself, or runReducer
// showing a reducer's refusal): one set of notes on its status, and one
// warning per reason per deploy.
const notices = new WeakMap<Node, Tell>();

export function inputNotice(node: Node, trace: TraceMetadata): Tell {
  const existing = notices.get(node);
  if (existing) return existing;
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
  const tell: Tell = (reason, warning, note, details = {}, traced = true, untilStatus = false) => {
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
  notices.set(node, tell);
  return tell;
}
