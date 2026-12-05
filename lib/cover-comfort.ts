"use strict";

// The cover comfort policy's decisions, as a pure reducer: one cover's target
// position from the sun on its window, the room's and outdoor temperatures,
// the window's contact, the house's wake and bed times, and what a person did.
// The node (wires, status, Home Assistant) is separate.
//
// Positions are 0 closed to 100 open, as the cover controller's. Rules, highest
// first:
//   1. The window: while its contact reads open, the policy asks for nothing
//      below the safe position. While it is unavailable or not yet read (it
//      may be open), the policy asks for nothing below where the cover is, up
//      to the safe position, and raises nothing: a dead sensor never raises a
//      closed blind. A window that opens with the cover below it raises the
//      cover to it,
//      unless a person's move holds the cover: theirs stays where they put it,
//      until the window is shut again even if the phase changes meanwhile.
//   2. A person's move (any request the policy didn't send, or a hold the
//      cover controller latched) wins until the phase next changes: morning,
//      evening, or bedtime (which starts the night, or is in it).
//   3. Night, from sunset or bedtime (whichever is first) to sunrise or wake
//      (whichever is later): the night position.
//   4. Hot, with the sun on the glass: the shade position.
//   5. Cold, with the sun on the glass: fully open, for its warmth.
//   6. Otherwise, by day: open, for light.
// The sun is worked out in UTC; wake and bed are local wall-clock times on the
// local date, as the circadian policy's are, so a clock change moves them
// with the clocks and the sun not at all.

import {clockMinutes} from "./circadian-schedule";
import {sunDay, sunPosition, type Place} from "./sun-position";

export interface ComfortConfig {
  // Its requests' source, which tells its own requests from a person's.
  source: string;
  place: Place;
  // The window's compass facing, degrees clockwise from north.
  facing: number;
  // How far either side of the facing the sun still reaches the glass, and the
  // margin it must cross to change its mind.
  sunHalfAngle: number;
  sunMargin: number;
  // The lowest the sun counts on the glass (trees, roofs), and its margin.
  minElevation: number;
  elevationMargin: number;
  // The room's comfort band, °C, and the margin back inside it before hot or
  // cold ends.
  comfortLow: number;
  comfortHigh: number;
  temperatureMargin: number;
  // A temperature older than this is not used.
  readingMaxAgeMs: number;
  // Whether the cover takes positions; one that only opens and closes doesn't
  // shade, closes for night, and opens fully where it must stay above the safe
  // position.
  positions: boolean;
  openPosition: number;
  shadePosition: number;
  nightPosition: number;
  safePosition: number;
  // No comfort move within this long of its last move; the window, a phase
  // change or being switched on are exempt.
  dwellMs: number;
  // Moves a day (battery motors): comfort moves stop once this many moves
  // were made that local day; the window and phase changes still move it.
  dailyCap: number;
  // Whether the window has a contact wired. Without one the window rule never
  // applies; with one, a contact that is unavailable or not yet read counts
  // as an open window.
  hasContact: boolean;
  // A window that was open must read closed this long before the cover goes
  // below the safe position, so a flapping contact can't drive it.
  contactSettleMs: number;
  // A person's move this close before bedtime still holds through it.
  bedtimeGraceMs: number;
  // After a start, nothing is asked until the cover (and the contact) have
  // been read, or this long.
  warmupMs: number;
  wakeTime: string;
  bedTime: string;
  // Decides and says what it would do, but asks for nothing.
  dryRun: boolean;
}

export const COMFORT_DEFAULTS: Omit<ComfortConfig, "source" | "place" | "facing"> = {
  sunHalfAngle: 80,
  sunMargin: 5,
  minElevation: 5,
  elevationMargin: 1,
  comfortLow: 19,
  comfortHigh: 23,
  temperatureMargin: 1,
  readingMaxAgeMs: 2 * 3_600_000,
  positions: true,
  openPosition: 100,
  shadePosition: 20,
  nightPosition: 0,
  safePosition: 80,
  dwellMs: 30 * 60_000,
  dailyCap: 6,
  hasContact: true,
  contactSettleMs: 60_000,
  bedtimeGraceMs: 15 * 60_000,
  warmupMs: 5 * 60_000,
  wakeTime: "07:00",
  bedTime: "23:00",
  dryRun: false
};

