"use strict";

// Local wall-clock time, as the house schedule's times and the nodes' clock
// settings are: one parser, the local date of an instant, and a clock time on
// a local date as an instant, so every node handles clock changes the same
// way. JavaScript's Date gives a time in the hour skipped in spring an hour
// later, and one in the hour repeated in autumn at its first occurrence:
// once each.

export const NOON = 12 * 60;

const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

// Minutes after midnight for an "HH:MM" clock time, 00:00 to 23:59, or null
// if it is not one.
export function clockMinutes(value: unknown): number | null {
  const match = typeof value === "string" ? CLOCK_TIME.exec(value.trim()) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

// "HH:MM" for minutes after midnight, wrapping round the day.
export function formatClock(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

export interface LocalDate {
  year: number;
  // 1 to 12.
  month: number;
  day: number;
}

// The local date an instant falls on.
export function localDate(at: Date | number): LocalDate {
  const date = at instanceof Date ? at : new Date(at);
  return {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()};
}

// `minutes` after local midnight on a local date (and `days` later), as an
// instant; a day past the month's end rolls over, as Date does.
export function localInstant(date: LocalDate, minutes: number, days = 0): Date {
  return new Date(date.year, date.month - 1, date.day + days, Math.floor(minutes / 60), minutes % 60);
}

// A span of the day from a bed time to a wake time, HH:MM, local time.
export interface QuietHours {
  bedTime: string;
  wakeTime: string;
}

// Whether a local time is within bed to wake (across midnight when bed is
// later). Times that aren't HH:MM, or equal ones, make no span.
export function isQuiet(hours: QuietHours | null, now: Date): boolean {
  if (!hours) return false;
  const bed = clockMinutes(hours.bedTime);
  const wake = clockMinutes(hours.wakeTime);
  if (bed === null || wake === null || bed === wake) return false;
  const minute = now.getHours() * 60 + now.getMinutes();
  return bed > wake ? minute >= bed || minute < wake : minute >= bed && minute < wake;
}
