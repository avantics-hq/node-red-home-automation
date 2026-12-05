"use strict";

// The cover comfort policy's decisions, with simulated days: a cover that
// moves where it is asked, temperatures through the day, a window contact,
// and people pressing buttons, every five minutes in UK local time: this
// file's own process runs in that zone, whatever the host's, so the clock
// changes fall where they do in the UK.
process.env.TZ = "Europe/London";
import assert from "node:assert/strict";
import test from "node:test";
import {COMFORT_DEFAULTS, transitionComfort, type ComfortConfig, type ComfortEvent, type ComfortResult, type ComfortState, type ContactState} from "../lib/cover-comfort";
import {sunDay, sunPosition} from "../lib/sun-position";

const LONDON = {latitude: 51.5, longitude: -0.12};
const SOUTH = 180;
const NORTH = 0;
const EAST = 90;
const WEST = 270;
const STEP = 5 * 60_000;

interface Cover {requestId: string | null; source: string | null; position: number | null; observedPosition: number | null; manual: boolean}
interface Move {time: string; at: number; position: number; rule: string; reason: string}

interface Simulation {
  date: string;
  facing: number;
  room?: (hour: number) => number | null;
  outdoor?: (hour: number) => number | null;
  // By the hour of the day, and the hours since the run began.
  contact?: (hour: number, elapsed: number) => ContactState;
  config?: Partial<ComfortConfig>;
  // Things that happen at a local time, given the cover then.
  events?: Array<[string, (cover: Cover) => ComfortEvent]>;
  // Hours to run, from 00:00 local.
  hours?: number;
  saved?: Partial<ComfortState>;
  cover?: Cover;
}

const clock = (at: number) => new Date(at).toTimeString().slice(0, 5);

function simulate(options: Simulation) {
  const config: ComfortConfig = {...COMFORT_DEFAULTS, source: "comfort:test", place: LONDON, facing: options.facing, ...options.config};
  let state = options.saved;
  let cover: Cover = options.cover ?? {requestId: "earlier", source: null, position: 0, observedPosition: 0, manual: false};
  const moves: Move[] = [];
  const decisions: ComfortResult[] = [];
  const start = new Date(`${options.date}T00:00:00`).getTime();
  const step = (event: ComfortEvent, at: number) => {
    const result = transitionComfort(state, event, config, at);
    state = result.state;
    decisions.push(result);
    if (result.request) {
      moves.push({time: clock(at), at, position: result.request.position, rule: result.rule, reason: result.reason});
      if (!result.dryRun) cover = {requestId: result.request.requestId, source: config.source, position: result.request.position, observedPosition: result.request.position, manual: false};
    }
    return result;
  };
  const pending = [...(options.events ?? [])];
  for (let at = start; at < start + (options.hours ?? 24) * 3_600_000; at += STEP) {
    const hour = new Date(at).getHours() + new Date(at).getMinutes() / 60;
    step({kind: "cover", ...cover}, at);
    for (const [scope, reading] of [["room", options.room], ["outdoor", options.outdoor]] as const) {
      const celsius = reading?.(hour);
      if (celsius !== null && celsius !== undefined) step({kind: "temperature", scope, celsius}, at);
    }
    step({kind: "contact", state: options.contact?.(hour, (at - start) / 3_600_000) ?? "closed"}, at);
    while (pending.length && clock(at) >= pending[0]![0]) {
      const event = pending.shift()![1](cover);
      if (event.kind === "cover") cover = {requestId: event.requestId, source: event.source, position: event.position, observedPosition: event.observedPosition, manual: event.manual};
      step(event, at);
    }
    step({kind: "tick"}, at);
  }
  return {moves, decisions, state: state!, cover, config};
}

// A warm summer day and a cold winter one, room and outdoor (°C by the hour).
const summerRoom = (h: number) => 21 + 4 * Math.max(0, Math.sin(((h - 8) / 12) * Math.PI));
const summerOutdoor = (h: number) => 17 + 9 * Math.max(0, Math.sin(((h - 7) / 14) * Math.PI));
const winterRoom = () => 18;
const winterOutdoor = () => 4;
const minutesBetween = (a: number, b: number) => Math.abs(a - b) / 60_000;
const day = (date: string) => {
  const [year, month, d] = date.split("-").map(Number);
  return {year: year!, month: month!, day: d!};
};

