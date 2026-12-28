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
// (lib/sun-position.ts, in UTC), worked out for each day. With the sun and a
// clock time, a clock Off before 12:00 is after midnight (the next day) and
// from 12:00 the same evening; a sunrise Off after an On from 12:00 is the
// next morning. With the sun on both, an Off at or before that day's On is the
// next day. A day whose Off would come at or before its On doesn't open
// (sunset to 21:00 in June, with sunset after 21:00), nor one with no sunrise
// or sunset there (near the poles); the status says why.
//
// Or either time can be one of the house schedule's times, by name (wake or
// bed), with an offset in minutes. That time plus its offset, wrapped to 24 hours, counts as a
// clock time, worked out again whenever the schedule's times change, so every
// clock rule above applies to it (bed to wake is overnight). If they leave the
// On and Off at the same time, it doesn't open, and the status says why.

import type {DaySchedule} from "./circadian-schedule";
import {sunDay, type Place} from "./sun-position";
import {NOON, clockMinutes, formatClock, localInstant} from "./wall-clock";

export const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

export type TimeWindowSend = "boolean" | "scene";

export interface DayOfYear {
  month: number;
  day: number;
}

// The house schedule's times a window can use, by name, and where each is in
// the schedule's times in use.
const SCHEDULE_TIMES = {wake: "wakeTime", bed: "bedTime"} as const satisfies Record<string, keyof DaySchedule>;
export type ScheduleTime = keyof typeof SCHEDULE_TIMES;

// A clock time, minutes after local midnight; or sunrise or sunset, or one of
// the house schedule's times, offset by minutes (negative: before).
type ClockBoundary = {kind: "time"; minutes: number};
type SunBoundary = {kind: "sunrise" | "sunset"; offset: number};
export type Boundary = ClockBoundary | SunBoundary | {kind: "schedule"; time: ScheduleTime; offset: number};

// "window": open from On to Off. "start": one message at each On, no Off,
// for things started rather than held (a coffee machine, a watering run).
export type TimeWindowMode = "window" | "start";

export interface TimeWindowConfig {
  mode: TimeWindowMode;
  on: Boundary;
  // null in start only.
  off: Boundary | null;
  // As the flows start: send its state, or nothing (start only never sends then).
  onStart: "state" | "nothing";
  // Where the sun is worked out: required with sunrise or sunset.
  place: Place | null;
  // The house schedule's times in use: required with wake or bed time.
  schedule: DaySchedule | null;
  // The days it opens on, 0 = Sunday, as Date.getDay().
  days: number[];
  // Both or neither: inclusive, and To before From runs across the year end.
  from: DayOfYear | null;
  to: DayOfYear | null;
  send: TimeWindowSend;
}

