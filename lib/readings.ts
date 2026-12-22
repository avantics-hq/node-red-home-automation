"use strict";

// The readings contract: how a sensor's reading travels between nodes. It
// extends the {source, payload} messages the package's sensor readings
// already use (motion, presence, illuminance, contact, leak), so a consumer
// that reads only those two keeps working:
//
//   a value:        {source, payload, unit, observedAt}
//   availability:   {source, payload: null, available, observedAt}
//
// - source says what is measured; payload is the value; unit names its
//   unit by a code from UNITS. A reading can be in any unit of its source's
//   quantity (a temperature in celsius or fahrenheit); a consumer that needs
//   one converts with convertUnit. A unit of another quantity is refused. A
//   reading without a unit is in its source's default (SOURCE_UNITS).
// - observedAt (ISO) is when the device took the reading: its own time
//   where it says one (such as Zigbee2MQTT's last_seen), else when the
//   device node got it. A consumer judges how fresh a reading is from it,
//   against its own start or a maximum age. A reading without one (the
//   older shape) is taken as observed when it arrives. Device nodes don't
//   pass retained replays on as readings.
// - available: false says the device can't be read now (its payload is
//   null); true says it can again. A value implies it's available.
//
// Why not the device contract's {kind: "observed", ..., observedAt}: its
// consumers are owners of one device; sensor readings feed policies that
// already take {source, payload}. Adding fields keeps both working; the two
// can converge in a later major version.

// Every unit a reading can be in: a stable code in messages; its label and
// what it measures here, not in each message.
export const UNITS = {
  celsius: {label: "°C", quantity: "temperature"},
  fahrenheit: {label: "°F", quantity: "temperature"},
  percent: {label: "%", quantity: "ratio"},
  lux: {label: "lx", quantity: "illuminance"},
  watt: {label: "W", quantity: "power"},
  // A gas's share of the air, by volume.
  ppm: {label: "ppm", quantity: "volume-fraction"},
  ppb: {label: "ppb", quantity: "volume-fraction"},
  // Particles' mass in a volume of air.
  "microgram-per-cubic-metre": {label: "µg/m³", quantity: "mass-concentration"},
  // A device's own 0 to 100 index, with no physical quantity (an air quality score).
  score: {label: "/100", quantity: "index"}
} as const;

export type UnitCode = keyof typeof UNITS;

// Each scalar source and its default unit, which a reading without one is
// in. Humidity, moisture, rain and the rest join here with theirs.
export const SOURCE_UNITS = {
  temperature: "celsius",
  humidity: "percent",
  co2: "ppm",
  voc: "ppb",
  pm25: "microgram-per-cubic-metre",
  // 0 to 100, higher better: as the device scores the air.
  "air-quality-score": "score"
} as const satisfies Record<string, UnitCode>;

export type ScalarSource = keyof typeof SOURCE_UNITS;

export interface ScalarReading {
  source: ScalarSource;
  payload: number;
  unit: UnitCode;
  observedAt: string;
}

// A value from one unit to another of the same quantity, rounded to two
// decimal places (finer than any sensor here reads), so 50.6 °C is 123.08 °F,
// not 123.08000000000001. Units of different quantities can't be converted.
export function convertUnit(value: number, from: UnitCode, to: UnitCode): number {
  if (UNITS[from].quantity !== UNITS[to].quantity) throw new Error(`can't convert ${from} to ${to}`);
  let converted = value;
  if (from === "celsius" && to === "fahrenheit") converted = value * 9 / 5 + 32;
  else if (from === "fahrenheit" && to === "celsius") converted = (value - 32) * 5 / 9;
  else if (from === "ppm" && to === "ppb") converted = value * 1000;
  else if (from === "ppb" && to === "ppm") converted = value / 1000;
  else if (from !== to) throw new Error(`no conversion from ${from} to ${to}`);
  return Math.round(converted * 100) / 100 + 0;
}

export interface ReadingAvailability {
  source: ScalarSource;
  payload: null;
  available: boolean;
  observedAt: string;
}

// A value said to be in `unit` (a code, or nothing for `to` itself) as
// `to`; null when `unit` isn't a unit of the same quantity as `to`.
export function inUnit(value: number, unit: unknown, to: UnitCode): number | null {
  if (unit === undefined) return value;
  if (typeof unit !== "string" || !Object.hasOwn(UNITS, unit) || UNITS[unit as UnitCode].quantity !== UNITS[to].quantity) return null;
  return convertUnit(value, unit as UnitCode, to);
}

// A reading in its source's default unit, or another of the same quantity.
export function scalarReading(source: ScalarSource, value: number, observedAt: string, unit: UnitCode = SOURCE_UNITS[source]): ScalarReading {
  if (UNITS[unit].quantity !== UNITS[SOURCE_UNITS[source]].quantity) throw new Error(`a ${source} reading can't be in ${unit}`);
  return {source, payload: value, unit, observedAt};
}

export function readingAvailability(source: ScalarSource, available: boolean, observedAt: string): ReadingAvailability {
  return {source, payload: null, available, observedAt};
}

export type ParsedReading =
  | {kind: "value"; value: number; unit: UnitCode; observedAt: string | null}
  | {kind: "availability"; available: boolean; observedAt: string | null}
  | {kind: "refused"; reason: "not-a-number" | "wrong-unit" | "wrong-source"; detail: string};

// A message as one source's reading: its value or availability, refused
// when it says that source but isn't one, or another source's; null when
// it has no source at all (not a reading).
export function parseReading(msg: {source?: unknown; payload?: unknown; unit?: unknown; observedAt?: unknown; available?: unknown},
  source: ScalarSource): ParsedReading | null {
  if (msg.source === undefined) return null;
  if (msg.source !== source) return {kind: "refused", reason: "wrong-source", detail: String(msg.source)};
  const observedAt = typeof msg.observedAt === "string" && Number.isFinite(Date.parse(msg.observedAt)) ? new Date(msg.observedAt).toISOString() : null;
  if (typeof msg.available === "boolean" && (msg.available === false || msg.payload === null || msg.payload === undefined)) {
    return {kind: "availability", available: msg.available, observedAt};
  }
  const unit = msg.unit === undefined ? SOURCE_UNITS[source] : msg.unit;
  if (typeof unit !== "string" || !Object.hasOwn(UNITS, unit) || UNITS[unit as UnitCode].quantity !== UNITS[SOURCE_UNITS[source]].quantity) {
    return {kind: "refused", reason: "wrong-unit", detail: String(msg.unit)};
  }
  if (typeof msg.payload !== "number" || !Number.isFinite(msg.payload)) {
    return {kind: "refused", reason: "not-a-number", detail: typeof msg.payload === "string" ? JSON.stringify(msg.payload) : String(msg.payload)};
  }
  return {kind: "value", value: msg.payload, unit: unit as UnitCode, observedAt};
}
