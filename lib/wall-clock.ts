"use strict";

// Local wall-clock time, as the house schedule's times are: shared by the
// nodes that keep hours by it.

// A span of the day from a bed time to a wake time, HH:MM, local time.
export interface QuietHours {
  bedTime: string;
  wakeTime: string;
}

const clockMinutes = (text: string) => {
  const match = /^(\d\d):(\d\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

// Whether a local time is within bed to wake (across midnight when bed is later).
export function isQuiet(hours: QuietHours | null, now: Date): boolean {
  if (!hours) return false;
  const bed = clockMinutes(hours.bedTime);
  const wake = clockMinutes(hours.wakeTime);
  if (bed === null || wake === null || bed === wake) return false;
  const minute = now.getHours() * 60 + now.getMinutes();
  return bed > wake ? minute >= bed || minute < wake : minute >= bed && minute < wake;
}
