"use strict";

// The display controller's screen as a cover: its screen commands become the
// neutral cover contract's (msg.cover_command), for a cover device node such
// as shelly cover, and that node's readings (msg.cover) become the
// controller's screen readings. Pure: the node sends and receives.
//
// The cover contract reads a position, so the screen must know where it is
// (a Shelly cover calibrated for positions). Its own close always runs to
// the end, which restores a position the screen has lost.

import type {DisplayCommand, DisplayMessage} from "./display-mode-controller";
import {isObject} from "./mqtt-message";

export interface SentScreenCommand {
  operation: string;
}

export function screenCoverCommand(command: DisplayCommand): Record<string, unknown> | null {
  const common = {requestId: command.requestId, generation: command.generation, attempt: command.attempt};
  if (command.operation === "query_position") return {operation: "observe", ...common};
  if (command.operation === "open" && typeof command.position === "number") {
    return {operation: "set_position", position: command.position, ...common};
  }
  if (command.operation === "open" || command.operation === "close") return {operation: command.operation, ...common};
  return null;
}

// A cover reading as the controller reads its screen; null for one that
// says nothing it needs (a success, availability). A failure answers the
// last screen command sent, as the cover node tracks only its last one
// (the controller's generation is its request's, shared by its commands).
export function screenFromCover(event: unknown, sent: SentScreenCommand | null): DisplayMessage | null {
  if (!isObject(event)) return null;
  if (event.kind === "observed" && typeof event.position === "number") {
    const position = event.position;
    const state = event.motion === "opening" || event.motion === "closing" ? event.motion
      : position >= 100 ? "open" : position <= 0 ? "closed" : "stopped";
    return {display: {kind: "observed", device: "screen", position, state, source: "device",
      ...(typeof event.observedAt === "string" ? {observedAt: event.observedAt} : {})}};
  }
  if (event.kind === "command_result" && event.ok === false) {
    const generation = Number(event.generation);
    return {display: {kind: "transport_failed", device: "screen",
      operation: sent?.operation ?? "query_position",
      generation, reason: typeof event.reason === "string" ? event.reason : "cover-failed"}};
  }
  return null;
}
