"use strict";

// A receiver's weekly schedule by day, and what it says at a local time
// (lib/weekly-schedule.ts). UK time, for the clock changes.

import assert from "node:assert/strict";
import test from "node:test";
import {mergeSchedule, restoreSchedule, scheduleRecheckAt, scheduledNow, weekStepsAt} from "../lib/weekly-schedule";
import {WEEK_DAYS, type HeatingWeek} from "../lib/heating-requests";

function ukTime(t: {after(fn: () => void): void}) {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
}

test("the week's step at an instant and the next, at real instants: a day's carried 00:00 is no change, and a step in the hour skipped in spring is an hour later", (t) => {
  ukTime(t);
  const week = (steps: Array<[string, number]>, sunday = steps): HeatingWeek => ({source: "receiver", readAt: "2026-03-01T00:00:00.000Z",
    days: WEEK_DAYS.map((day) => ({day, steps: (day === "sunday" ? sunday : steps).map(([from, setpointC]) => ({from, setpointC, off: false}))}))});
  // 16 °C, 20 °C at 07:00, 16 °C at 22:00; on Sunday, 20 °C at 01:30, in the hour skipped on 29 March.
  const everyDay: Array<[string, number]> = [["00:00", 16], ["07:00", 20], ["22:00", 16]];
  const spring = week(everyDay, [["00:00", 16], ["01:30", 20], ["22:00", 16]]);
  // Saturday 28 March, 23:00 GMT: since 22:00, until Sunday's 01:30, which is 02:30 BST: 01:30 GMT.
  assert.deepEqual(weekStepsAt(spring, Date.parse("2026-03-28T23:00:00.000Z")), {
    current: {setpointC: 16, off: false, from: "2026-03-28T22:00:00.000Z", until: "2026-03-29T01:30:00.000Z"},
    next: {setpointC: 20, off: false, from: "2026-03-29T01:30:00.000Z", until: "2026-03-29T21:00:00.000Z"}
  });
  // Midnight, carried from the day before, isn't a change: Monday 23:00 BST lasts until Tuesday's 07:00.
  assert.deepEqual(weekStepsAt(week(everyDay), Date.parse("2026-06-01T22:00:00.000Z"))?.current,
    {setpointC: 16, off: false, from: "2026-06-01T21:00:00.000Z", until: "2026-06-02T06:00:00.000Z"});
  // A week that never changes: one step, with no start or end, and nothing next. No week: nothing.
  assert.deepEqual(weekStepsAt(week([["00:00", 18]]), Date.parse("2026-06-01T12:00:00.000Z")),
    {current: {setpointC: 18, off: false, from: null, until: null}, next: null});
  assert.equal(weekStepsAt(null, Date.parse("2026-06-01T12:00:00.000Z")), null);
});

test("what the schedule says: current and next by local time; before today's first change, yesterday's last; nothing without today", (t) => {
  ukTime(t);
  // Monday and Tuesday: 21 °C from 06:30, 16 °C from 22:00. (22 Dec 2026 is a Tuesday.)
  let byDay = mergeSchedule({}, ["monday", "tuesday"], [{setpointC: 16, minute: 1320}, {setpointC: 21, minute: 390}]);
  assert.deepEqual(scheduledNow(byDay, Date.parse("2026-12-22T12:00:00Z")), {currentSetpointC: 21, nextSetpointC: 16, nextChangeAt: "2026-12-22T22:00:00.000Z"});
  // Before today's first change: yesterday's last.
  assert.deepEqual(scheduledNow(byDay, Date.parse("2026-12-22T05:00:00Z")), {currentSetpointC: 16, nextSetpointC: 21, nextChangeAt: "2026-12-22T06:30:00.000Z"});
  // After today's last, with nothing for Wednesday: no next change known.
  assert.deepEqual(scheduledNow(byDay, Date.parse("2026-12-22T23:00:00Z")), {currentSetpointC: 16, nextSetpointC: null, nextChangeAt: null});
  // Wednesday in a message of its own: kept beside the others.
  byDay = mergeSchedule(byDay, ["wednesday"], [{setpointC: 20, minute: 420}]);
  assert.equal(scheduledNow(byDay, Date.parse("2026-12-22T23:00:00Z")).nextChangeAt, "2026-12-23T07:00:00.000Z");
  // Nothing for today (Thursday): all unknown.
  assert.deepEqual(scheduledNow(byDay, Date.parse("2026-12-24T12:00:00Z")), {currentSetpointC: null, nextSetpointC: null, nextChangeAt: null});
  // When it next changes: the next change, or midnight.
  assert.equal(scheduleRecheckAt(byDay, Date.parse("2026-12-22T12:00:00Z")), Date.parse("2026-12-22T22:00:00Z"));
  assert.equal(scheduleRecheckAt(byDay, Date.parse("2026-12-23T12:00:00Z")), Date.parse("2026-12-24T00:00:00Z"));
  assert.equal(scheduleRecheckAt({}, Date.parse("2026-12-23T12:00:00Z")), null);
  // Kept across a restart.
  assert.deepEqual(restoreSchedule(JSON.parse(JSON.stringify(byDay))), byDay);
  // Across the spring clock change (Sunday 29 Mar 2026): 06:30 local is 05:30 UTC.
  const sunday = mergeSchedule({}, ["saturday", "sunday"], [{setpointC: 21, minute: 390}]);
  assert.equal(scheduledNow(sunday, Date.parse("2026-03-29T03:00:00Z")).nextChangeAt, "2026-03-29T05:30:00.000Z");
});
