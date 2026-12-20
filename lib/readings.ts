"use strict";

// The readings contract: how a sensor's reading travels between nodes. It
// extends the {source, payload} messages the package's sensor readings
// already use (motion, presence, illuminance, contact, leak), so a consumer
// that reads only those two keeps working:
//
//   a value:        {source, payload, unit, observedAt, first}
//   availability:   {source, payload: null, available, observedAt}
//
// - source says what is measured; payload is the value. A scalar source
//   states its unit (READING_UNITS) and its values are only ever in it: a
//   reading in another unit is refused, never converted.
// - observedAt (ISO) is when the device measured or reported it. A reading
//   without one (the older shape) is taken as observed when it arrives.
// - first is true on a device's first reading after its node starts, so a
//   consumer knows a value is current, not left from before.
// - available: false says the device can't be read now (its payload is
//   null); true says it can again. A value implies it's available.
//
// Why not the device contract's {kind: "observed", ..., observedAt}: its
// consumers are owners of one device; sensor readings feed policies that
// already take {source, payload}. Adding fields keeps both working; the two
// can converge in a later major version.

// Each scalar source and its unit. Humidity, moisture, rain and the rest
// join here with theirs.
export const READING_UNITS = {
  temperature: "°C"
} as const;

export type ScalarSource = keyof typeof READING_UNITS;

export interface ScalarReading {
  source: ScalarSource;
  payload: number;
  unit: string;
  observedAt: string;
  first: boolean;
}

export interface ReadingAvailability {
  source: ScalarSource;
  payload: null;
  available: boolean;
  observedAt: string;
}

export function scalarReading(source: ScalarSource, value: number, observedAt: string, first: boolean): ScalarReading {
  return {source, payload: value, unit: READING_UNITS[source], observedAt, first};
}

export function readingAvailability(source: ScalarSource, available: boolean, observedAt: string): ReadingAvailability {
  return {source, payload: null, available, observedAt};
}

export type ParsedReading =
  | {kind: "value"; value: number; observedAt: string | null; first: boolean}
  | {kind: "availability"; available: boolean; observedAt: string | null}
  | {kind: "refused"; reason: "not-a-number" | "wrong-unit" | "wrong-source"; detail: string};

// A message as one source's reading: its value or availability, refused
// when it says that source but isn't one, or another source's; null when
// it has no source at all (not a reading).
export function parseReading(msg: {source?: unknown; payload?: unknown; unit?: unknown; observedAt?: unknown; first?: unknown; available?: unknown},
  source: ScalarSource): ParsedReading | null {
  if (msg.source === undefined) return null;
  if (msg.source !== source) return {kind: "refused", reason: "wrong-source", detail: String(msg.source)};
  const observedAt = typeof msg.observedAt === "string" && Number.isFinite(Date.parse(msg.observedAt)) ? new Date(msg.observedAt).toISOString() : null;
  if (typeof msg.available === "boolean" && (msg.available === false || msg.payload === null || msg.payload === undefined)) {
    return {kind: "availability", available: msg.available, observedAt};
  }
  if (msg.unit !== undefined && msg.unit !== READING_UNITS[source]) {
    return {kind: "refused", reason: "wrong-unit", detail: String(msg.unit)};
  }
  if (typeof msg.payload !== "number" || !Number.isFinite(msg.payload)) {
    return {kind: "refused", reason: "not-a-number", detail: typeof msg.payload === "string" ? JSON.stringify(msg.payload) : String(msg.payload)};
  }
  return {kind: "value", value: msg.payload, observedAt, first: msg.first === true};
}