test("summer and winter days for south, north, east and west windows: closed at night, open at the later of sunrise and wake, shade only with the sun on the glass", () => {
  for (const facing of [SOUTH, NORTH, EAST, WEST]) {
    for (const [date, room, outdoor] of [["2026-06-21", summerRoom, summerOutdoor], ["2026-12-21", winterRoom, winterOutdoor]] as const) {
      const {moves} = simulate({date, facing, room, outdoor, cover: {requestId: "earlier", source: null, position: 0, observedPosition: 0, manual: false}});
      const label = `${date} facing ${facing}`;
      const sun = sunDay(LONDON, day(date));
      const wake = new Date(`${date}T07:00:00`).getTime();
      // Already closed at midnight: the first move is the morning's, at the later of sunrise and wake.
      assert.equal(moves[0]!.position, 100, label);
      assert.ok(minutesBetween(moves[0]!.at, Math.max(sun.sunrise!, wake)) <= 5, `${label}: opened at ${moves[0]!.time}`);
      // The last is night, at sunset (before the 23:00 bedtime all year in London).
      assert.deepEqual([moves.at(-1)!.position, moves.at(-1)!.rule], [0, "night"], label);
      assert.ok(minutesBetween(moves.at(-1)!.at, sun.sunset!) <= 5, `${label}: closed at ${moves.at(-1)!.time}`);
      // Every shade is with the sun within 80° of the facing and up, and the room or outdoors warm.
      for (const move of moves.filter(({rule}) => rule === "shade")) {
        const position = sunPosition(LONDON, move.at);
        const off = Math.abs(((position.azimuth - facing + 540) % 360) - 180);
        assert.ok(off < 80 && position.apparentElevation > 5, `${label} ${move.time}: sun ${position.azimuth}, ${position.apparentElevation}`);
      }
      // Winter is cold: it never shades, and opens to the sun.
      if (date.endsWith("12-21")) assert.ok(!moves.some(({rule}) => rule === "shade"), label);
      // Few moves: battery motors.
      assert.ok(moves.length <= 4, `${label}: ${moves.map(({time, position}) => `${time} ${position}`).join(", ")}`);
    }
  }
  // Summer, warm: the south window shades through the middle of the day, the
  // east one in the morning, the west one in the afternoon.
  const shades = (facing: number) => simulate({date: "2026-06-21", facing, room: summerRoom, outdoor: summerOutdoor}).moves
    .filter(({rule}) => rule === "shade").map(({time}) => time);
  assert.ok(shades(SOUTH).length === 1 && shades(SOUTH)[0]! < "12:00", shades(SOUTH).join());
  assert.ok(shades(EAST).length === 1 && shades(EAST)[0]! < "12:00", shades(EAST).join());
  assert.ok(shades(WEST).length === 1 && shades(WEST)[0]! > "12:00", shades(WEST).join());
  // A south window on a cold winter day opens to the sun: the reason says so.
  const winter = simulate({date: "2026-12-21", facing: SOUTH, room: winterRoom, outdoor: winterOutdoor});
  assert.ok(winter.decisions.some(({rule, reason}) => rule === "sun" && /open to the sun: 18 °C/.test(reason)));
});

test("a north window shades on a hot June morning and evening, with the sun low in the north-east and north-west", () => {
  const {moves} = simulate({date: "2026-06-21", facing: NORTH, room: () => 25, outdoor: () => 27});
  const morning = moves.find(({rule, time}) => rule === "shade" && time < "12:00");
  assert.ok(morning && sunPosition(LONDON, morning.at).azimuth < 80, moves.map(({time, rule}) => `${time} ${rule}`).join(", "));
  const shade = moves.find(({rule, time}) => rule === "shade" && time > "12:00");
  assert.ok(shade && shade.time > "18:00", moves.map(({time, rule}) => `${time} ${rule}`).join(", "));
  assert.ok(sunPosition(LONDON, shade.at).azimuth > 280);
});

