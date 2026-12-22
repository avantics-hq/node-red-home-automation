"use strict";

// A request loop's timer (lib/request-core.ts) on the shared deadline timer:
// it wakes for the operation in flight's next read-back or its deadline,
// whichever comes first, and for nothing when none is in flight. Cleared
// when the node closes.

import type {Node} from "node-red";
import {requestWakeAt, type RequestSlot} from "../lib/request-core";
import {deadlineTimer} from "./deadline-timer";

export interface RequestTimer {
  // Set again after each change to the slot.
  follow(slot: RequestSlot): void;
}

export function requestTimer(node: Node, onDue: () => void): RequestTimer {
  const timer = deadlineTimer(node, () => onDue());
  return {follow: (slot) => timer.at(requestWakeAt(slot))};
}
