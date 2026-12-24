"use strict";

// A heating schedule by weekday, as a receiver last reported it (one or more
// days at a time), and what it says at a local time: the setpoint now and
// the next change. Neutral: a device node turns its receiver's own schedule
// into this (lib/z2m-heating.ts for Zigbee2MQTT's weekly_schedule).

import {WEEK_DAYS, type HeatingWeek, type WeekStep} from "./heating-requests";
import {formatClock, localDate, localInstant} from "./wall-clock";

export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

export type Transition = {setpointC: number; minute: number};
// By weekday name: that day's changes, minutes from local midnight, in order.
export type ScheduleByDay = Record<string, Transition[]>;

export function restoreSchedule(saved: unknown): ScheduleByDay {
  const days: ScheduleByDay = {};
  for (const [day, transitions] of Object.entries(saved && typeof saved === "object" ? saved : {})) {
    if ((WEEKDAYS as readonly string[]).includes(day) && Array.isArray(transitions)) {
      days[day] = transitions.filter((t) => t && typeof t.setpointC === "number" && typeof t.minute === "number");
    }
  }
  return days;
}

// The days a message is for, each replaced by its changes.
export function mergeSchedule(byDay: ScheduleByDay, days: readonly string[], transitions: readonly Transition[]): ScheduleByDay {
  const next = {...byDay};
  const sorted = [...transitions].sort((a, b) => a.minute - b.minute).map((transition) => ({...transition}));
  for (const day of days) next[day] = sorted;
  return next;
}

export interface ScheduleNow {
  // null without a schedule for today.
  currentSetpointC: number | null;
  nextSetpointC: number | null;
  nextChangeAt: string | null;
  // Whether a step's target is off rather than a setpoint: said by a device
  // node whose receiver marks off with a setpoint (lib/z2m-heating.ts).
  currentOff?: boolean | null;
  nextOff?: boolean | null;
}

// At nowMs (local time): today's last change so far, or before today's
// first, yesterday's last; the next change today, or tomorrow's first.
// Nothing for today: all null.
export function scheduledNow(byDay: ScheduleByDay, nowMs: number): ScheduleNow {
  const date = localDate(nowMs);
  // Each day's weekday, read at local noon so a clock change can't move it.
  const weekday = (offset: number) => WEEKDAYS[localInstant(date, 12 * 60, offset).getDay()]!;
  const today = byDay[weekday(0)];
  if (!today || !today.length) return {currentSetpointC: null, nextSetpointC: null, nextChangeAt: null};
  const minute = Math.floor((nowMs - localInstant(date, 0).getTime()) / 60_000);
  const current = today.filter((transition) => transition.minute <= minute).at(-1) ?? byDay[weekday(-1)]?.at(-1) ?? null;
  const nextToday = today.find((transition) => transition.minute > minute);
  const tomorrow = byDay[weekday(1)]?.[0];
  const next = nextToday ? {transition: nextToday, offset: 0} : tomorrow ? {transition: tomorrow, offset: 1} : null;
  return {
    currentSetpointC: current ? current.setpointC : null,
    nextSetpointC: next ? next.transition.setpointC : null,
    nextChangeAt: next ? localInstant(date, next.transition.minute, next.offset).toISOString() : null
  };
}

// When what it says next changes: its next change, or the next local
// midnight (a new day's schedule, or none).
export function scheduleRecheckAt(byDay: ScheduleByDay, nowMs: number): number | null {
  if (!Object.keys(byDay).length) return null;
  const midnight = localInstant(localDate(nowMs), 0, 1).getTime();
  const next = scheduledNow(byDay, nowMs).nextChangeAt;
  return next ? Math.min(Date.parse(next), midnight) : midnight;
}

// The whole week as steps, Monday first (lib/heating-requests.ts
// HeatingWeek's days): each day starts at "00:00" with what the day before
// ended on, then its own changes; a day with none of its own is that carried
// value all day. step: how a setpoint reads for its channel (off, or its
// setpoint). null until every day has been read, or with no change at all.
export function weekSteps(byDay: ScheduleByDay, step: (setpointC: number) => Omit<WeekStep, "from">): HeatingWeek["days"] | null {
  if (!WEEK_DAYS.every((day) => Array.isArray(byDay[day]))) return null;
  if (WEEK_DAYS.every((day) => !byDay[day]!.length)) return null;
  // What each day ends on: its last change, or (none of its own) what it carried in.
  const endsOn: Array<number | null> = WEEK_DAYS.map((day) => byDay[day]!.at(-1)?.setpointC ?? null);
  for (let pass = 0; pass < 2; pass++) {
    for (let index = 0; index < 7; index++) if (endsOn[index] === null) endsOn[index] = endsOn[(index + 6) % 7]!;
  }
  return WEEK_DAYS.map((day, index) => {
    const changes = byDay[day]!;
    const carried = endsOn[(index + 6) % 7]!;
    const steps: WeekStep[] = changes[0]?.minute === 0 ? [] : [{from: "00:00", ...step(carried)}];
    for (const change of changes) steps.push({from: formatClock(change.minute), ...step(change.setpointC)});
    return {day, steps};
  });
}
