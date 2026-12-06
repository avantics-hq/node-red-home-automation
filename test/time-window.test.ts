"use strict";

// Local wall-clock times: the UK's, with its clock changes.
process.env.TZ = "Europe/London";

import assert from "node:assert/strict";
import test from "node:test";
import {dayOfYear, normaliseTimeWindowConfig, windowAt, windowMessage, windowStatus, type TimeWindowRaw} from "../lib/time-window";

const every = "sun,mon,tue,wed,thu,fri,sat";
const window = (raw: TimeWindowRaw) => normaliseTimeWindowConfig({days: every, ...raw});
const at = (text: string) => new Date(text);
const iso = (date: Date | null) => date?.toISOString() ?? null;

test("time window settings: clock times, days, both dates or neither, and what it sends", () => {
  assert.deepEqual(normaliseTimeWindowConfig({onTime: "16:00", offTime: "23:30", days: every}),
    {onMinutes: 960, offMinutes: 1410, days: [0, 1, 2, 3, 4, 5, 6], from: null, to: null, send: "boolean"});
  const christmas = normaliseTimeWindowConfig({onTime: "16:00", offTime: "01:00", days: "fri, sat", fromDate: "1 Dec", toDate: "6 January", send: "scene"});
  assert.deepEqual([christmas.days, christmas.from, christmas.to, christmas.send], [[5, 6], {month: 11, day: 1}, {month: 0, day: 6}, "scene"]);
  assert.deepEqual(dayOfYear("29 Feb"), {month: 1, day: 29});
  for (const [raw, message] of [
    [{onTime: "7:00", offTime: "08:00", days: every}, /On time must be a 24-hour time/],
    [{onTime: "07:00", offTime: "24:00", days: every}, /Off time must be a 24-hour time/],
    [{onTime: "07:00", offTime: "07:00", days: every}, /must differ/],
    [{onTime: "07:00", offTime: "08:00", days: ""}, /at least one day/],
    [{onTime: "07:00", offTime: "08:00", days: "mon,funday"}, /not funday/],
    [{onTime: "07:00", offTime: "08:00", days: every, fromDate: "1 Dec"}, /both From and To/],
    [{onTime: "07:00", offTime: "08:00", days: every, fromDate: "31 Nov", toDate: "6 Jan"}, /From date must be a day and month/],
    [{onTime: "07:00", offTime: "08:00", days: every, send: "lighting"}, /Send must be boolean or scene/]
  ] as Array<[TimeWindowRaw, RegExp]>) assert.throws(() => normaliseTimeWindowConfig(raw), message, JSON.stringify(raw));
});

test("a daily window: open between its times, with the next change; closed outside, until the next opening", () => {
  const garden = window({onTime: "18:00", offTime: "22:00"});
  assert.deepEqual(windowAt(garden, at("2026-07-01T17:59:59+01:00")), {open: false, next: at("2026-07-01T18:00:00+01:00")});
  assert.deepEqual(windowAt(garden, at("2026-07-01T18:00:00+01:00")), {open: true, next: at("2026-07-01T22:00:00+01:00")});
  assert.deepEqual(windowAt(garden, at("2026-07-01T22:00:00+01:00")), {open: false, next: at("2026-07-02T18:00:00+01:00")});
});

test("an overnight window closes the next morning, counted from the day it opens; across the year end too", () => {
  const christmas = window({onTime: "16:00", offTime: "01:00", fromDate: "1 Dec", toDate: "6 Jan"});
  // Open on New Year's Eve, until 01:00 on New Year's Day.
  assert.deepEqual(windowAt(christmas, at("2026-12-31T23:59:00Z")), {open: true, next: at("2027-01-01T01:00:00Z")});
  assert.deepEqual(windowAt(christmas, at("2027-01-01T00:30:00Z")), {open: true, next: at("2027-01-01T01:00:00Z")});
  assert.deepEqual(windowAt(christmas, at("2027-01-01T01:00:00Z")), {open: false, next: at("2027-01-01T16:00:00Z")});
  // 6 Jan is its last opening: it closes 7 Jan at 01:00, then waits for 1 Dec.
  assert.deepEqual(windowAt(christmas, at("2027-01-07T00:59:00Z")), {open: true, next: at("2027-01-07T01:00:00Z")});
  assert.deepEqual(windowAt(christmas, at("2027-01-07T01:00:00Z")), {open: false, next: at("2027-12-01T16:00:00Z")});
  // Before the range: 30 Nov doesn't open.
  assert.deepEqual(windowAt(christmas, at("2026-11-30T17:00:00Z")), {open: false, next: at("2026-12-01T16:00:00Z")});
});

