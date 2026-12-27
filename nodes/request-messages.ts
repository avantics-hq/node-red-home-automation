"use strict";

// A request's own message, kept so its final answer goes out on it, as
// Node-RED's nodes pass a message on: whatever the caller put on it (such as
// link call's msg._linkSource) comes back with msg.answer. In memory only,
// by request ID; a controller's reducer and saved state know nothing of it.
//
// Only the final answer goes on the request's message: link call takes one
// return per call. An answer that isn't final (accepted) goes on a new
// message, as does every answer to a request that came without its message
// (Home Assistant's, or one in hand across a redeploy, whose message is
// gone). They are the node's own, so they go with it on a redeploy.

import type {NodeMessage} from "node-red";
import {isFinal, type RequestAnswer} from "../lib/request-core";
import type {InputMessage} from "./adapter";

// The most request messages a controller keeps while their answers are on
// the way; past it, the oldest is let go, and its final answer goes on a new
// message.
export const KEPT_MAX = 64;

export interface RequestMessages {
  // Handles a message carrying a request with this ID (the caller's; null
  // for none): an answer to it while handle runs goes on it if final, and
  // it is kept for its final answer if not.
  take<T>(requestId: unknown, msg: InputMessage, handle: () => T): T;
  // The message an answer goes out on: the request's own, with the fields
  // set, for its final answer; else a new one.
  answer(answer: RequestAnswer, fields: Record<string, unknown>): NodeMessage;
}

export function requestMessages(max = KEPT_MAX): RequestMessages {
  const kept = new Map<string, InputMessage>();
  // The message in hand while take runs, until an answer uses or keeps it.
  let arriving: {requestId: string; msg: InputMessage} | null = null;

  return {
    take(requestId, msg, handle) {
      const outer = arriving;
      arriving = typeof requestId === "string" && requestId ? {requestId, msg} : null;
      try {
        return handle();
      } finally {
        arriving = outer;
      }
    },
    answer(answer, fields) {
      const id = answer.requestId;
      const inHand = arriving?.requestId === id ? arriving : null;
      if (!isFinal(answer.outcome)) {
        // Taken, and on its way: keep its message for the final answer.
        if (inHand) {
          arriving = null;
          kept.delete(id);
          kept.set(id, inHand.msg);
          if (kept.size > max) kept.delete(kept.keys().next().value!);
        }
        return {payload: undefined, ...fields, answer};
      }
      // Answered at once: on the message in hand. Otherwise on the one kept.
      const own = inHand?.msg ?? kept.get(id);
      kept.delete(id);
      if (inHand) arriving = null;
      if (!own) return {payload: undefined, ...fields, answer};
      return Object.assign(own, fields, {answer});
    }
  };
}