test("a person's move, from a button, Home Assistant or by hand, wins until the next phase; then the policy takes over", () => {
  // A button at 12:00 opens the shaded south blind fully (a request it didn't send).
  const button = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor,
    events: [["12:00", () => ({kind: "cover", requestId: "button-1", source: null, position: 100, observedPosition: 100, manual: false})]]});
  const after = button.moves.filter(({time}) => time >= "12:00");
  // Nothing until sunset, the next boundary, when night closes it.
  assert.deepEqual(after.map(({position, rule}) => [position, rule]), [[0, "night"]]);
  assert.ok(button.decisions.some(({rule, reason}) => rule === "person" && /^held: moved by hand until 21:2\d$/.test(reason)));
  // Home Assistant's request, with its own source: the same.
  const homeAssistant = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor,
    events: [["12:00", () => ({kind: "cover", requestId: "ha-1", source: "homeassistant", position: 60, observedPosition: 60, manual: false})]]});
  assert.deepEqual(homeAssistant.moves.filter(({time}) => time >= "12:00").map(({rule}) => rule), ["night"]);
  // By hand at the motor: the controller latches a hold on the policy's own request.
  const hand = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor,
    events: [["12:00", (cover) => ({kind: "cover", ...cover, observedPosition: 70, manual: true})]]});
  assert.deepEqual(hand.moves.filter(({time}) => time >= "12:00").map(({rule}) => rule), ["night"]);
  // The policy's own requests are never taken for a person's.
  const own = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor});
  assert.ok(!own.decisions.some(({rule}) => rule === "person"));
});

test("a person's move holds until the phase changes, never at a sunrise, sunset or wake that falls inside the night", () => {
  const opened = (time: string) => [time, () => ({kind: "cover", requestId: `person-${time}`, source: null, position: 100, observedPosition: 100, manual: false})] as [string, (cover: Cover) => ComfortEvent];
  // June, bed 22:30: opened at 23:00. Not shut at sunrise (04:4x, inside the night); the morning at 07:00 keeps it open.
  const june = simulate({date: "2026-06-21", facing: SOUTH, config: {bedTime: "22:30", hasContact: false}, events: [opened("23:00")], hours: 24 + 12});
  assert.deepEqual(june.moves.filter(({at}) => at > new Date("2026-06-21T23:00:00").getTime()).map(({time, position}) => `${time} ${position}`), []);
  // June, bed 20:00 (before sunset): opened at 20:30. Not shut at sunset (21:2x, inside the night).
  const early = simulate({date: "2026-06-21", facing: SOUTH, config: {bedTime: "20:00", hasContact: false}, events: [opened("20:30")]});
  assert.deepEqual(early.moves.filter(({time}) => time > "20:30").map(({time, position}) => `${time} ${position}`), []);
  // December, wake 07:00 before sunrise (08:0x): opened at 06:30. Not shut at wake; morning at sunrise keeps it open.
  const december = simulate({date: "2026-12-21", facing: SOUTH, config: {hasContact: false}, events: [opened("06:30")]});
  assert.deepEqual(december.moves.filter(({time}) => time > "06:30" && time < "12:00").map(({time, position}) => `${time} ${position}`), []);
});

test("bedtime starts night unless a person moved the cover just before it: then their move holds through it", () => {
  // A bedtime before sunset (a child's room): night at bedtime.
  const early = simulate({date: "2026-06-21", facing: NORTH, room: summerRoom, outdoor: summerOutdoor, config: {bedTime: "20:00"}});
  assert.deepEqual([early.moves.at(-1)!.time, early.moves.at(-1)!.rule], ["20:00", "night"]);
  // Moved at 19:50, ten minutes before: held past bedtime, and through the night (its sunset is no change of
  // phase), to the morning.
  const moved = simulate({date: "2026-06-21", facing: NORTH, room: summerRoom, outdoor: summerOutdoor, config: {bedTime: "20:00"},
    events: [["19:50", () => ({kind: "cover", requestId: "button-2", source: null, position: 60, observedPosition: 60, manual: false})]]});
  assert.ok(!moved.moves.some(({rule, time}) => rule === "night" && time > "19:50"), moved.moves.map(({time, rule}) => `${time} ${rule}`).join(", "));
  assert.ok(moved.decisions.some(({rule, reason}) => rule === "person" && reason === "held: moved by hand until 07:00"));
  // Moved at 19:00, an hour before: bedtime ends the hold.
  const earlier = simulate({date: "2026-06-21", facing: NORTH, room: summerRoom, outdoor: summerOutdoor, config: {bedTime: "20:00"},
    events: [["19:00", () => ({kind: "cover", requestId: "button-3", source: null, position: 60, observedPosition: 60, manual: false})]]});
  assert.equal(earlier.moves.find(({rule}) => rule === "night")!.time, "20:00");
});

