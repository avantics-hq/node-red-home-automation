"use strict";

// The sun's position and day, against published reference values: the US
// Naval Observatory's Astronomical Applications data service
// (aa.usno.navy.mil/data, retrieved 2026-12-04). Positions are its computed
// altitude (Hc, geometric) and azimuth (Zn, from true north); times are its
// sunrise, upper transit and sunset, given to the minute in UTC.
import assert from "node:assert/strict";
import test from "node:test";
import {sunDay, sunPosition, type Place} from "../lib/sun-position";

const PLACES: Record<string, Place> = {
  london: {latitude: 51.5, longitude: -0.12},
  tromso: {latitude: 69.65, longitude: 18.96},
  svalbard: {latitude: 78.22, longitude: 15.65},
  singapore: {latitude: 1.35, longitude: 103.82},
  sydney: {latitude: -33.87, longitude: 151.21},
  quito: {latitude: -0.18, longitude: -78.47}
};

// [place, UTC instant, elevation, azimuth]
const POSITIONS: Array<[string, string, number, number]> = [
  ["london", "2026-06-21T12:00:00Z", 61.934355, 178.87973],
  ["london", "2026-06-21T06:00:00Z", 17.800049, 74.488101],
  ["london", "2026-06-21T18:30:00Z", 14.037408, 290.13789],
  ["london", "2026-12-21T08:30:00Z", 2.260538, 133.553635],
  ["london", "2026-12-21T12:00:00Z", 15.062429, 180.345581],
  // The UK's two clock changes in 2026.
  ["london", "2026-03-29T10:00:00Z", 35.317483, 140.526654],
  ["london", "2026-10-25T15:00:00Z", 13.548378, 229.208842],
  // The midnight sun, due north, and polar night's noon, below the horizon.
  ["tromso", "2026-06-21T23:00:00Z", 3.120408, 3.197862],
  ["tromso", "2026-12-21T10:30:00Z", -3.112602, 177.199032],
  ["svalbard", "2026-04-20T12:00:00Z", 22.921018, 196.967904],
  // Near the zenith, at the equator, and the southern hemisphere's noon due north.
  ["singapore", "2026-03-20T05:00:00Z", 86.587008, 116.250908],
  ["quito", "2026-09-23T17:00:00Z", 88.452292, 93.494184],
  ["sydney", "2026-12-21T02:00:00Z", 79.453801, 351.217949],
  ["sydney", "2026-06-21T06:00:00Z", 8.646308, 305.917543]
];

const angleBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

test("the sun's elevation and azimuth match the Naval Observatory's to a tenth of a degree, at every latitude", () => {
  for (const [place, at, elevation, azimuth] of POSITIONS) {
    const sun = sunPosition(PLACES[place]!, Date.parse(at));
    assert.ok(Math.abs(sun.elevation - elevation) < 0.02, `${place} ${at}: elevation ${sun.elevation}, not ${elevation}`);
    // Azimuth changes fastest with the sun nearly overhead.
    const allowed = elevation > 85 ? 0.1 : 0.02;
    assert.ok(angleBetween(sun.azimuth, azimuth) < allowed, `${place} ${at}: azimuth ${sun.azimuth}, not ${azimuth}`);
    assert.ok(sun.azimuth >= 0 && sun.azimuth < 360);
  }
});

test("the apparent elevation adds the atmosphere's lift: about half a degree at the horizon, none overhead", () => {
  const place = PLACES.london!;
  const at = (iso: string) => sunPosition(place, Date.parse(iso));
  const low = at("2026-12-21T08:10:00Z");
  const lift = low.apparentElevation - low.elevation;
  assert.ok(Math.abs(low.elevation) < 1.5, `the sun near the horizon: ${low.elevation}`);
  assert.ok(lift > 0.3 && lift < 0.7, `lift at the horizon: ${lift}`);
  const high = at("2026-06-21T12:00:00Z");
  assert.ok(high.apparentElevation - high.elevation < 0.01);
  // Below the horizon the lift shrinks away, never pulling the sun up from deep night.
  const night = at("2026-12-21T00:00:00Z");
  assert.ok(night.elevation < -50 && night.apparentElevation - night.elevation < 0.01);
});

