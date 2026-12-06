"use strict";

// A daily window of fixed clock times: open from its On time to its Off time
// on the days it runs, within an optional range of dates each year, such as
// 16:00 to 23:30 from 1 Dec to 6 Jan. Garden lighting, Christmas lights.
//
// Its times are local wall-clock times, worked out for each local date, so a
// clock change never moves them. A time in the hour skipped in spring happens
// an hour later (JavaScript's Date takes the offset before the change); one in
// the hour repeated in autumn happens at its first occurrence. Either way,
// once. An Off time earlier than the On time closes the next day (16:00 to
// 01:00); the days and dates are those it opens on.
//
// Either time can instead be sunrise or sunset, with an offset in minutes
// (on at sunset + 20, off at sunrise - 10), from the home location's sun
// (lib/sun-position.ts, in UTC), worked out for each day. With the sun in
// either, an Off that falls at or before that day's On closes the next day.
// A day with no sunrise or sunset there (near the poles) doesn't open.

import {sunDay, type Place} from "./sun-position";

export const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

export type TimeWindowSend = "boolean" | "scene";

export interface DayOfYear {
  month: number;
  day: number;
}

// A clock time, minutes after local midnight; or sunrise or sunset, offset
// by minutes (negative: before).
export type Boundary = {kind: "time"; minutes: number} | {kind: "sunrise" | "sunset"; offset: number};

export interface TimeWindowConfig {
  on: Boundary;
  off: Boundary;
  // Where the sun is worked out: required with sunrise or sunset.
  place: Place | null;
  // The days it opens on, 0 = Sunday, as Date.getDay().
  days: number[];
  // Both or neither: inclusive, and To before From runs across the year end.
  from: DayOfYear | null;
  to: DayOfYear | null;
  send: TimeWindowSend;
}

export interface TimeWindowRaw {
  // "time" (or missing, as saved before sunrise and sunset), "sunrise" or "sunset".
  onKind?: unknown;
  onTime?: unknown;
  onOffset?: unknown;
  offKind?: unknown;
  offTime?: unknown;
  offOffset?: unknown;
  days?: unknown;
  fromDate?: unknown;
  toDate?: unknown;
  send?: unknown;
}

export function clockTime(value: unknown): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value ?? "").trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// "1 Dec": a day and a month's name (its first three letters will do).
export function dayOfYear(value: unknown): DayOfYear | null {
  const match = /^(\d{1,2})\s+([a-z]{3})[a-z]*$/i.exec(String(value ?? "").trim());
  if (!match) return null;
  const month = MONTH_NAMES.indexOf(match[2]!.toLowerCase() as typeof MONTH_NAMES[number]);
  const day = Number(match[1]);
  return month >= 0 && day >= 1 && day <= MONTH_DAYS[month]! ? {month, day} : null;
}

// The largest offset from sunrise or sunset, in minutes either way.
export const MAX_SUN_OFFSET = 720;

function boundary(kind: unknown, time: unknown, offset: unknown, label: "On" | "Off"): Boundary {
  const which = kind === undefined || kind === null || kind === "" ? "time" : kind;
  if (which === "time") {
    const minutes = clockTime(time);
    if (minutes === null) throw new Error(`the ${label} time must be a 24-hour time, HH:MM`);
    return {kind: "time", minutes};
  }
  if (which !== "sunrise" && which !== "sunset") throw new Error(`the ${label} time is a clock time, sunrise or sunset`);
  const text = String(offset ?? "").trim();
  const minutes = text === "" ? 0 : Number(text);
  if (!Number.isInteger(minutes) || Math.abs(minutes) > MAX_SUN_OFFSET) {
    throw new Error(`the ${label} offset must be whole minutes, -${MAX_SUN_OFFSET} to ${MAX_SUN_OFFSET}`);
  }
  return {kind: which, offset: minutes};
}

const usesSun = (config: {on: Boundary; off: Boundary}) => config.on.kind !== "time" || config.off.kind !== "time";

export function normaliseTimeWindowConfig(raw: TimeWindowRaw, place: Place | null = null): TimeWindowConfig {
  const on = boundary(raw.onKind, raw.onTime, raw.onOffset, "On");
  const off = boundary(raw.offKind, raw.offTime, raw.offOffset, "Off");
  if (JSON.stringify(on) === JSON.stringify(off)) throw new Error("the On and Off times must differ");
  if (usesSun({on, off}) && !place) throw new Error("choose its Location, a home location configuration node, for sunrise or sunset");
  const names = String(raw.days ?? "").split(",").map((day) => day.trim().toLowerCase()).filter(Boolean);
  const unknown = names.filter((day) => !DAY_NAMES.includes(day as typeof DAY_NAMES[number]));
  if (unknown.length) throw new Error(`days are sun, mon, tue, wed, thu, fri and sat; not ${unknown.join(", ")}`);
  const days = DAY_NAMES.map((_, index) => index).filter((index) => names.includes(DAY_NAMES[index]!));
  if (!days.length) throw new Error("choose at least one day");
  const fromText = String(raw.fromDate ?? "").trim();
  const toText = String(raw.toDate ?? "").trim();
  if (Boolean(fromText) !== Boolean(toText)) throw new Error("give both From and To dates, or neither for all year");
  const from = fromText ? dayOfYear(fromText) : null;
  const to = toText ? dayOfYear(toText) : null;
  if (fromText && !from) throw new Error(`the From date must be a day and month, such as 1 Dec; not ${fromText}`);
  if (toText && !to) throw new Error(`the To date must be a day and month, such as 6 Jan; not ${toText}`);
  const send = raw.send === undefined || raw.send === "" ? "boolean" : raw.send;
  if (send !== "boolean" && send !== "scene") throw new Error("Send must be boolean or scene");
  return {on, off, place: usesSun({on, off}) ? place : null, days, from, to, send};
}