test("an open window: the policy goes no lower than the safe position, and a window opened at night raises the cover at once", () => {
  // Open all day: the shade stops at 80%, and night too.
  const open = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, contact: () => "open"});
  assert.ok(open.moves.every(({position}) => position >= 80), open.moves.map(({position}) => position).join());
  assert.ok(open.decisions.some(({reason}) => reason === "window open: no lower than 80%"));
  // Opened at 23:30 with the cover closed: up to 80% then, dwell or not.
  const night = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, contact: (h) => (h >= 23.5 ? "open" : "closed")});
  assert.deepEqual(night.moves.filter(({time}) => time >= "23:00").map(({time, position}) => [time, position]), [["23:30", 80]]);
  // Not over a person's move: they closed it by hand at 23:00, then opened the window. It stays closed.
  const held = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, contact: (h) => (h >= 23.5 ? "open" : "closed"),
    events: [["23:00", () => ({kind: "cover", requestId: "button-4", source: null, position: 0, observedPosition: 0, manual: false})]]});
  assert.deepEqual(held.moves.filter(({time}) => time >= "23:00"), []);
  assert.ok(held.decisions.some(({rule, reason, held: wait}) => rule === "person" && wait === null && /^held: moved by hand until/.test(reason)));
  // While the window stays open their hold outlasts the phase: closed by hand at 21:40 (after sunset, bed 22:30),
  // window opened at 22:00: nothing at bedtime. The window closed at 23:10 (shut a minute later): the hold, its phase
  // passed, ends, and the policy wants night: the cover is already closed, so nothing moves.
  const bedtime = simulate({date: "2026-06-21", facing: SOUTH, config: {bedTime: "22:30"}, contact: (h) => (h >= 22 && h < 23 + 10 / 60 ? "open" : "closed"),
    events: [["21:40", () => ({kind: "cover", requestId: "button-7", source: null, position: 0, observedPosition: 0, manual: false})]]});
  assert.deepEqual(bedtime.moves.filter(({time}) => time >= "21:40"), []);
  assert.ok(bedtime.decisions.some(({reason}) => reason === "held: moved by hand until the window is closed"));
  assert.equal(bedtime.decisions.at(-1)!.rule, "night");
  // An unavailable sensor doesn't keep a hold, and doesn't raise the blind either (the person, 2026-12-05): closed by
  // hand at 21:40, sensor down from 22:00, bedtime ends the hold and the blind stays closed.
  const dead = simulate({date: "2026-06-21", facing: SOUTH, config: {bedTime: "22:30"}, contact: (h) => (h >= 22 ? "unavailable" : "closed"),
    events: [["21:40", () => ({kind: "cover", requestId: "button-8", source: null, position: 0, observedPosition: 0, manual: false})]]});
  assert.deepEqual(dead.moves.filter(({time}) => time >= "21:40"), []);
});

test("a window left open keeps a person's hold across the morning; once it's shut, the policy resumes from the phase then", () => {
  // Closed by hand at 23:00 on the 20th, window opened at 23:30 and forgotten until 12:00 on the 21st.
  const run = simulate({date: "2026-06-20", facing: SOUTH, room: () => 21, hours: 40,
    contact: (_hour, elapsed) => (elapsed >= 23.5 && elapsed < 36 ? "open" : "closed"),
    events: [["23:00", () => ({kind: "cover", requestId: "button-9", source: null, position: 0, observedPosition: 0, manual: false})]]});
  const after = run.moves.filter(({at}) => at > new Date("2026-06-20T23:00:00").getTime());
  // Nothing through the night and the morning; once shut (a minute after 12:00), the day's target: open for light.
  assert.deepEqual(after.map(({time, position, rule}) => [time, position, rule]), [["12:05", 100, "light"]], after.map(({time}) => time).join());
});

