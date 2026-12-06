"use strict";

// One timer to a deadline, for a node that waits for its next change (a time
// window's open or close, a scene's end, a pause running out): set again at
// each change, cleared when the node closes, and told how late it fired. A
// deadline further off than setTimeout can wait (about 24.8 days) is waited
// for in steps; one in the past fires at once.

import type {Node} from "node-red";
import {guarded} from "./adapter";

// setTimeout's longest wait: anything longer fires at once.
export const MAX_WAIT_MS = 2 ** 31 - 1;

export interface DeadlineTimer {
  // Waits for `at` (ms since the epoch), replacing any deadline before; null
  // waits for nothing.
  at(at: number | null): void;
}

// `onDue` gets how late the timer fired, in ms (0 or more): a host asleep or
// an event loop stalled shows here.
export function deadlineTimer(node: Node, onDue: (lateMs: number) => void): DeadlineTimer {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  node.on("close", (_removed: boolean, done: () => void) => {
    closed = true;
    clearTimeout(timer);
    done();
  });
  function arm(due: number) {
    timer = setTimeout(guarded(node, () => {
      timer = undefined;
      const now = Date.now();
      if (now < due) arm(due);
      else onDue(now - due);
    }), Math.min(MAX_WAIT_MS, Math.max(0, due - Date.now())));
  }
  return {
    at(due) {
      clearTimeout(timer);
      timer = undefined;
      if (due !== null && !closed) arm(due);
    }
  };
}