export type ContactState = "open" | "closed" | "unavailable";

export type ComfortEvent =
  // Decide now (the node ticks every few minutes).
  | {kind: "tick"}
  // The node has (re)started: a redeploy or a Node-RED restart, which keeps
  // a saved state with a context store. The warm-up begins again, and the
  // cover and window readings from before count as unread; a person's hold,
  // the last move and the day's moves are kept.
  | {kind: "start"}
  // The cover controller's state output: its current request and the cover's
  // observed position, and whether it latched a person's move.
  | {kind: "cover"; requestId: string | null; source: string | null; position: number | null; observedPosition: number | null; manual: boolean}
  | {kind: "temperature"; scope: "room" | "outdoor"; celsius: number}
  | {kind: "contact"; state: ContactState}
  | {kind: "enable"; enabled: boolean}
  // The house schedule's times, when it changes.
  | {kind: "schedule"; wakeTime?: string; bedTime?: string};

interface Reading {
  celsius: number;
  at: number;
}

export interface ComfortState {
  enabled: boolean;
  startedAt: number | null;
  cover: {requestId: string | null; source: string | null; observedPosition: number | null; manual: boolean; at: number} | null;
  room: Reading | null;
  outdoor: Reading | null;
  // Since when it reads this, and whether it was open before.
  contact: {state: ContactState; since: number; afterOpen: boolean} | null;
  // The house schedule's times, when one sent them.
  schedule: {wakeTime: string; bedTime: string} | null;
  // Decisions kept for their margins.
  hot: boolean;
  cold: boolean;
  sunOn: boolean;
  // A person's move, held until the next phase.
  hold: {since: number; until: number} | null;
  // The latest phase boundary passed, to notice the next one.
  phaseAt: number | null;
  lastTarget: number | null;
  // The cover's request when it last asked: until the controller reports
  // another, its own request is still on its way.
  sentOver: string | null;
  lastMoveAt: number | null;
  moves: {day: string; count: number};
  sequence: number;
}

export type ComfortRule = "off" | "warming-up" | "window" | "person" | "night" | "shade" | "sun" | "light";

export interface ComfortRequest {
  // 0 closed to 100 open.
  position: number;
  // Its own request id, from the source and a sequence.
  requestId: string;
}

export interface ComfortResult {
  state: ComfortState;
  // What to ask the cover controller now; null for nothing. In a dry run,
  // what it would ask, never sent.
  request: ComfortRequest | null;
  dryRun: boolean;
  // Where it wants the cover, and why, for its status and Home Assistant.
  target: number | null;
  rule: ComfortRule;
  reason: string;
  // Why it didn't move to its target, when it didn't.
  held: "dwell" | "daily-cap" | null;
}

export function initialComfortState(): ComfortState {
  return {
    enabled: true,
    startedAt: null,
    cover: null,
    room: null,
    outdoor: null,
    contact: null,
    schedule: null,
    hot: false,
    cold: false,
    sunOn: false,
    hold: null,
    phaseAt: null,
    lastTarget: null,
    sentOver: null,
    lastMoveAt: null,
    moves: {day: "", count: 0},
    sequence: 0
  };
}

// A saved state, as kept across a redeploy; anything missing is as new.
function restore(saved: Partial<ComfortState> | undefined): ComfortState {
  const state = {...initialComfortState(), ...(saved ?? {})};
  state.moves = {...state.moves};
  return state;
}

const angleBetween = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
const localDay = (at: number) => {
  const date = new Date(at);
  return {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()};
};
const dayKey = (at: number) => {
  const {year, month, day} = localDay(at);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};
// A local wall-clock time on a local date, as an instant. A time in the hour a
// clock change skips comes out an hour later; one in the repeated hour, at its
// first occurrence: once each.
const localInstant = (date: {year: number; month: number; day: number}, clock: string, nextDay = false) => {
  const minutes = clockMinutes(clock) ?? 0;
  return new Date(date.year, date.month - 1, date.day + (nextDay ? 1 : 0), Math.floor(minutes / 60), minutes % 60).getTime();
};