test("a window sensor that's unavailable counts as open (H-a): shading and night stop at the safe position, and the reason names it", () => {
  const dead = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, contact: () => "unavailable"});
  assert.ok(dead.moves.length > 0 && dead.moves.every(({position}) => position >= 80));
  assert.ok(dead.decisions.some(({reason}) => reason === "window sensor unavailable: no lower than 80%"));
  // Never read at all: the same.
  const config: ComfortConfig = {...COMFORT_DEFAULTS, source: "comfort:test", place: LONDON, facing: SOUTH};
  const start = new Date("2026-06-21T23:30:00").getTime();
  const read = transitionComfort(undefined, {kind: "cover", requestId: null, source: null, position: null, observedPosition: 100, manual: false}, config, start);
  assert.deepEqual([read.rule, read.reason], ["warming-up", "starting: reading the window contact"]);
  const result = transitionComfort(read.state, {kind: "tick"}, config, start + 5 * 60_000);
  // Never read: as open, no lower than the safe position (the cover, at 100%, is above it).
  assert.deepEqual([result.target, result.reason], [80, "window not read yet: no lower than 80%"]);
  // A window with no contact wired: no window rule at all.
  const none = transitionComfort(undefined, {kind: "cover", requestId: null, source: null, position: null, observedPosition: 100, manual: false},
    {...config, hasContact: false}, start);
  assert.deepEqual([none.target, none.request?.position], [0, 0]);
});

test("a flapping contact never drives the cover: closed must hold a minute after being open before it goes below the safe position", () => {
  const config: ComfortConfig = {...COMFORT_DEFAULTS, source: "comfort:test", place: LONDON, facing: SOUTH};
  let at = new Date("2026-06-21T23:00:00").getTime();
  let result = transitionComfort(undefined, {kind: "cover", requestId: "earlier", source: null, position: 0, observedPosition: 0, manual: false}, config, at);
  result = transitionComfort(result.state, {kind: "contact", state: "closed"}, config, at);
  assert.equal(result.request, null, "closed at night, already closed");
  const asked: number[] = [];
  let cover = {requestId: "earlier", source: null as string | null, position: 0, observedPosition: 0, manual: false};
  // Chattering open and closed every 20 seconds for ten minutes.
  for (let i = 0; i < 30; i += 1) {
    at += 20_000;
    result = transitionComfort(result.state, {kind: "contact", state: i % 2 ? "closed" : "open"}, config, at);
    if (result.request) {
      asked.push(result.request.position);
      cover = {requestId: result.request.requestId, source: config.source, position: result.request.position, observedPosition: result.request.position, manual: false};
    }
    result = transitionComfort(result.state, {kind: "cover", ...cover}, config, at);
    result = transitionComfort(result.state, {kind: "tick"}, config, at);
    if (result.request) asked.push(result.request.position);
  }
  // Up to the safe position once, and it stays there: no close ever held a minute.
  assert.deepEqual(asked, [80]);
  // Settled closed for a minute, and past the dwell: night again.
  at += 31 * 60_000;
  result = transitionComfort(result.state, {kind: "tick"}, config, at);
  assert.equal(result.request?.position, 0);
});

test("stale readings: an old room temperature isn't used, outdoor stands in for it, and with neither the cover is open for light", () => {
  // The room's sensor last reported at 06:00; outdoor is hot all day.
  const stale = simulate({date: "2026-06-21", facing: SOUTH, room: (h) => (h < 6 ? 21 : null), outdoor: () => 27});
  assert.ok(stale.moves.some(({rule}) => rule === "shade"));
  assert.ok(stale.decisions.some(({reason}) => reason === "shading: sun on the glass, 27 °C outdoor (room reading stale)"));
  // No readings at all: never hot or cold, so open for light all day.
  const none = simulate({date: "2026-06-21", facing: SOUTH});
  assert.deepEqual(none.moves.map(({rule}) => rule), ["light", "night"]);
  // A cold room on a warm day: the room's reading wins, so it opens to the sun rather than shading.
  const cold = simulate({date: "2026-06-21", facing: SOUTH, room: () => 17, outdoor: () => 27});
  assert.ok(!cold.moves.some(({rule}) => rule === "shade"));
  assert.ok(cold.decisions.some(({rule}) => rule === "sun"));
});