function inRange(config: TimeWindowConfig, month: number, day: number): boolean {
  if (!config.from || !config.to) return true;
  const at = month * 100 + day;
  const from = config.from.month * 100 + config.from.day;
  const to = config.to.month * 100 + config.to.day;
  return from <= to ? at >= from && at <= to : at >= from || at <= to;
}

// The local time `minutes` after midnight on the local date (year, month,
// day); a day past the month's end rolls over, as Date does.
function localAt(year: number, month: number, day: number, minutes: number): Date {
  return new Date(year, month, day, Math.floor(minutes / 60), minutes % 60);
}

// A boundary on the local date (year, month, day), or null on a day the sun
// doesn't rise or set there.
function boundaryOn(config: TimeWindowConfig, which: Boundary, year: number, month: number, day: number): Date | null {
  if (which.kind === "time") return localAt(year, month, day, which.minutes);
  const date = new Date(year, month, day, 12);
  const sun = sunDay(config.place!, {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()});
  const at = which.kind === "sunrise" ? sun.sunrise : sun.sunset;
  return at === null ? null : new Date(at + which.offset * 60_000);
}

// The window that opens on the local date (year, month, day), if it opens that day.
function openingOn(config: TimeWindowConfig, year: number, month: number, day: number): {opens: Date; closes: Date} | null {
  const date = new Date(year, month, day, 12);
  if (!config.days.includes(date.getDay()) || !inRange(config, date.getMonth(), date.getDate())) return null;
  const opens = boundaryOn(config, config.on, year, month, day);
  const sameDay = boundaryOn(config, config.off, year, month, day);
  if (!opens) return null;
  // Two clock times: by the clock, as ever. With the sun: by that day's times.
  const overnight = config.on.kind === "time" && config.off.kind === "time"
    ? config.off.minutes < config.on.minutes
    : sameDay === null || sameDay <= opens;
  const closes = overnight ? boundaryOn(config, config.off, year, month, day + 1) : sameDay;
  // No sunset (or sunrise) to close it: it doesn't open.
  return closes ? {opens, closes} : null;
}

// What the sun lacks on a local date, for its status: "no sunset today".
export function sunNote(config: TimeWindowConfig, now: Date): string | null {
  if (!config.place) return null;
  const date = {year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate()};
  const sun = sunDay(config.place, date);
  const missing = [config.on, config.off].filter((which) => which.kind !== "time" && sun[which.kind] === null).map((which) => which.kind);
  return missing.length ? `no ${[...new Set(missing)].join(" or ")} today` : null;
}

// Far enough ahead for any window: a 29 Feb only range opens every 4 years
// (8 at a century), so look 9 years.
const SEARCH_DAYS = 9 * 366;

export interface WindowState {
  open: boolean;
  // Its next change: the close while open, the next opening while closed.
  next: Date | null;
}

export function windowAt(config: TimeWindowConfig, now: Date): WindowState {
  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate();
  // Yesterday's overnight window may still be open.
  for (const offset of [-1, 0]) {
    const window = openingOn(config, year, month, date + offset);
    if (window && window.opens <= now && now < window.closes) return {open: true, next: window.closes};
  }
  for (let offset = 0; offset <= SEARCH_DAYS; offset += 1) {
    const window = openingOn(config, year, month, date + offset);
    if (window && window.opens > now) return {open: false, next: window.opens};
  }
  return {open: false, next: null};
}

const pad = (n: number) => String(n).padStart(2, "0");
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "open until 01:00", "closed until 16:00 Fri", "closed until 1 Dec".
export function windowStatus(state: WindowState, now: Date): string {
  const word = state.open ? "open" : "closed";
  if (!state.next) return word;
  const next = state.next;
  const ahead = next.getTime() - now.getTime();
  const time = `${pad(next.getHours())}:${pad(next.getMinutes())}`;
  if (ahead < 20 * 3_600_000) return `${word} until ${time}`;
  if (ahead < 6 * 86_400_000) return `${word} until ${time} ${WEEKDAYS[next.getDay()]}`;
  return `${word} until ${next.getDate()} ${MONTHS[next.getMonth()]}`;
}

// What it sends for a state: true or false, or a scene's start or end.
// `deploy`: as the flows start, when a closed window sends no scene end, so it
// never ends a scene someone started by hand.
export function windowMessage(config: TimeWindowConfig, state: WindowState, now: Date, name: string, deploy: boolean) {
  const window = {open: state.open, at: now.toISOString(), next: state.next ? state.next.toISOString() : null};
  if (config.send === "boolean") return {topic: name, payload: state.open, window};
  if (deploy && !state.open) return null;
  return {topic: name, scene: {kind: state.open ? "start" : "end", by: "time window"}, window};
}
