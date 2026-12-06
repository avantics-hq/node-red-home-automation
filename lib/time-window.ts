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

export const DAY_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

export type TimeWindowSend = "boolean" | "scene";

export interface DayOfYear {
  month: number;
  day: number;
}

export interface TimeWindowConfig {
  // Minutes after local midnight.
  onMinutes: number;
  offMinutes: number;
  // The days it opens on, 0 = Sunday, as Date.getDay().
  days: number[];
  // Both or neither: inclusive, and To before From runs across the year end.
  from: DayOfYear | null;
  to: DayOfYear | null;
  send: TimeWindowSend;
}

export interface TimeWindowRaw {
  onTime?: unknown;
  offTime?: unknown;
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

export function normaliseTimeWindowConfig(raw: TimeWindowRaw): TimeWindowConfig {
  const onMinutes = clockTime(raw.onTime);
  const offMinutes = clockTime(raw.offTime);
  if (onMinutes === null) throw new Error("the On time must be a 24-hour time, HH:MM");
  if (offMinutes === null) throw new Error("the Off time must be a 24-hour time, HH:MM");
  if (onMinutes === offMinutes) throw new Error("the On and Off times must differ");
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
  return {onMinutes, offMinutes, days, from, to, send};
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

// The window that opens on the local date (year, month, day), if it opens that day.
function openingOn(config: TimeWindowConfig, year: number, month: number, day: number): {opens: Date; closes: Date} | null {
  const date = new Date(year, month, day, 12);
  if (!config.days.includes(date.getDay()) || !inRange(config, date.getMonth(), date.getDate())) return null;
  const overnight = config.offMinutes < config.onMinutes;
  return {opens: localAt(year, month, day, config.onMinutes), closes: localAt(year, month, day + (overnight ? 1 : 0), config.offMinutes)};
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
