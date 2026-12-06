"use strict";

// Local wall-clock times: the UK's, with its clock changes.
process.env.TZ = "Europe/London";

import assert from "node:assert/strict";
import test from "node:test";
import {dayOfYear, normaliseTimeWindowConfig, sunNote, windowAt, windowMessage, windowStatus, type TimeWindowRaw} from "../lib/time-window";
import {sunDay} from "../lib/sun-position";

const every = "sun,mon,tue,wed,thu,fri,sat";
const window = (raw: TimeWindowRaw) => normaliseTimeWindowConfig({days: every, ...raw});
const at = (text: string) => new Date(text);
const iso = (date: Date | null) => date?.toISOString() ?? null;

test("time window settings: clock times, days, both dates or neither, and what it sends", () => {
  assert.deepEqual(normaliseTimeWindowConfig({onTime: "16:00", offTime: "23:30", days: every}),
    {mode: "window", on: {kind: "time", minutes: 960}, off: {kind: "time", minutes: 1410}, onStart: "state", place: null, days: [0, 1, 2, 3, 4, 5, 6], from: null, to: null, send: "boolean"});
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

const london = {latitude: 51.5, longitude: -0.12};
const tromso = {latitude: 69.65, longitude: 18.96};
const sun = (place: typeof london, year: number, month: number, day: number) => sunDay(place, {year, month, day});
const minutes = (n: number) => n * 60_000;

test("sunrise and sunset settings: a kind and an offset; a Location required; saved nodes without a kind are clock times", () => {
  const evening = normaliseTimeWindowConfig({onKind: "sunset", onOffset: "20", offTime: "01:00", days: every}, london);
  assert.deepEqual([evening.on, evening.off, evening.place], [{kind: "sunset", offset: 20}, {kind: "time", minutes: 60}, london]);
  assert.deepEqual(normaliseTimeWindowConfig({onKind: "sunrise", onOffset: "", offKind: "sunset", offOffset: -10, days: every}, london).off, {kind: "sunset", offset: -10});
  // Clock times need no Location, and keep none.
  assert.equal(normaliseTimeWindowConfig({onTime: "16:00", offTime: "17:00", days: every}, london).place, null);
  for (const [raw, message] of [
    [{onKind: "sunset", offTime: "01:00", days: every}, /choose its Location/],
    [{onKind: "dusk", offTime: "01:00", days: every}, /clock time, sunrise or sunset/],
    [{onKind: "sunset", onOffset: "721", offTime: "01:00", days: every}, /On offset must be whole minutes, -720 to 720/],
    [{onKind: "sunset", onOffset: "2.5", offTime: "01:00", days: every}, /On offset must be whole minutes/],
    [{onKind: "sunset", offKind: "sunset", days: every}, /must differ/]
  ] as Array<[TimeWindowRaw, RegExp]>) {
    assert.throws(() => normaliseTimeWindowConfig(raw, raw.onKind === "sunset" && !String(message).includes("Location") ? london : null), message, JSON.stringify(raw));
  }
});

test("on at sunset + 20, off at 01:00: each day's own sunset, through the year end and both UK clock changes", () => {
  const christmas = normaliseTimeWindowConfig({onKind: "sunset", onOffset: 20, offTime: "01:00", days: every, fromDate: "1 Dec", toDate: "6 Jan"}, london);
  for (const [year, month, day] of [[2026, 12, 21], [2026, 12, 31], [2027, 1, 6]]) {
    const opens = sun(london, year!, month!, day!).sunset! + minutes(20);
    assert.deepEqual(windowAt(christmas, new Date(opens - 1000)), {open: false, next: new Date(opens)});
    // Closes at 01:00 the next morning (GMT in winter).
    assert.deepEqual(windowAt(christmas, new Date(opens)), {open: true, next: new Date(Date.UTC(year!, month! - 1, day! + 1, 1, 0))});
  }
  // London's shortest-day sunset is about 15:53 GMT.
  const solstice = new Date(sun(london, 2026, 12, 21).sunset!);
  assert.ok(Math.abs(solstice.getUTCHours() * 60 + solstice.getUTCMinutes() - (15 * 60 + 53)) <= 2, solstice.toISOString());
  const garden = normaliseTimeWindowConfig({onKind: "sunset", offTime: "23:00", days: every}, london);
  // The days either side of each clock change: sunset is the sun's, in UTC, and 23:00 stays 23:00 local.
  for (const [year, month, day, offsetHours] of [[2026, 3, 28, 0], [2026, 3, 29, 1], [2026, 10, 24, 1], [2026, 10, 25, 0]]) {
    const opens = sun(london, year!, month!, day!).sunset!;
    assert.deepEqual(windowAt(garden, new Date(opens)), {open: true, next: new Date(Date.UTC(year!, month! - 1, day!, 23 - offsetHours!, 0))}, `${month}/${day}`);
  }
});

test("an offset that crosses midnight, and an Off before the On that day, close the next day; sunrise - 10 to sunset", () => {
  // Off at sunrise - 10: on at sunset the day before, until the morning.
  const night = normaliseTimeWindowConfig({onKind: "sunset", offKind: "sunrise", offOffset: -10, days: every}, london);
  const dusk = sun(london, 2026, 6, 21).sunset!;
  assert.deepEqual(windowAt(night, new Date(dusk)), {open: true, next: new Date(sun(london, 2026, 6, 22).sunrise! - minutes(10))});
  // Sunset + 5 hours crosses midnight in June: it closes the next day, after 01:00.
  const late = normaliseTimeWindowConfig({onTime: "20:00", offKind: "sunset", offOffset: 300, days: every}, london);
  const next = windowAt(late, new Date(2026, 5, 21, 20, 0)).next!;
  assert.equal(next.getTime(), dusk + minutes(300));
  assert.equal(next.getDate(), 22);
  const daytime = normaliseTimeWindowConfig({onKind: "sunrise", onOffset: -10, offKind: "sunset", days: every}, london);
  assert.deepEqual(windowAt(daytime, new Date(sun(london, 2026, 6, 21).sunrise!)), {open: true, next: new Date(dusk)});
});

test("near the poles: a day with no sunset doesn't open, and the status says so; the sun's return opens it again", () => {
  const evening = normaliseTimeWindowConfig({onKind: "sunset", offTime: "23:00", days: every}, tromso);
  // Tromsø's midnight sun: no sunset from late May to late July.
  const midsummer = new Date("2026-06-21T12:00:00Z");
  const state = windowAt(evening, midsummer);
  assert.equal(state.open, false);
  assert.ok(state.next! > new Date("2026-07-20T00:00:00Z"), state.next!.toISOString());
  assert.equal(sun(tromso, state.next!.getFullYear(), state.next!.getMonth() + 1, state.next!.getDate()).sunset, state.next!.getTime());
  assert.equal(sunNote(evening, midsummer), "no sunset today");
  assert.equal(sunNote(evening, new Date("2026-09-01T12:00:00Z")), null);
  // Polar night: no sunrise, for an Off at sunrise; no note for clock times.
  const morning = normaliseTimeWindowConfig({onTime: "06:00", offKind: "sunrise", days: every}, tromso);
  assert.equal(sunNote(morning, new Date("2026-12-21T12:00:00Z")), "no sunrise today");
  assert.equal(sunNote(normaliseTimeWindowConfig({onTime: "06:00", offTime: "07:00", days: every}), midsummer), null);
});

test("the sun and a clock time: a clock Off before 12:00 is after midnight, from 12:00 the same evening; a day the sun passes it doesn't open", () => {
  // Sunset to 21:00 in June: London's sunset is after 21:00, so it doesn't open that day, and says why.
  const early = normaliseTimeWindowConfig({onKind: "sunset", offTime: "21:00", days: every}, london);
  const june = new Date(2026, 5, 21, 12, 0);
  const state = windowAt(early, june);
  assert.equal(state.open, false);
  assert.ok(state.next! > new Date(2026, 5, 21, 23, 59), state.next!.toISOString());
  const sunset = new Date(sun(london, 2026, 6, 21).sunset!);
  assert.equal(sunNote(early, june), `closed today: sunset ${String(sunset.getHours()).padStart(2, "0")}:${String(sunset.getMinutes()).padStart(2, "0")} is after 21:00`);
  // In December it opens at sunset and closes at 21:00 the same evening.
  assert.deepEqual(windowAt(early, new Date(sun(london, 2026, 12, 21).sunset!)), {open: true, next: new Date(2026, 11, 21, 21, 0)});
  assert.equal(sunNote(early, new Date(2026, 11, 21, 12, 0)), null);
  // On at sunset + 20, off at 01:00: open every evening of the year, closing at 01:00 the next morning.
  const night = normaliseTimeWindowConfig({onKind: "sunset", onOffset: 20, offTime: "01:00", days: every}, london);
  for (let day = new Date(2026, 0, 1, 12); day < new Date(2027, 0, 1, 12); day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 12)) {
    const opens = sun(london, day.getFullYear(), day.getMonth() + 1, day.getDate()).sunset! + minutes(20);
    assert.deepEqual(windowAt(night, new Date(opens)), {open: true, next: new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 1, 0)}, day.toDateString());
  }
  // A clock On with a sunrise Off: from 12:00, the next morning; before, the same morning.
  const overnight = normaliseTimeWindowConfig({onTime: "22:00", offKind: "sunrise", days: every}, london);
  assert.deepEqual(windowAt(overnight, new Date(2026, 5, 21, 22, 0)).next, new Date(sun(london, 2026, 6, 22).sunrise!));
  const dawn = normaliseTimeWindowConfig({onTime: "03:00", offKind: "sunrise", offOffset: 30, days: every}, london);
  assert.deepEqual(windowAt(dawn, new Date(2026, 5, 21, 3, 0)).next, new Date(sun(london, 2026, 6, 21).sunrise! + minutes(30)));
  // 06:00 to sunrise in June: sunrise is before 06:00, so it doesn't open, and says so.
  const late = normaliseTimeWindowConfig({onTime: "06:00", offKind: "sunrise", days: every}, london);
  assert.equal(windowAt(late, new Date(2026, 5, 21, 6, 30)).open, false);
  assert.match(sunNote(late, new Date(2026, 5, 21, 6, 30))!, /^closed today: sunrise \d\d:\d\d is before 06:00$/);
});