test("margins and limits: temperature at the band's edge, a minimum dwell, and a low daily cap for battery motors", () => {
  // The room hovering at 23 ± 0.4 °C every five minutes, with the sun on the glass: one shade, no hunting.
  const hovering = simulate({date: "2026-06-21", facing: SOUTH, room: (h) => 23 + (Math.round(h * 12) % 2 ? 0.4 : -0.4)});
  const shading = hovering.moves.filter(({rule}) => rule === "shade" || rule === "light");
  assert.ok(shading.length <= 3, shading.map(({time, rule}) => `${time} ${rule}`).join(", "));
  // Swinging hot and cold every 15 minutes: moves at least 30 minutes apart, except phase changes.
  const swinging = simulate({date: "2026-06-21", facing: SOUTH, room: (h) => (Math.floor(h * 4) % 2 ? 26 : 16), config: {dailyCap: 100}});
  const comfort = swinging.moves.filter(({rule}) => rule === "shade" || rule === "sun" || rule === "light");
  for (let i = 1; i < comfort.length; i += 1) assert.ok(comfort[i]!.at - comfort[i - 1]!.at >= 30 * 60_000, `${comfort[i - 1]!.time} then ${comfort[i]!.time}`);
  // With the default cap of 6, comfort moves stop for the day, and say so; night still closes it.
  const capped = simulate({date: "2026-06-21", facing: SOUTH, room: (h) => (Math.floor(h * 4) % 2 ? 26 : 16)});
  assert.ok(capped.moves.length <= 7, capped.moves.map(({time, rule}) => `${time} ${rule}`).join(", "));
  assert.ok(capped.decisions.some(({held, reason}) => held === "daily-cap" && /daily limit of 6 moves reached/.test(reason)));
  assert.equal(capped.moves.at(-1)!.rule, "night");
});

test("both UK clock-change days: phases fire once each, the morning at local wake, and a bedtime in the skipped or repeated hour once", () => {
  for (const date of ["2026-03-29", "2026-10-25"]) {
    const {moves} = simulate({date, facing: SOUTH, room: () => 21, outdoor: () => 10});
    assert.deepEqual(moves.map(({rule}) => rule), ["light", "night"], `${date}: ${moves.map(({time, rule}) => `${time} ${rule}`).join(", ")}`);
    const sun = sunDay(LONDON, day(date));
    assert.ok(minutesBetween(moves[0]!.at, Math.max(sun.sunrise!, new Date(`${date}T07:00:00`).getTime())) <= 5, `${date} morning ${moves[0]!.time}`);
    // A bedtime of 01:30: in the hour skipped in March, the hour repeated in October. Night from the evening before; the
    // 01:30 boundary passes once, so a person's move at 01:00 holds until it, not twice.
    const late = simulate({date, facing: SOUTH, config: {bedTime: "01:30"}, cover: {requestId: "earlier", source: null, position: 0, observedPosition: 0, manual: false},
      events: [["00:30", () => ({kind: "cover", requestId: "button-5", source: null, position: 50, observedPosition: 50, manual: false})]], hours: 6});
    const back = late.moves.filter(({rule}) => rule === "night");
    assert.equal(back.length, 1, `${date}: ${late.moves.map(({time, rule}) => `${time} ${rule}`).join(", ")}`);
  }
});