// [place, calendar date, event, UTC instant to the minute]. Where the sun
// rises after its UTC-day's noon (east of about 90 E), the Observatory lists
// the next morning's sunrise on the same UTC date: it is the next date's.
const EVENTS: Array<[string, string, "sunrise" | "solarNoon" | "sunset", string]> = [
  ["london", "2026-06-21", "sunrise", "2026-06-21T03:43"], ["london", "2026-06-21", "solarNoon", "2026-06-21T12:02"],
  ["london", "2026-06-21", "sunset", "2026-06-21T20:21"],
  ["london", "2026-12-21", "sunrise", "2026-12-21T08:04"], ["london", "2026-12-21", "solarNoon", "2026-12-21T11:59"],
  ["london", "2026-12-21", "sunset", "2026-12-21T15:53"],
  ["london", "2026-03-20", "sunrise", "2026-03-20T06:03"], ["london", "2026-03-20", "sunset", "2026-03-20T18:13"],
  ["london", "2026-03-29", "sunrise", "2026-03-29T05:43"], ["london", "2026-03-29", "solarNoon", "2026-03-29T12:05"],
  ["london", "2026-03-29", "sunset", "2026-03-29T18:29"],
  ["london", "2026-10-25", "sunrise", "2026-10-25T06:42"], ["london", "2026-10-25", "solarNoon", "2026-10-25T11:45"],
  ["london", "2026-10-25", "sunset", "2026-10-25T16:47"],
  ["svalbard", "2026-02-20", "sunrise", "2026-02-20T09:03"], ["svalbard", "2026-02-20", "sunset", "2026-02-20T13:22"],
  ["singapore", "2026-03-20", "solarNoon", "2026-03-20T05:12"], ["singapore", "2026-03-20", "sunset", "2026-03-20T11:15"],
  ["singapore", "2026-03-21", "sunrise", "2026-03-20T23:09"],
  ["sydney", "2026-12-21", "solarNoon", "2026-12-21T01:53"], ["sydney", "2026-12-21", "sunset", "2026-12-21T09:05"],
  ["sydney", "2026-12-22", "sunrise", "2026-12-21T18:41"],
  ["sydney", "2026-06-21", "sunset", "2026-06-21T06:54"], ["sydney", "2026-06-22", "sunrise", "2026-06-21T21:00"],
  ["quito", "2026-09-23", "sunrise", "2026-09-23T11:03"], ["quito", "2026-09-23", "solarNoon", "2026-09-23T17:06"],
  ["quito", "2026-09-23", "sunset", "2026-09-23T23:09"]
];

const ymd = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return {year: year!, month: month!, day: day!};
};
const minutesApart = (a: number | null, iso: string) => (a === null ? Number.POSITIVE_INFINITY : Math.abs(a - Date.parse(`${iso}:00Z`)) / 60_000);

test("sunrise, solar noon and sunset match the Naval Observatory's to the minute, both UK clock-change days included", () => {
  for (const [place, date, event, at] of EVENTS) {
    const day = sunDay(PLACES[place]!, ymd(date));
    assert.equal(day.polar, null, `${place} ${date}`);
    // Its times are rounded to the minute: within a minute of ours.
    assert.ok(minutesApart(day[event], at) <= 1, `${place} ${date} ${event}: ${day[event] === null ? null : new Date(day[event]!).toISOString()}, not ${at}`);
  }
});