// Where the phase changes: morning (the later of sunrise and wake), evening
// (the earlier of sunset and bedtime), and bedtime itself. A sunrise, sunset
// or wake inside the night isn't one.
type BoundaryKind = "morning" | "evening" | "bedtime";
interface Boundary {
  at: number;
  kind: BoundaryKind;
}

// One local date's day: its morning (the later of sunrise and wake), its
// evening (the earlier of sunset and bedtime), and its phase boundaries.
function dayOf(config: ComfortConfig, schedule: {wakeTime: string; bedTime: string}, date: {year: number; month: number; day: number}) {
  const sun = sunDay(config.place, date);
  const wake = localInstant(date, schedule.wakeTime);
  // A bedtime before noon is after midnight: the next date's.
  const bed = localInstant(date, schedule.bedTime, (clockMinutes(schedule.bedTime) ?? 0) < 12 * 60);
  // In a polar night the sun brings no morning; in a polar day, no evening.
  const morning = Math.max(sun.sunrise ?? wake, wake);
  const evening = Math.min(sun.sunset ?? bed, bed);
  const boundaries: Boundary[] = [{at: morning, kind: "morning"}, {at: evening, kind: "evening"}];
  if (bed !== evening) boundaries.push({at: bed, kind: "bedtime"});
  return {morning, evening, bed, boundaries};
}

// The phase at an instant, and the boundaries around it.
function phaseAt(config: ComfortConfig, schedule: {wakeTime: string; bedTime: string}, now: number) {
  const today = localDay(now);
  const days = [-1, 0, 1].map((offset) => {
    const date = new Date(today.year, today.month - 1, today.day + offset);
    return dayOf(config, schedule, {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()});
  });
  const edges = days.flatMap(({morning, evening}) => [{at: morning, night: false}, {at: evening, night: true}])
    .filter(({at}) => at <= now).sort((a, b) => a.at - b.at);
  const night = edges.length ? edges.at(-1)!.night : true;
  const boundaries = days.flatMap(({boundaries}) => boundaries).sort((a, b) => a.at - b.at);
  const passed = boundaries.filter(({at}) => at <= now).at(-1)?.at ?? null;
  return {night, boundaries, passed, bedtimes: new Set(days.map(({bed}) => bed))};
}

// The time a person's move made at `since` holds until: the next phase
// boundary, past a bedtime (or an evening that is bedtime) only just after it.
function holdUntil(config: ComfortConfig, boundaries: Boundary[], bedtimes: Set<number>, since: number): number {
  const isBedtime = (boundary: Boundary) => boundary.kind === "bedtime" || (boundary.kind === "evening" && bedtimes.has(boundary.at));
  const next = boundaries.find((boundary) => boundary.at > since && !(isBedtime(boundary) && boundary.at - since <= config.bedtimeGraceMs));
  return next?.at ?? since + 24 * 3_600_000;
}

const fresh = (reading: Reading | null, config: ComfortConfig, now: number) =>
  reading !== null && now - reading.at <= config.readingMaxAgeMs ? reading.celsius : null;

const round = (value: number) => Math.round(value * 10) / 10;