test("after a restart: nothing is asked until the cover is read; then the current target, without replaying missed phases; a saved hold survives", () => {
  const config: ComfortConfig = {...COMFORT_DEFAULTS, source: "comfort:test", place: LONDON, facing: SOUTH};
  const noon = new Date("2026-06-21T14:00:00").getTime();
  // Started at 14:00 with no saved state: warming up, the window read closed.
  const started = transitionComfort(undefined, {kind: "tick"}, config, noon);
  assert.deepEqual([started.request, started.rule], [null, "warming-up"]);
  const first = transitionComfort(started.state, {kind: "contact", state: "closed"}, config, noon);
  assert.deepEqual([first.request, first.reason], [null, "starting: reading the cover"]);
  // The cover's reading: already open, so no move (an unneeded move costs battery).
  const read = transitionComfort(first.state, {kind: "cover", requestId: "earlier", source: null, position: 100, observedPosition: 100, manual: false}, config, noon + 60_000);
  assert.deepEqual([read.request, read.rule], [null, "light"]);
  // A cover found closed at 14:00 opens: the current phase, not the night it missed.
  const closed = transitionComfort(first.state, {kind: "cover", requestId: "earlier", source: null, position: 0, observedPosition: 0, manual: false}, config, noon + 60_000);
  assert.equal(closed.request?.position, 100);
  // Without a cover reading, it decides once the warm-up has passed.
  assert.equal(transitionComfort(first.state, {kind: "tick"}, config, noon + 5 * 60_000).request?.position, 100);
  // A hold saved before a redeploy still holds after it.
  const saved = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, hours: 13,
    events: [["12:00", () => ({kind: "cover", requestId: "button-6", source: null, position: 100, observedPosition: 100, manual: false})]]}).state;
  const restarted = transitionComfort(JSON.parse(JSON.stringify(saved)) as ComfortState, {kind: "tick"}, config, new Date("2026-06-21T13:05:00").getTime());
  assert.equal(restarted.rule, "person");
});

test("a cover that only opens and closes: no shading, closed at night, open where it must stay above the safe position", () => {
  const plain = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, config: {positions: false}});
  assert.deepEqual(plain.moves.map(({position}) => position), [100, 0]);
  assert.ok(plain.decisions.some(({reason}) => reason === "open: can't shade without positions"));
  const open = simulate({date: "2026-06-21", facing: SOUTH, contact: () => "open", config: {positions: false}});
  assert.ok(open.moves.every(({position}) => position === 100));
});

test("switched off it asks nothing and says off; switched on it decides at once. A dry run says what it would do and sends nothing", () => {
  const off = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor,
    events: [["00:00", () => ({kind: "enable", enabled: false})], ["12:00", () => ({kind: "enable", enabled: true})]]});
  assert.ok(off.decisions.some(({rule, reason}) => rule === "off" && reason === "off"));
  assert.equal(off.moves[0]!.time, "12:00", off.moves.map(({time}) => time).join());
  const dry = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, config: {dryRun: true}});
  // The cover never moved, yet it said each move once.
  assert.equal(dry.cover.observedPosition, 0);
  assert.deepEqual(dry.moves.map(({rule}) => rule), ["light", "shade", "light", "night"]);
  assert.ok(dry.decisions.every(({dryRun}) => dryRun));
  assert.ok(dry.decisions.some(({reason}) => /^dry run: would move to 20%, shading: sun on the glass/.test(reason)));
});

test("a restart with a saved state: the warm-up begins again, the old cover and window readings count as unread, the hold and moves are kept (#313)", () => {
  const config: ComfortConfig = {...COMFORT_DEFAULTS, source: "comfort:test", place: LONDON, facing: SOUTH};
  // A day run until 12:30, with a person's move at 12:00: saved, as a file context store keeps it.
  const before = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, hours: 12.5,
    events: [["12:00", () => ({kind: "cover", requestId: "button-10", source: null, position: 100, observedPosition: 100, manual: false})]]}).state;
  const saved = JSON.parse(JSON.stringify(before)) as ComfortState;
  assert.ok(saved.cover && saved.contact && saved.hold && saved.lastMoveAt !== null);
  // Node-RED restarts at 13:00 (the cover may have moved meanwhile).
  const at = new Date("2026-06-21T13:00:00").getTime();
  const started = transitionComfort(saved, {kind: "start"}, config, at);
  assert.deepEqual([started.request, started.rule], [null, "warming-up"]);
  assert.deepEqual([started.state.startedAt, started.state.cover, started.state.contact], [at, null, null]);
  assert.deepEqual([started.state.hold, started.state.lastMoveAt, started.state.moves], [saved.hold, saved.lastMoveAt, saved.moves]);
  // A tick before anything is read asks nothing.
  assert.equal(transitionComfort(started.state, {kind: "tick"}, config, at + 60_000).request, null);
  // The window and the cover read: the person's hold from before the restart still stands.
  const shut = transitionComfort(started.state, {kind: "contact", state: "closed"}, config, at + 60_000);
  const read = transitionComfort(shut.state, {kind: "cover", requestId: "button-10", source: null, position: 100, observedPosition: 30, manual: false}, config, at + 90_000);
  assert.deepEqual([read.request, read.rule], [null, "person"]);
  // Without the hold, the fresh reading (30%, moved while Node-RED was down) is what it decides from.
  const fresh = transitionComfort({...started.state, hold: null}, {kind: "contact", state: "closed"}, config, at + 60_000);
  const decided = transitionComfort(fresh.state, {kind: "cover", requestId: "button-10", source: null, position: 100, observedPosition: 30, manual: false}, config, at + 90_000);
  assert.equal(decided.state.cover?.observedPosition, 30);
  assert.notEqual(decided.rule, "warming-up");
});