test("a clock change never moves the sun: across both UK changes, sunrise moves a few minutes a day, never an hour", () => {
  for (const [first, last] of [["2026-03-27", "2026-03-31"], ["2026-10-23", "2026-10-27"]] as const) {
    const days: number[] = [];
    for (let date = Date.parse(`${first}T00:00:00Z`); date <= Date.parse(`${last}T00:00:00Z`); date += 86_400_000) {
      const d = new Date(date);
      days.push(sunDay(PLACES.london!, {year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate()}).sunrise! - date);
    }
    for (let i = 1; i < days.length; i += 1) assert.ok(Math.abs(days[i]! - days[i - 1]!) < 3 * 60_000, `${first}: day ${i}`);
  }
  // The same instant is the same sun, whatever a clock says.
  const instant = Date.parse("2026-10-25T01:30:00Z");
  assert.deepEqual(sunPosition(PLACES.london!, instant), sunPosition(PLACES.london!, new Date("2026-10-25T02:30:00+01:00").getTime()));
});

test("near the poles: days the sun never sets or never rises, and the days either begins or ends", () => {
  const tromso = PLACES.tromso!;
  const on = (date: string) => sunDay(tromso, ymd(date));
  // [date, sunrise, sunset, polar]: the Observatory's, to the minute. Where the
  // sun barely clears the horizon its crossing is slow, so a hundredth of a
  // degree is a minute or two: within three.
  const cases: Array<[string, string | null, string | null, "day" | "night" | null]> = [
    ["2026-06-21", null, null, "day"],
    ["2026-12-21", null, null, "night"],
    // The last sunrise before the polar night, and the first after it.
    ["2026-11-27", "2026-11-27T10:21", "2026-11-27T10:42", null],
    ["2026-11-28", null, null, "night"],
    ["2027-01-14", null, null, "night"],
    ["2027-01-15", "2027-01-15T10:35", "2027-01-15T11:13", null],
    // The midnight sun begins: its last sunset, then a last sunrise with no sunset after.
    ["2026-05-17", "2026-05-16T23:18", "2026-05-17T22:28", null],
    ["2026-05-18", "2026-05-17T22:53", null, null],
    ["2026-05-19", null, null, "day"],
    // And ends: a sunset with no sunrise before it, then both.
    ["2026-07-24", null, null, "day"],
    ["2026-07-25", null, "2026-07-25T22:36", null],
    ["2026-07-26", "2026-07-25T23:06", "2026-07-26T22:13", null]
  ];
  for (const [date, sunrise, sunset, polar] of cases) {
    const day = on(date);
    assert.equal(day.polar, polar, `${date} polar`);
    for (const [label, mine, expected] of [["sunrise", day.sunrise, sunrise], ["sunset", day.sunset, sunset]] as const) {
      if (expected === null) assert.equal(mine, null, `${date} ${label}`);
      else assert.ok(minutesApart(mine, expected) <= 3, `${date} ${label}: ${mine === null ? null : new Date(mine).toISOString()}, not ${expected}`);
    }
    // Solar noon is every day's, polar or not.
    assert.ok(Number.isFinite(day.solarNoon));
  }
  // At the pole itself: half a year of day, then of night.
  assert.equal(sunDay({latitude: 90, longitude: 0}, ymd("2026-06-21")).polar, "day");
  assert.equal(sunDay({latitude: -90, longitude: 0}, ymd("2026-06-21")).polar, "night");
  assert.ok(Number.isFinite(sunPosition({latitude: 90, longitude: 0}, Date.parse("2026-06-21T12:00:00Z")).azimuth));
});

test("a place or instant out of range is refused, naming it", () => {
  assert.throws(() => sunPosition({latitude: 91, longitude: 0}, 0), /latitude must be -90 to 90, not 91/);
  assert.throws(() => sunPosition({latitude: 0, longitude: -181}, 0), /longitude must be -180 to 180, not -181/);
  assert.throws(() => sunPosition({latitude: Number.NaN, longitude: 0}, 0), /latitude/);
  assert.throws(() => sunPosition({latitude: 0, longitude: 0}, Number.NaN), /not an instant/);
  assert.throws(() => sunDay({latitude: 0, longitude: 0}, {year: Number.NaN, month: 1, day: 1}), /not a date/);
});