test("days of the week are the days it opens on", () => {
  const weekend = normaliseTimeWindowConfig({onTime: "20:00", offTime: "02:00", days: "fri,sat"});
  // Thursday 3 Dec 2026, then Friday 4 Dec.
  assert.deepEqual(windowAt(weekend, at("2026-12-03T21:00:00Z")), {open: false, next: at("2026-12-04T20:00:00Z")});
  // Sunday 02:00 closes Saturday's; Sunday doesn't open, so next Friday.
  assert.deepEqual(windowAt(weekend, at("2026-12-06T01:00:00Z")), {open: true, next: at("2026-12-06T02:00:00Z")});
  assert.deepEqual(windowAt(weekend, at("2026-12-06T02:00:00Z")), {open: false, next: at("2026-12-11T20:00:00Z")});
});

test("clock changes: local times stay local; a skipped time happens an hour later, a repeated one at its first, each once", () => {
  const evening = window({onTime: "18:00", offTime: "22:00"});
  // The day before and after the spring change (29 Mar 2026): 18:00 GMT, then 18:00 BST.
  assert.equal(iso(windowAt(evening, at("2026-03-28T12:00:00Z")).next), "2026-03-28T18:00:00.000Z");
  assert.equal(iso(windowAt(evening, at("2026-03-29T12:00:00Z")).next), "2026-03-29T17:00:00.000Z");
  // 01:30 doesn't exist on 29 Mar: it opens at 02:30 BST, once, and closes at 03:00 BST.
  const early = window({onTime: "01:30", offTime: "03:00"});
  assert.deepEqual(windowAt(early, at("2026-03-29T00:00:00Z")), {open: false, next: at("2026-03-29T01:30:00Z")});
  assert.deepEqual(windowAt(early, at("2026-03-29T01:30:00Z")), {open: true, next: at("2026-03-29T02:00:00Z")});
  // 01:30 happens twice on 25 Oct: it opens at the first (BST, 00:30 UTC) and stays open through the second.
  assert.deepEqual(windowAt(early, at("2026-10-25T00:00:00Z")), {open: false, next: at("2026-10-25T00:30:00Z")});
  assert.deepEqual(windowAt(early, at("2026-10-25T01:30:00Z")), {open: true, next: at("2026-10-25T03:00:00Z")});
  assert.deepEqual(windowAt(early, at("2026-10-25T03:00:00Z")), {open: false, next: at("2026-10-26T01:30:00Z")});
});

test("stepping from each change to the next over a year: no drift, alternating, every opening at its local time", () => {
  const christmas = window({onTime: "16:00", offTime: "01:00", fromDate: "1 Dec", toDate: "6 Jan"});
  const garden = window({onTime: "01:30", offTime: "22:00"});
  for (const config of [christmas, garden]) {
    let now = at("2026-03-01T00:00:00Z");
    let last = windowAt(config, now);
    let changes = 0;
    while (last.next! < at("2027-03-01T00:00:00Z")) {
      now = last.next!;
      const state = windowAt(config, now);
      assert.equal(state.open, !last.open, `it changes at ${now.toISOString()}`);
      const local = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      // The skipped 01:30 happens at 02:30.
      const expected = state.open ? (config === christmas ? ["16:00"] : ["01:30", "02:30"]) : config === christmas ? ["01:00"] : ["22:00"];
      assert.ok(expected.includes(local), `${now.toISOString()} is ${local}`);
      last = state;
      changes += 1;
    }
    // 37 openings and closes in a Christmas; a garden open every day of the year.
    assert.equal(changes, config === christmas ? 74 : 730);
  }
});

test("its status and what it sends: true or false, or a scene's start and end (never an end as the flows start)", () => {
  const christmas = window({onTime: "16:00", offTime: "01:00", fromDate: "1 Dec", toDate: "6 Jan", send: "scene"});
  const now = at("2026-12-04T17:00:00Z");
  const open = windowAt(christmas, now);
  assert.equal(windowStatus(open, now), "open until 01:00");
  assert.equal(windowStatus({open: false, next: at("2026-12-05T16:00:00Z")}, at("2026-12-04T10:00:00Z")), "closed until 16:00 Sat");
  assert.equal(windowStatus(windowAt(christmas, at("2026-06-01T12:00:00Z")), at("2026-06-01T12:00:00Z")), "closed until 1 Dec");
  assert.deepEqual(windowMessage(christmas, open, now, "Christmas", true),
    {topic: "Christmas", scene: {kind: "start", by: "time window"}, window: {open: true, at: now.toISOString(), next: "2026-12-05T01:00:00.000Z"}});
  const closed = {open: false, next: at("2026-12-05T16:00:00Z")};
  assert.equal(windowMessage(christmas, closed, now, "Christmas", true), null);
  assert.deepEqual(windowMessage(christmas, closed, now, "Christmas", false)?.scene, {kind: "end", by: "time window"});
  const garden = window({onTime: "18:00", offTime: "22:00"});
  assert.deepEqual(windowMessage(garden, closed, now, "garden", true),
    {topic: "garden", payload: false, window: {open: false, at: now.toISOString(), next: "2026-12-05T16:00:00.000Z"}});
});