test("a night restart with the window not yet read leaves a closed blind closed: an unread contact lowers nothing below where the cover is, and raises nothing (#313)", () => {
  const config: ComfortConfig = {...COMFORT_DEFAULTS, source: "comfort:test", place: LONDON, facing: SOUTH, bedTime: "22:30"};
  // The window read closed, and night closed the cover; saved, as a file context store keeps it.
  const evening = simulate({date: "2026-06-21", facing: SOUTH, config: {bedTime: "22:30"}, hours: 24}).state;
  assert.equal(evening.lastTarget, 0);
  // Node-RED restarts at 01:00; the cover reads closed, and the contact, reporting only on a change, says nothing.
  const at = new Date("2026-06-22T01:00:00").getTime();
  let result = transitionComfort(JSON.parse(JSON.stringify(evening)) as ComfortState, {kind: "start"}, config, at);
  result = transitionComfort(result.state, {kind: "cover", requestId: "r0", source: "comfort:test", position: 0, observedPosition: 0, manual: false}, config, at + 30_000);
  // Past the warm-up, every five minutes until morning: nothing asked.
  for (let minute = 5; minute < 4 * 60; minute += 5) {
    result = transitionComfort(result.state, {kind: "tick"}, config, at + minute * 60_000);
    assert.equal(result.request, null, `${minute} minutes after the restart: ${result.reason}`);
  }
  // A cover above the safe position at night, window unread: down to the safe position, no lower.
  let high = transitionComfort(JSON.parse(JSON.stringify(evening)) as ComfortState, {kind: "start"}, config, at);
  high = transitionComfort(high.state, {kind: "cover", requestId: "r0", source: null, position: 90, observedPosition: 90, manual: false}, config, at + 30_000);
  high = transitionComfort(high.state, {kind: "tick"}, config, at + 6 * 60_000);
  assert.deepEqual([high.request?.position, high.reason], [80, "window not read yet: no lower than 80%"]);
  // Once the contact reports closed, night closes it as usual.
  const read = transitionComfort(high.state, {kind: "contact", state: "closed"}, config, at + 60 * 60_000);
  assert.equal(read.target, 0);
});

test("a window sensor that dies never raises a closed blind, and stops the policy lowering one below where it is (the person, 2026-12-05)", () => {
  // Closed by the policy at sunset; the sensor goes unavailable at 23:00: the blind stays closed all night.
  const night = simulate({date: "2026-06-21", facing: SOUTH, contact: (h) => (h >= 23 ? "unavailable" : "closed")});
  assert.deepEqual(night.moves.filter(({time}) => time >= "23:00"), []);
  // Dead all day, from a blind open at 100%: shading stops at the safe position, 80%, and night at whatever it is then.
  const day = simulate({date: "2026-06-21", facing: SOUTH, room: summerRoom, outdoor: summerOutdoor, contact: () => "unavailable",
    cover: {requestId: "earlier", source: null, position: 100, observedPosition: 100, manual: false}});
  assert.ok(day.moves.every(({position}) => position >= 80), day.moves.map(({time, position}) => `${time} ${position}`).join(", "));
  assert.ok(day.decisions.some(({reason}) => reason === "window sensor unavailable: no lower than 80%"));
  // A window that really opens still raises a closed blind to the safe position.
  const opened = simulate({date: "2026-06-21", facing: SOUTH, contact: (h) => (h >= 23.5 ? "open" : "closed")});
  assert.deepEqual(opened.moves.filter(({time}) => time >= "23:00").map(({time, position}) => [time, position]), [["23:30", 80]]);
});
