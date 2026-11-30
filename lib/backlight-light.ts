"use strict";

// The backlighting controller driving a light through the light contract
// (light-contract.ts) rather than its own device messages: its commands as
// msg.light for its Target, and the light's readings for that target as its
// own events. A backlight is the backlighting controller's alone: a room
// doesn't run the same light.
//
// Each command's id names its generation and attempt, and a light echoes the
// id on the reading that answers it, so a reading for an older generation is
// still rejected as stale. A reading that answers no command (a change made
// elsewhere, or an observe's answer) is the generation in hand.

import type {BacklightingCommand, BacklightingEvent} from "./backlighting-controller";
import type {LightReading, LightRoomMessage} from "./light-contract";

const ID = /^backlighting:(\d+):(\d+)$/;

export function backlightCommandId(command: Pick<BacklightingCommand, "generation" | "attempt">): string {
  return `backlighting:${command.generation}:${command.attempt}`;
}

// The generation a command id names, or null for another's id.
export function backlightIdGeneration(id: unknown): number | null {
  const match = typeof id === "string" ? ID.exec(id) : null;
  return match ? Number(match[1]) : null;
}

export function lightCommandFor(command: BacklightingCommand, target: string): LightRoomMessage {
  if (command.operation === "observe") return {kind: "observe", target, refresh: true};
  return {kind: "command", target, state: command.power === "on" ? "ON" : "OFF", source: "backlighting", id: backlightCommandId(command)};
}

// A light's reading as the controller's event, or null when it isn't for
// this target or tells it nothing (availability, a room's restyle answers).
export function backlightingEventFor(reading: LightReading, target: string, inHand: number): BacklightingEvent | null {
  if (reading.target !== target) return null;
  if (reading.kind === "observed") {
    return {kind: "observed", generation: backlightIdGeneration(reading.id) ?? inHand, power: reading.on ? "on" : "off", observedAt: reading.observedAt};
  }
  if (reading.kind === "command_result") {
    const generation = backlightIdGeneration(reading.id);
    if (generation === null) return null;
    return {kind: "command_result", generation, ok: reading.ok, ...(reading.reason ? {reason: reading.reason} : {})};
  }
  return null;
}
