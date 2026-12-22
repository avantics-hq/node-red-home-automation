"use strict";

// An Awair Element air quality monitor, read over its own Local API (turned
// on in the Awair app: Awair+, Awair APIs, Local API), as the readings
// contract's readings (lib/readings.ts). Read-only: it only ever GETs.
//
// GET http://<host>/air-data/latest answers the latest samples as one JSON
// object, with "timestamp", the device's own clock in UTC ISO 8601, which
// is each reading's observedAt. The measurements taken, and their units:
// temp (°C), humid (%), co2 (ppm), voc (ppb), pm25 (µg/m³), and score
// (Awair's 0 to 100). A measurement the body doesn't have isn't sent.
// Other keys are ignored: raw and baseline values, and estimates (pm10_est,
// co2_est), which the device derives rather than measures and a reading
// has no way to mark; dew point and absolute humidity, which follow from
// the temperature and humidity sent.

import type {TraceEntry} from "./bounded-trace";
import {readingAvailability, scalarReading, type ReadingAvailability, type ScalarReading, type ScalarSource} from "./readings";
import {host} from "./transports/http-json";

export const POLL_SECONDS_DEFAULT = 60;
export const POLL_SECONDS_MIN = 10;
// Longest a poll waits for the device.
export const TIMEOUT_MS = 5000;

export interface AwairConfig {
  host: string;
  pollMs: number;
}

// The body's keys, and the source each is sent as.
export const AWAIR_FIELDS: ReadonlyArray<[string, ScalarSource]> = [
  ["temp", "temperature"],
  ["humid", "humidity"],
  ["co2", "co2"],
  ["voc", "voc"],
  ["pm25", "pm25"],
  ["score", "air-quality-score"]
];

export function normaliseAwairConfig(config: {host?: unknown; pollSeconds?: unknown}): AwairConfig {
  const address = host(config.host, "The Awair's host");
  // Polling, not a value it reports: a default of 60 s is fine.
  const seconds = config.pollSeconds === undefined || config.pollSeconds === null || config.pollSeconds === "" ? POLL_SECONDS_DEFAULT : Number(config.pollSeconds);
  if (!Number.isFinite(seconds) || seconds < POLL_SECONDS_MIN) throw new Error(`Poll every must be ${POLL_SECONDS_MIN} seconds or more`);
  return {host: address, pollMs: seconds * 1000};
}

export const awairUrl = (config: AwairConfig) => `http://${config.host}/air-data/latest`;

export type ParsedAwair =
  | {ok: true; observedAt: string; values: Array<[ScalarSource, number]>}
  | {ok: false; reason: string};

// A body as its readings, or why it isn't one: no time, or no measurement.
export function parseAwairBody(body: unknown): ParsedAwair {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {ok: false, reason: "not an object"};
  const fields = body as Record<string, unknown>;
  const at = typeof fields.timestamp === "string" ? Date.parse(fields.timestamp) : NaN;
  if (!Number.isFinite(at)) return {ok: false, reason: "no timestamp"};
  const values = AWAIR_FIELDS
    .filter(([key]) => typeof fields[key] === "number" && Number.isFinite(fields[key]))
    .map(([key, source]) => [source, fields[key] as number] as [ScalarSource, number]);
  if (!values.length) return {ok: false, reason: "no measurement"};
  return {ok: true, observedAt: new Date(at).toISOString(), values};
}

export interface AwairState {
  // null until the first poll answers or fails.
  available: boolean | null;
  // The sources last sent, so an outage is said for each of them.
  sources: ScalarSource[];
  lastObservedAt: string | null;
  last: Partial<Record<ScalarSource, number>>;
}

export type AwairEvent = {kind: "body"; body: unknown} | {kind: "failure"; reason: string};

function restore(saved: Partial<AwairState> | undefined): AwairState {
  return {
    available: typeof saved?.available === "boolean" ? saved.available : null,
    sources: Array.isArray(saved?.sources) ? saved!.sources.filter((source) => AWAIR_FIELDS.some(([, known]) => known === source)) : [],
    lastObservedAt: typeof saved?.lastObservedAt === "string" ? saved.lastObservedAt : null,
    last: saved?.last && typeof saved.last === "object" ? {...saved.last} : {}
  };
}

// One poll's answer: the readings to send, and a refusal to say (a bad body).
export function transitionAwair(saved: Partial<AwairState> | undefined, event: AwairEvent, now: Date) {
  const state = restore(saved);
  const readings: Array<ScalarReading | ReadingAvailability> = [];
  const traces: TraceEntry[] = [];
  let refused: string | null = null;
  const unavailable = (reason: string) => {
    // Once an outage: each source it was sending, unavailable.
    if (state.available !== false) {
      for (const source of state.sources.length ? state.sources : AWAIR_FIELDS.map(([, known]) => known)) {
        readings.push(readingAvailability(source, false, now.toISOString()));
      }
    }
    state.available = false;
    traces.push({event: "poll", outcome: "unavailable", reason, details: {}});
  };
  if (event.kind === "failure") {
    unavailable(event.reason);
    return {state, readings, refused, traces};
  }
  const parsed = parseAwairBody(event.body);
  if (!parsed.ok) {
    refused = parsed.reason;
    unavailable(`bad body: ${parsed.reason}`);
    return {state, readings, refused, traces};
  }
  if (state.available === false) {
    for (const [source] of parsed.values) readings.push(readingAvailability(source, true, now.toISOString()));
  }
  state.available = true;
  if (parsed.observedAt === state.lastObservedAt) {
    // The same sample as last time: not a new observation.
    traces.push({event: "poll", outcome: "unchanged", reason: null, details: {observedAt: parsed.observedAt}});
    return {state, readings, refused, traces};
  }
  for (const [source, value] of parsed.values) readings.push(scalarReading(source, value, parsed.observedAt));
  state.sources = parsed.values.map(([source]) => source);
  state.lastObservedAt = parsed.observedAt;
  state.last = Object.fromEntries(parsed.values);
  traces.push({event: "poll", outcome: "observed", reason: null, details: {observedAt: parsed.observedAt, ...state.last}});
  return {state, readings, refused, traces};
}

export function awairStatus(state: AwairState, clock: (iso: string) => string, reason?: string): {fill: "green" | "grey" | "red"; shape: "dot" | "ring"; text: string} {
  if (state.available === false) return {fill: "red", shape: "ring", text: `unavailable${reason ? `: ${reason}` : ""}`};
  if (state.available === null || !state.lastObservedAt) return {fill: "grey", shape: "ring", text: "waiting for a reading"};
  const parts = [
    state.last.temperature !== undefined ? `${state.last.temperature}°C` : "",
    state.last.humidity !== undefined ? `${state.last.humidity}%` : "",
    state.last.co2 !== undefined ? `CO₂ ${state.last.co2} ppm` : ""
  ].filter(Boolean);
  return {fill: "green", shape: "dot", text: `${parts.join(" · ")} at ${clock(state.lastObservedAt)}`};
}