export function transitionComfort(saved: Partial<ComfortState> | undefined, event: ComfortEvent, config: ComfortConfig, now: number): ComfortResult {
  const state = restore(saved);
  if (state.startedAt === null) state.startedAt = now;
  let enabledNow = false;
  let windowOpened = false;

  // Take in the event.
  switch (event.kind) {
    case "tick":
      break;
    case "start":
      state.startedAt = now;
      state.cover = null;
      state.contact = null;
      break;
    case "cover": {
      const before = state.cover;
      // A request the policy didn't send, new since it last read the cover, or
      // a hold the controller latched: a person's move. The first reading after
      // a start is the cover as it was, not a move, unless it is a hold.
      const newRequest = before !== null && event.requestId !== null && event.requestId !== before.requestId && event.source !== config.source;
      const newHold = event.manual && !(before?.manual ?? false);
      if (newRequest || newHold) state.hold = {since: now, until: 0};
      state.cover = {requestId: event.requestId, source: event.source, observedPosition: event.observedPosition, manual: event.manual, at: now};
      break;
    }
    case "temperature":
      if (Number.isFinite(event.celsius)) state[event.scope] = {celsius: event.celsius, at: now};
      break;
    case "contact": {
      if (state.contact?.state !== event.state) {
        windowOpened = event.state === "open";
        state.contact = {state: event.state, since: now, afterOpen: state.contact?.state === "open"};
      }
      break;
    }
    case "enable":
      enabledNow = event.enabled && !state.enabled;
      state.enabled = event.enabled;
      break;
    case "schedule": {
      const current = state.schedule ?? {wakeTime: config.wakeTime, bedTime: config.bedTime};
      const wakeTime = clockMinutes(event.wakeTime) !== null ? event.wakeTime!.trim() : current.wakeTime;
      const bedTime = clockMinutes(event.bedTime) !== null ? event.bedTime!.trim() : current.bedTime;
      state.schedule = {wakeTime, bedTime};
      break;
    }
  }

  const schedule = state.schedule ?? {wakeTime: config.wakeTime, bedTime: config.bedTime};
  const phase = phaseAt(config, schedule, now);
  // A boundary passed since it last decided: a new phase, which ends a hold.
  const phaseChanged = state.phaseAt !== null && phase.passed !== null && phase.passed > state.phaseAt;
  if (phase.passed !== null) state.phaseAt = phase.passed;
  if (state.hold && state.hold.until === 0) state.hold.until = holdUntil(config, phase.boundaries, phase.bedtimes, state.hold.since);
  // A hold outlasts its phase while the window is open (a real open, not an
  // unavailable sensor), and the minute a just-closed window must stay
  // closed: so a person's closed blind isn't raised to the safe position.
  // Once the window is shut, a hold whose phase has passed ends.
  const windowHeldOpen = config.hasContact && state.contact !== null &&
    (state.contact.state === "open" || (state.contact.state === "closed" && state.contact.afterOpen && now - state.contact.since < config.contactSettleMs));
  if (state.hold && now >= state.hold.until && !windowHeldOpen) state.hold = null;

  // The sun on the glass, with its margins.
  const sun = sunPosition(config.place, now);
  const off = angleBetween(sun.azimuth, config.facing);
  state.sunOn = state.sunOn
    ? off < config.sunHalfAngle + config.sunMargin && sun.apparentElevation > config.minElevation - config.elevationMargin
    : off < config.sunHalfAngle - config.sunMargin && sun.apparentElevation > config.minElevation + config.elevationMargin;

  // Hot and cold, with their margins: the room's temperature, or outdoor's when
  // the room's is missing or stale; outdoor heat counts as hot unless the room
  // is cold.
  const room = fresh(state.room, config, now);
  const outdoor = fresh(state.outdoor, config, now);
  const margin = config.temperatureMargin;
  const above = (t: number | null, was: boolean) => t !== null && t > config.comfortHigh - (was ? margin : 0);
  const below = (t: number | null, was: boolean) => t !== null && t < config.comfortLow + (was ? margin : 0);
  state.cold = below(room ?? outdoor, state.cold);
  state.hot = !state.cold && (above(room, state.hot) || above(outdoor, state.hot));
  const temperatureNote = room !== null ? `${round(room)} °C` : outdoor !== null
    ? `${round(outdoor)} °C outdoor${state.room ? " (room reading stale)" : ""}` : "no temperature";

  // Where the cover is; in a dry run, where it would be once it had asked, as
  // the cover never moves.
  const observed = (config.dryRun ? state.lastTarget : null) ?? state.cover?.observedPosition ?? null;
  // A contact that may be open but can't say so: not read since the start
  // (a restart, or a sensor that reports only on a change), or unavailable
  // (a dead sensor). The policy asks for nothing lower than the cover is now,
  // up to the safe position, and raises nothing for it (#313; the person,
  // 2026-12-05: a dead sensor doesn't raise a closed blind). Open floors at
  // the safe position.
  const contactUnread = config.hasContact && state.contact === null;
  const contactUnsure = contactUnread || (config.hasContact && state.contact?.state === "unavailable");
  const safe = config.positions ? config.safePosition : config.openPosition;
  const floor = contactUnsure && observed !== null ? Math.min(safe, observed) : safe;
  // The window: closed, and if it was just open, for a while.
  const contact = state.contact?.state ?? "unavailable";
  const windowShut = !config.hasContact ||
    (contact === "closed" && (!state.contact!.afterOpen || now - state.contact!.since >= config.contactSettleMs));
  const windowNote = contactUnread ? "window not read yet" : contact === "open" ? "window open" : contact === "unavailable"
    ? "window sensor unavailable" : "window just closed";

  // The rules, highest first, for where it wants the cover.
  const full = config.openPosition;
  let target: number;
  let rule: ComfortRule;
  let reason: string;
  if (phase.night) {
    target = config.nightPosition;
    rule = "night";
    reason = "night";
  } else if (state.sunOn && state.hot && config.positions) {
    target = config.shadePosition;
    rule = "shade";
    reason = `shading: sun on the glass, ${temperatureNote}`;
  } else if (state.sunOn && state.cold) {
    target = full;
    rule = "sun";
    reason = `open to the sun: ${temperatureNote}`;
  } else {
    target = full;
    rule = "light";
    reason = state.hot && state.sunOn ? "open: can't shade without positions" : "open for light";
  }
  if (!windowShut && target < floor) {
    target = floor;
    rule = "window";
    reason = `${windowNote}: no lower than ${floor}%`;
  }

  const result = (request: ComfortRequest | null, finalRule: ComfortRule, finalReason: string, held: ComfortResult["held"] = null): ComfortResult => ({
    state, request, dryRun: config.dryRun, target: finalRule === "off" || finalRule === "warming-up" || finalRule === "person" ? null : target,
    rule: finalRule, reason: config.dryRun && request ? `dry run: would move to ${request.position}%, ${finalReason}` : finalReason, held
  });

  if (!state.enabled) return result(null, "off", "off");
  // After a start: nothing until the cover (and its window) have been read, or a while has passed.
  const unread = state.cover === null ? "the cover" : config.hasContact && state.contact === null ? "the window contact" : null;
  if (unread && now - state.startedAt < config.warmupMs) return result(null, "warming-up", `starting: reading ${unread}`);

  // A person's move holds the cover where they put it, even when the window
  // opens: the window floor limits only the policy's own targets.
  if (state.hold) {
    if (now >= state.hold.until) return result(null, "person", "held: moved by hand until the window is closed");
    const until = new Date(state.hold.until);
    return result(null, "person", `held: moved by hand until ${String(until.getHours()).padStart(2, "0")}:${String(until.getMinutes()).padStart(2, "0")}`);
  }

  // Already there, or already asked for and the cover is on it.
  if (observed !== null && Math.abs(observed - target) <= 2) {
    state.lastTarget = target;
    return result(null, rule, reason);
  }
  const ours = config.dryRun || state.cover === null || state.cover.source === config.source || state.cover.requestId === state.sentOver;
  if (state.lastTarget === target && ours) return result(null, rule, reason);

  // Comfort moves wait out the dwell and the day's cap; the window, a new
  // phase and being switched on don't.
  // A window opened with the cover below the safe position: up to it at once.
  const safety = windowOpened && observed !== null && observed < floor;
  const exempt = safety || rule === "window" || phaseChanged || enabledNow || state.lastMoveAt === null;
  const today = dayKey(now);
  if (state.moves.day !== today) state.moves = {day: today, count: 0};
  if (!exempt && state.lastMoveAt !== null && now - state.lastMoveAt < config.dwellMs) return result(null, rule, reason, "dwell");
  if (!exempt && rule !== "night" && state.moves.count >= config.dailyCap) {
    return result(null, rule, `${reason} (daily limit of ${config.dailyCap} moves reached)`, "daily-cap");
  }

  state.sequence += 1;
  state.lastTarget = target;
  state.sentOver = state.cover?.requestId ?? null;
  state.lastMoveAt = now;
  state.moves.count += 1;
  return result({position: target, requestId: `${config.source}-${state.sequence}`}, rule, reason);
}
