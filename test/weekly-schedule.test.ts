"use strict";

// A receiver's weekly schedule by day, and what it says at a local time
// (lib/weekly-schedule.ts). UK time, for the clock changes.

import assert from "node:assert/strict";
import test from "node:test";
import {mergeSchedule, restoreSchedule, scheduleRecheckAt, scheduledNow} from "../lib/weekly-schedule";

function ukTime(t: {after(fn: () => void): void}) {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
}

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
