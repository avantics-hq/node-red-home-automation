"use strict";

// An independent room temperature for the heating node: a readings
// contract temperature (lib/readings.ts) from any device node, such as an
// air quality monitor or a probe, beside the receiver's own. Kept apart
// from the receiver's: the receiver reports what its thermostat tells it,
// this is what a sensor of the user's choosing measures.

import {SOURCE_UNITS, convertUnit, parseReading} from "./readings";

export interface RoomReading {
  // °C; null while it can't be read.
  temperatureC: number | null;
  observedAt: string;
  available: boolean;
}

export type RoomInput =
  | {kind: "value"; temperatureC: number; observedAt: string | null}
  | {kind: "availability"; available: boolean; observedAt: string | null}
  // Another of a device's measurements (humidity, CO₂ ...): a reading, but not this node's.
  | {kind: "other-measurement"; source: string}
  | {kind: "refused"; reason: "not-a-number" | "wrong-unit" | "wrong-source"; detail: string};

// A message as the room temperature: a temperature reading or its
// availability; another contract source, quietly not this node's; another
// source, refused. null: not a reading at all (msg.heating, or no source).
export function roomInput(msg: {heating?: unknown; source?: unknown; payload?: unknown; unit?: unknown; observedAt?: unknown; available?: unknown}): RoomInput | null {
  if (msg.heating !== undefined || msg.source === undefined) return null;
  if (typeof msg.source === "string" && msg.source !== "temperature" && Object.hasOwn(SOURCE_UNITS, msg.source)) {
    return {kind: "other-measurement", source: msg.source};
  }
  const parsed = parseReading(msg, "temperature")!;
  if (parsed.kind === "value") return {kind: "value", temperatureC: convertUnit(parsed.value, parsed.unit, "celsius"), observedAt: parsed.observedAt};
  return parsed;
}

export function restoreRoom(saved: unknown): RoomReading | null {
  const value = saved && typeof saved === "object" ? saved as Partial<RoomReading> : null;
  return value && (typeof value.temperatureC === "number" || value.temperatureC === null) && typeof value.observedAt === "string" && typeof value.available === "boolean"
    ? {temperatureC: value.temperatureC, observedAt: value.observedAt, available: value.available} : null;
}

// A reading or availability taken at its own time (else now). Never back in
// time: one older than what's kept changes nothing (out of order). While it
// can't be read its value is dropped, so an old one isn't shown as current.
export function takeRoom(room: RoomReading | null, input: Extract<RoomInput, {kind: "value" | "availability"}>, now: string): {room: RoomReading | null; taken: boolean} {
  const observedAt = input.observedAt ?? now;
  if (room && Date.parse(observedAt) < Date.parse(room.observedAt)) return {room, taken: false};
  if (input.kind === "value") return {room: {temperatureC: input.temperatureC, observedAt, available: true}, taken: true};
  return {room: input.available ? {temperatureC: room?.available ? room.temperatureC : null, observedAt: room?.available ? room.observedAt : observedAt, available: true}
    : {temperatureC: null, observedAt, available: false}, taken: true};
}

// The room temperature now: null when unknown, unavailable, or older than
// staleMs (the node's Stale after; 0: never stale).
export function roomNow(room: RoomReading | null, nowMs: number, staleMs: number): number | null {
  if (!room || !room.available || room.temperatureC === null) return null;
  if (staleMs > 0 && nowMs - Date.parse(room.observedAt) >= staleMs) return null;
  return room.temperatureC;
}

// When the room temperature next goes stale with no message.
export function roomRecheckAt(room: RoomReading | null, staleMs: number): number | null {
  if (!room || !room.available || room.temperatureC === null || staleMs <= 0) return null;
  return Date.parse(room.observedAt) + staleMs;
}
