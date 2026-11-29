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
  return function tell(reason: string, warning: string, note: string, details: Record<string, unknown> = {}, traced = true) {
    if (traced) appendTrace(node.context(), trace, [{event: "input", outcome: "ignored", reason, details}]);
    if (warned.has(reason)) return;
    warned.add(reason);
    node.warn(warning);
    notes.push(note);
    own!(withNotes(last ?? {fill: "yellow", shape: "ring", text: note.replace(/^./, (first) => first.toUpperCase())}));
  };
}