export interface TimeWindowRaw {
  // compat: lasting-defaults
  // "window" (or missing, as saved before) or "start".
  mode?: unknown;
  // "state" (or missing) or "nothing".
  onStart?: unknown;
  // compat: lasting-defaults
  // "time" (or missing, as saved before sunrise and sunset), "sunrise",
  // "sunset" or "schedule".
  onKind?: unknown;
  onTime?: unknown;
  // With "schedule": which of its times, "wake" or "bed".
  onScheduleTime?: unknown;
  onOffset?: unknown;
  offKind?: unknown;
  offTime?: unknown;
  offScheduleTime?: unknown;
  offOffset?: unknown;
  days?: unknown;
  fromDate?: unknown;
  toDate?: unknown;
  send?: unknown;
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

// The largest offset from sunrise, sunset or a schedule time, in minutes either way.
export const MAX_SUN_OFFSET = 720;

// Whether its settings take a time from the house schedule.
export function wantsSchedule(raw: TimeWindowRaw): boolean {
  return raw.onKind === "schedule" || (raw.mode !== "start" && raw.offKind === "schedule");
}

function boundary(kind: unknown, time: unknown, scheduleTime: unknown, offset: unknown, label: "On" | "Off"): Boundary {
  const which = kind === undefined || kind === null || kind === "" ? "time" : kind;
  if (which === "time") {
    const minutes = clockMinutes(time);
    if (minutes === null) throw new Error(`the ${label} time must be a 24-hour time, HH:MM`);
    return {kind: "time", minutes};
  }
  if (which !== "sunrise" && which !== "sunset" && which !== "schedule") {
    throw new Error(`the ${label} time is a clock time, sunrise, sunset or a house schedule time`);
  }
  const text = String(offset ?? "").trim();
  const minutes = text === "" ? 0 : Number(text);
  if (!Number.isInteger(minutes) || Math.abs(minutes) > MAX_SUN_OFFSET) {
    throw new Error(`the ${label} offset must be whole minutes, -${MAX_SUN_OFFSET} to ${MAX_SUN_OFFSET}`);
  }
  if (which !== "schedule") return {kind: which, offset: minutes};
  if (typeof scheduleTime !== "string" || !Object.hasOwn(SCHEDULE_TIMES, scheduleTime)) {
    throw new Error(`the ${label} schedule time is ${Object.keys(SCHEDULE_TIMES).join(" or ")}`);
  }
  return {kind: "schedule", time: scheduleTime as ScheduleTime, offset: minutes};
}

const isSun = (which: Boundary | null): which is SunBoundary => which?.kind === "sunrise" || which?.kind === "sunset";
const isSchedule = (which: Boundary | null) => which?.kind === "schedule";
const usesSun = (config: {on: Boundary; off: Boundary | null}) => isSun(config.on) || isSun(config.off);
const usesSchedule = (config: {on: Boundary; off: Boundary | null}) => isSchedule(config.on) || isSchedule(config.off);

// `schedule`: the times in use of the house schedule it follows, if any.
export function normaliseTimeWindowConfig(raw: TimeWindowRaw, place: Place | null = null, schedule: DaySchedule | null = null): TimeWindowConfig {
  const mode = raw.mode === undefined || raw.mode === null || raw.mode === "" ? "window" : raw.mode;
  if (mode !== "window" && mode !== "start") throw new Error("Mode must be window or start");
  const onStart = raw.onStart === undefined || raw.onStart === null || raw.onStart === "" ? "state" : raw.onStart;
  if (onStart !== "state" && onStart !== "nothing") throw new Error("On start must be state or nothing");
  const on = boundary(raw.onKind, raw.onTime, raw.onScheduleTime, raw.onOffset, "On");
  const off = mode === "start" ? null : boundary(raw.offKind, raw.offTime, raw.offScheduleTime, raw.offOffset, "Off");
  if (JSON.stringify(on) === JSON.stringify(off)) throw new Error("the On and Off times must differ");
  if (usesSun({on, off}) && !place) throw new Error("choose its Location, a home location configuration node, for sunrise or sunset");
  if (usesSchedule({on, off}) && !schedule) throw new Error("choose its Schedule, a house schedule configuration node, for a house schedule time");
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
  return {mode, on, off, onStart, place: usesSun({on, off}) ? place : null, schedule: usesSchedule({on, off}) ? {...schedule!} : null, days, from, to, send};
}

const DAY_MINUTES = 24 * 60;

// A boundary as the clock or the sun: a schedule time plus its offset,
// wrapped to 24 hours, is a clock time.
function resolved(config: TimeWindowConfig, which: Boundary): ClockBoundary | SunBoundary {
  if (which.kind !== "schedule") return which;
  const time = clockMinutes(config.schedule![SCHEDULE_TIMES[which.time]])!;
  return {kind: "time", minutes: (((time + which.offset) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES};
}

// The clock time On and Off share, when the schedule's times leave them
// equal: it then never opens.
function meetsAt(config: TimeWindowConfig): number | null {
  if (!config.off || !usesSchedule(config)) return null;
  const on = resolved(config, config.on);
  const off = resolved(config, config.off);
  return on.kind === "time" && off.kind === "time" && on.minutes === off.minutes ? on.minutes : null;
}

function inRange(config: TimeWindowConfig, month: number, day: number): boolean {
  if (!config.from || !config.to) return true;
  const at = month * 100 + day;
  const from = config.from.month * 100 + config.from.day;
  const to = config.to.month * 100 + config.to.day;
  return from <= to ? at >= from && at <= to : at >= from || at <= to;
}


// A boundary on the local date (year, month, day), or null on a day the sun
// doesn't rise or set there.
function boundaryOn(config: TimeWindowConfig, which: ClockBoundary | SunBoundary, year: number, month: number, day: number): Date | null {
  if (which.kind === "time") return localInstant({year, month: month + 1, day}, which.minutes);
  const date = new Date(year, month, day, 12);
  const sun = sunDay(config.place!, {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()});
  const at = which.kind === "sunrise" ? sun.sunrise : sun.sunset;
  return at === null ? null : new Date(at + which.offset * 60_000);
}


// Whether the Off of a window opening on a day is the next day's, as above.
function closesNextDay(on: ClockBoundary | SunBoundary, off: ClockBoundary | SunBoundary, opens: Date, sameDay: Date | null): boolean {
  if (on.kind === "time" && off.kind === "time") return off.minutes < on.minutes;
  if (off.kind === "time") return off.minutes < NOON;
  if (on.kind === "time") return off.kind === "sunrise" && on.minutes >= NOON;
  return sameDay === null || sameDay <= opens;
}

// The window on the local date (year, month, day), on a day it runs: its
// times, or why it doesn't open (only with the sun).
function dayOf(config: TimeWindowConfig, year: number, month: number, day: number):
  {opens: Date; closes: Date} | {missing: "sunrise" | "sunset"} | {opens: Date; closes: Date; shut: true} | null {
  const date = new Date(year, month, day, 12);
  if (!config.days.includes(date.getDay()) || !inRange(config, date.getMonth(), date.getDate())) return null;
  const on = resolved(config, config.on);
  const opens = boundaryOn(config, on, year, month, day);
  if (!opens) return {missing: config.on.kind as "sunrise" | "sunset"};
  // Start only: a moment, never open.
  if (!config.off) return {opens, closes: opens};
  const off = resolved(config, config.off);
  const sameDay = boundaryOn(config, off, year, month, day);
  const closes = closesNextDay(on, off, opens, sameDay) ? boundaryOn(config, off, year, month, day + 1) : sameDay;
  if (!closes) return {missing: off.kind as "sunrise" | "sunset"};
  // Two clock times on a clock-change day may meet: no window, as before.
  if (closes <= opens) return {opens, closes, shut: true};
  return {opens, closes};
}

// The window that opens on the local date, if it opens that day.
function openingOn(config: TimeWindowConfig, year: number, month: number, day: number): {opens: Date; closes: Date} | null {
  const window = dayOf(config, year, month, day);
  return window && "opens" in window && !("shut" in window) ? window : null;
}

// Its On on the local date of `now`, on a day it runs; else null.
export function onToday(config: TimeWindowConfig, now: Date): Date | null {
  return openingOn(config, now.getFullYear(), now.getMonth(), now.getDate())?.opens ?? null;
}

const clock = (date: Date) => formatClock(date.getHours() * 60 + date.getMinutes());
const named = (which: Boundary) => which.kind === "time" ? "" : which.offset ? `${which.kind} ${which.offset > 0 ? "+" : "-"} ${Math.abs(which.offset)}` : which.kind;

// Why a window with the sun, or the schedule's times, doesn't open, for its
// status: "no sunset today", "closed today: sunset 21:21 is after 21:00", "On
// and Off meet at 07:00".
export function closedNote(config: TimeWindowConfig, now: Date): string | null {
  const meets = meetsAt(config);
  if (meets !== null) return `On and Off meet at ${formatClock(meets)}`;
  if (!config.place) return null;
  const window = dayOf(config, now.getFullYear(), now.getMonth(), now.getDate());
  if (!window) return null;
  if ("missing" in window) return `no ${window.missing} today`;
  if (!("shut" in window)) return null;
  const [sun, other] = isSun(config.on) ? [{which: config.on, at: window.opens}, window.closes] : [{which: config.off!, at: window.closes}, window.opens];
  return `closed today: ${named(sun.which)} ${clock(sun.at)} is ${sun.which === config.on ? "after" : "before"} ${clock(other)}`;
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
  // On and Off at the same time: it never opens, until the schedule changes.
  if (meetsAt(config) !== null) return {open: false, next: null};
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

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "open until 01:00", "closed until 16:00 Fri", "closed until 1 Dec".
export function windowStatus(state: WindowState, now: Date, mode: TimeWindowMode = "window"): string {
  // Start only: "next start 07:00 Fri".
  const lead = mode === "start" ? "next start" : `${state.open ? "open" : "closed"} until`;
  if (!state.next) return mode === "start" ? "no start ahead" : state.open ? "open" : "closed";
  const next = state.next;
  const ahead = next.getTime() - now.getTime();
  const time = clock(next);
  if (ahead < 20 * 3_600_000) return `${lead} ${time}`;
  if (ahead < 6 * 86_400_000) return `${lead} ${time} ${WEEKDAYS[next.getDay()]}`;
  return `${lead} ${next.getDate()} ${MONTHS[next.getMonth()]}`;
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

// Start only, at its On: true, or a scene's start; with its next start.
export function startMessage(config: TimeWindowConfig, next: Date | null, now: Date, name: string) {
  const window = {open: true, at: now.toISOString(), next: next ? next.toISOString() : null};
  if (config.send === "boolean") return {topic: name, payload: true, window};
  return {topic: name, scene: {kind: "start", by: "time window"}, window};
}

// A start whose timer fires later than this (the host asleep, the event loop
// stalled) is skipped, as a start missed while Node-RED was down is.
export const LATE_START_MS = 5 * 60_000;

// Why a start that came due at `due` isn't sent at `now`, or null to send it:
// "skipped the 07:00 start: 120 min late".
export function lateStart(due: Date, now: Date): string | null {
  const late = now.getTime() - due.getTime();
  return late <= LATE_START_MS ? null : `skipped the ${clock(due)} start: ${Math.round(late / 60_000)} min late`;
}