test("start only: no Off, its next start at each On, across the clock changes; On start and Mode default as saved before", () => {
  const coffee = normaliseTimeWindowConfig({mode: "start", onTime: "06:30", days: "mon,tue,wed,thu,fri"});
  assert.deepEqual([coffee.mode, coffee.off, coffee.onStart], ["start", null, "state"]);
  // Saved before: a window, sending its state.
  const saved = normaliseTimeWindowConfig({onTime: "06:30", offTime: "07:00", days: every});
  assert.deepEqual([saved.mode, saved.onStart], ["window", "state"]);
  assert.equal(normaliseTimeWindowConfig({onTime: "06:30", offTime: "07:00", days: every, onStart: "nothing"}).onStart, "nothing");
  assert.throws(() => normaliseTimeWindowConfig({mode: "pulse", onTime: "06:30", days: every}), /Mode must be window or start/);
  assert.throws(() => normaliseTimeWindowConfig({onTime: "06:30", offTime: "07:00", days: every, onStart: "maybe"}), /On start must be state or nothing/);
  // Never open; the next start is the next On, weekdays only.
  assert.deepEqual(windowAt(coffee, new Date(2026, 2, 27, 6, 30)), {open: false, next: new Date(2026, 2, 30, 6, 30)});
  // Through the spring and autumn changes: 06:30 local each time.
  let now = new Date(2026, 2, 20, 12, 0);
  const starts: string[] = [];
  while (now < new Date(2026, 10, 1)) {
    now = windowAt(coffee, now).next!;
    starts.push(`${now.getDay()} ${now.getHours()}:${now.getMinutes()}`);
  }
  assert.ok(starts.every((start) => /^[1-5] 6:30$/.test(start)), starts.find((start) => !/^[1-5] 6:30$/.test(start)));
  assert.equal(windowStatus(windowAt(coffee, new Date(2026, 2, 27, 7, 0)), new Date(2026, 2, 27, 7, 0), "start"), "next start 06:30 Mon");
  // At sunrise + 10, with a Location.
  const water = normaliseTimeWindowConfig({mode: "start", onKind: "sunrise", onOffset: 10, days: every}, london);
  assert.equal(windowAt(water, new Date(2026, 5, 21, 0, 0)).next!.getTime(), sun(london, 2026, 6, 21).sunrise! + minutes(10));
  assert.equal(normaliseTimeWindowConfig({mode: "start", onTime: "06:30", offKind: "sunset", days: every}).place, null, "its Off isn't used");
});
