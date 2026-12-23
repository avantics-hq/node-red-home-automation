"use strict";

// The first heating policies: a weekly hygiene heat of the hot water cylinder
// in an overnight window (the hot water node), and a frost floor for the
// house (the heating node). Each asks for a boost through the heating request
// contract (lib/heating-requests.ts), on the node's request output, and
// nothing else: the device node sets the receiver and confirms it.
//
// What a receiver does with a boost constrains them:
// - it may cut a boost short at its own next schedule change, and a boost
//   ends by itself, so a policy renews one while it's still wanted;
// - it may not heat at all (a receiver whose thermostat link is down stays
//   idle whatever it's told), so a policy reports what it sees, and never
//   says it heated;
// - a policy is bounded: hygiene asks at most HYGIENE_MAX_BOOSTS times a
//   window, and after a request that failed, neither asks again for
//   RETRY_GAP_MS.
//
// Dry run (on for a new node) sends nothing and says what it would ask for.
// With its settings empty a policy is off: no assumed default.

import type {TraceEntry} from "./bounded-trace";
import type {CommandRecord} from "./heating-controls";
import type {HeatingAsk} from "./heating-requests";
import {clockMinutes, formatClock, localDate, localInstant} from "./wall-clock";

export const HYGIENE_BOOST_MINUTES = 60;
export const HYGIENE_MAX_BOOSTS = 4;
// Windows in a row ending without reaching Hygiene at before it stops asking.
export const HYGIENE_MISSED_MAX = 2;
export const FROST_BOOST_MINUTES = 60;
// Above the floor by this much, frost protection stops; its boost heats to it.
export const FROST_MARGIN_C = 1;
// A failed request isn't asked again sooner than this.
export const RETRY_GAP_MS = 10 * 60_000;
// Asks to restore the heating's off after a frost override, at most.
export const FROST_RESTORE_TRIES = 3;
// Boosted, and the receiver still idle this long: it isn't heating.
export const IDLE_GRACE_MS = 10 * 60_000;
// The oldest room sensor reading frost acts on, whatever Stale after says.
export const FROST_ROOM_MAX_AGE_MS = 2 * 3_600_000;
const DAY_MS = 86_400_000;

// ---- Settings: none has a default ----

export interface DailyWindow {
  startMin: number;
  endMin: number;
}

export interface HygieneSettings {
  hygieneAtC: number;
  everyDays: number;
  window: DailyWindow;
}

// Hygiene every (days) and the window (start and end, HH:MM): all empty for
// off; set, they need each other and Hygiene at.
export function hygienePolicySetting(raw: {everyDays?: unknown; start?: unknown; end?: unknown}, hygieneAtC: number | null): HygieneSettings | null {
  const empty = (value: unknown) => value === undefined || value === null || (typeof value === "string" && value.trim() === "");
  if (empty(raw.everyDays) && empty(raw.start) && empty(raw.end)) return null;
  const days = Number(raw.everyDays);
  if (empty(raw.everyDays) || !Number.isInteger(days) || days < 1 || days > 60) throw new Error("Hygiene every must be a whole number of days, 1 to 60, or empty with the window for off");
  const startMin = clockMinutes(raw.start);
  const endMin = clockMinutes(raw.end);
  if (startMin === null || endMin === null || startMin === endMin) throw new Error("the hygiene window needs a start and an end, HH:MM, that differ");
  if (hygieneAtC === null) throw new Error("the hygiene policy needs Hygiene at, the temperature that counts as a hygiene heat");
  return {hygieneAtC, everyDays: days, window: {startMin, endMin}};
}

// Frost below, °C: empty for off; 4 to 15, in half degrees (its boost heats
// to a degree above it).
export function frostBelowSetting(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return null;
  const celsius = Number(value);
  if (!Number.isFinite(celsius) || celsius < 4 || celsius > 15 || !Number.isInteger(celsius * 2)) {
    throw new Error("Frost below must be 4 to 15 °C in half degrees, or empty for off");
  }
  return celsius;
}

// compat: lasting-defaults
// Dry run: on unless set off (a node saved before it existed is in dry run), and stays so.
export function dryRunSetting(value: unknown): boolean {
  return value !== false && value !== "false";
}

// ---- A daily window in local time ----

// Whether the window is open at nowMs, when the open one opened, and when
// it next opens or closes. A start later than the end spans midnight.
export function windowAt(window: DailyWindow, nowMs: number): {open: boolean; openedAt: number | null; nextAt: number} {
  const today = localDate(nowMs);
  const at = (minutes: number, days = 0) => localInstant(today, minutes, days).getTime();
  const now = new Date(nowMs);
  const minute = now.getHours() * 60 + now.getMinutes();
  const {startMin, endMin} = window;
  if (startMin < endMin) {
    if (minute >= startMin && minute < endMin) return {open: true, openedAt: at(startMin), nextAt: at(endMin)};
    return {open: false, openedAt: null, nextAt: minute < startMin ? at(startMin) : at(startMin, 1)};
  }
  if (minute >= startMin) return {open: true, openedAt: at(startMin), nextAt: at(endMin, 1)};
  if (minute < endMin) return {open: true, openedAt: at(startMin, -1), nextAt: at(endMin)};
  return {open: false, openedAt: null, nextAt: at(startMin)};
}

// ---- What a policy keeps and says ----

export interface PolicyState {
  // Its own last request: the id, when, and (hygiene) the window it was in
  // and how many it asked for there.
  pendingId: string | null;
  lastAskAt: number | null;
  windowOpenedAt: number | null;
  boosts: number;
  // Frost: below the floor, until a degree above; and when the receiver was
  // first seen boosted but idle.
  active: boolean;
  idleSince: number | null;
  // Whether the receiver has been seen boosting since its last request: a
  // boost is renewed only once it has, so a result that comes before the
  // reading isn't taken for a boost already ended.
  seenBoost: boolean;
  // Hygiene: its own boost is the one running (seen boosting since its own
  // request, with no other request since, until seen not boosting), and the
  // request it sent to end it once hygiene was reached.
  ownBoostRunning: boolean;
  endId: string | null;
  // Frost: the heat request it made over the person's off, so it can
  // restore off once warm (unless a person changed the mode meanwhile).
  offOverrideId: string | null;
  // Its request to restore off, until confirmed: a failed one is asked again.
  restoreId: string | null;
  // How many times it has asked to restore off for this override.
  restoreTries: number;
  // Hygiene: windows in a row that it boosted in and ended without reaching
  // Hygiene at; at HYGIENE_MISSED_MAX it stops until reached or redeployed.
  missedWindows: number;
}

export function restorePolicy(saved: unknown): PolicyState {
  const value = saved && typeof saved === "object" ? saved as Partial<PolicyState> : {};
  const number = (field: unknown) => typeof field === "number" && Number.isFinite(field) ? field : null;
  return {
    pendingId: typeof value.pendingId === "string" ? value.pendingId : null,
    lastAskAt: number(value.lastAskAt),
    windowOpenedAt: number(value.windowOpenedAt),
    boosts: number(value.boosts) ?? 0,
    active: value.active === true,
    idleSince: number(value.idleSince),
    seenBoost: value.seenBoost === true,
    ownBoostRunning: value.ownBoostRunning === true,
    endId: typeof value.endId === "string" ? value.endId : null,
    offOverrideId: typeof value.offOverrideId === "string" ? value.offOverrideId : null,
    restoreId: typeof value.restoreId === "string" ? value.restoreId : null,
    restoreTries: number(value.restoreTries) ?? 0,
    missedWindows: number(value.missedWindows) ?? 0
  };
}

// "hot water off": the channel is off, which hygiene never overrides.
// "no reading": no current cylinder probe reading to judge by.
export type HygieneState = "off" | "idle" | "due" | "boosting" | "done" | "would boost" | "failed" | "hot water off" | "no reading";
// "waiting": below the floor, leaving a person's request alone for a while.
// Frost overrides the heating's off (the floor holds even then), by heat.
export type FrostState = "off" | "unknown" | "ok" | "boosting" | "would boost" | "not heating" | "waiting";

// What a policy says now: its state, why, and (hygiene) whether it's due.
export interface PolicyShown<State extends string> {
  state: State;
  reason: string;
  due?: boolean | null;
}

// The receiver's channel as last read: whether it boosts and heats.
export interface ChannelNow {
  boost: boolean | null;
  running: boolean | null;
  // As the receiver's app shows it: auto, heat or off; null while unknown.
  displayMode?: string | null;
  // Its current target as the neutral reading has it: a setpoint, or off.
  setpointC?: number | null;
  targetOff?: boolean | null;
}

export interface PolicyStep<State extends string> {
  state: PolicyState;
  shown: PolicyShown<State>;
  ask: HeatingAsk | null;
  // When it should be looked at again with no message.
  recheckAt: number | null;
}

const clock = (ms: number) => {
  const at = new Date(ms);
  return formatClock(at.getHours() * 60 + at.getMinutes());
};

// Its own request, as the node last heard of it: in hand, failed, or neither.
function ownRequest(state: PolicyState, command: CommandRecord | null, nowMs: number): "in-hand" | "failed" | null {
  if (!state.pendingId || command?.id !== state.pendingId) return null;
  if (command.outcome === "requested" || command.outcome === "sent" || command.outcome === "retry") {
    // No result long after the request loop would have ended: lost (a redeploy, a restart), so failed.
    const at = Date.parse(command.at);
    return Number.isFinite(at) && nowMs - at >= RETRY_GAP_MS ? "failed" : "in-hand";
  }
  // Confirmed, but the receiver not yet seen boosting: its reading is still to come (for a while).
  if (command.outcome === "confirmed" && !state.seenBoost && state.lastAskAt !== null && nowMs - state.lastAskAt < RETRY_GAP_MS) return "in-hand";
  if (command.outcome === "failed" || command.outcome === "refused" || command.outcome === "superseded") return "failed";
  return null;
}

// A request asked: remembered as its own (the node fills in the id). Ending
// its boost is remembered apart: it's no boost, and isn't counted.
export function asked(state: PolicyState, id: string, nowMs: number, ask: HeatingAsk | null = null): PolicyState {
  if (ask && "endBoost" in ask) return {...state, endId: id, ownBoostRunning: false};
  // Frost over the person's off: heat, remembered to restore; off again, the override done.
  // Off asked to restore: the override kept until that's confirmed.
  if (ask && "mode" in ask) return ask.mode === "heat" ? {...state, pendingId: id, lastAskAt: nowMs, offOverrideId: id, restoreId: null, restoreTries: 0}
    : {...state, pendingId: id, lastAskAt: nowMs, restoreId: id, restoreTries: state.restoreTries + 1};
  return {...state, pendingId: id, lastAskAt: nowMs, boosts: state.boosts + 1, seenBoost: false};
}

// ---- Hygiene (the hot water node) ----

// Due when the last hygiene heat is older than Hygiene every, or unknown. In
// the window, it asks for a boost; renews it when the receiver ends it while
// still due; stops when the probe has read Hygiene at (not due) or the
// window ends; and asks at most HYGIENE_MAX_BOOSTS times a window.
// cylinder: the probe's reading, which hygiene needs current to judge it
// (staleMs: the node's Stale after; 0, never stale).
export function hygieneStep(input: {settings: HygieneSettings | null; dryRun: boolean; state: PolicyState; lastHygieneAt: string | null;
  channel: ChannelNow; command: CommandRecord | null; nowMs: number;
  cylinder?: {available: boolean; observedAt: string; temperatureC: number | null} | null; staleMs?: number}): PolicyStep<HygieneState> {
  const {settings, dryRun, nowMs, channel, command} = input;
  let state = input.state;
  if (!settings) return {state, shown: {state: "off", reason: "Hygiene every and its window are empty", due: null}, ask: null, recheckAt: null};
  const lastMs = input.lastHygieneAt === null ? NaN : Date.parse(input.lastHygieneAt);
  const dueAt = Number.isFinite(lastMs) ? lastMs + settings.everyDays * DAY_MS : null;
  const due = dueAt === null || nowMs >= dueAt;
  const window = windowAt(settings.window, nowMs);
  // A new window: its boosts counted afresh; the last one missed if it
  // boosted and ended without reaching Hygiene at.
  if (window.open && state.windowOpenedAt !== window.openedAt) {
    const before = state.windowOpenedAt;
    const reachedThen = before !== null && lastMs >= before;
    const missed = reachedThen ? 0 : before !== null && state.boosts > 0 ? state.missedWindows + 1 : state.missedWindows;
    state = {...state, windowOpenedAt: window.openedAt, boosts: 0, missedWindows: missed};
  }
  // Reached: the count of missed windows starts again.
  if (!due && state.missedWindows !== 0) state = {...state, missedWindows: 0};
  const since = input.lastHygieneAt === null ? "no hygiene heat seen yet" : `last hygiene heat ${new Date(lastMs).toISOString().slice(0, 10)}`;
  const recheck = (...times: Array<number | null>) => {
    const later = times.filter((time): time is number => time !== null && time > nowMs);
    return later.length ? Math.min(...later) : null;
  };
  // Whether the boost running is its own: seen boosting while its own
  // request is the last the node knows of, until seen not boosting. Anyone
  // else's boost (a control's, the receiver's app's) never is.
  const ownLatest = state.pendingId !== null && command?.id === state.pendingId;
  if (channel.boost === false && state.ownBoostRunning) state = {...state, ownBoostRunning: false};
  else if (channel.boost === true && ownLatest && command!.outcome !== "failed" && command!.outcome !== "refused" && command!.outcome !== "superseded") {
    state = {...state, ownBoostRunning: true};
  }
  if (!due) {
    const done = state.windowOpenedAt !== null && lastMs >= state.windowOpenedAt;
    const reached = `reached ${settings.hygieneAtC}°C at ${clock(lastMs)}`;
    // Reached during its own boost: ended, once (never in dry run, which asks for none).
    if (done && !dryRun && state.ownBoostRunning && channel.boost === true && ownLatest) {
      return {state, shown: {state: "done", reason: `${reached}; ending its boost`, due: false}, ask: {endBoost: true}, recheckAt: recheck(dueAt, window.nextAt)};
    }
    // Its end request failed: said, and not asked again (the request loop has retried it).
    const ending = state.endId !== null && command?.id === state.endId ? command : null;
    const endFailed = ending && (ending.outcome === "failed" || ending.outcome === "refused")
      ? `; ending its boost ${ending.outcome}${ending.reason ? ` (${ending.reason})` : ""}` : "";
    return {state, shown: {state: done ? "done" : "idle", reason: done ? reached + endFailed : `${since}; next due ${new Date(dueAt!).toISOString().slice(0, 10)}`, due: false},
      ask: null, recheckAt: recheck(dueAt, window.nextAt)};
  }
  if (!window.open) {
    return {state, shown: {state: "due", reason: `${since}; window opens ${clock(window.nextAt)}`, due: true}, ask: null, recheckAt: recheck(window.nextAt)};
  }
  if (channel.boost === true && !state.seenBoost) state = {...state, seenBoost: true};
  const own = ownRequest(state, command, nowMs);
  if (own === "in-hand") return {state, shown: {state: "boosting", reason: `boost requested (${since})`, due: true}, ask: null, recheckAt: recheck(window.nextAt)};
  if (channel.boost === true) {
    // Never that it heated: what the receiver says.
    const heating = channel.running === true ? "receiver heating" : channel.running === false ? "receiver not heating" : "receiver's heating unknown";
    return {state, shown: {state: "boosting", reason: `boosting, ${heating}; until ${settings.hygieneAtC}°C`, due: true}, ask: null, recheckAt: recheck(window.nextAt)};
  }
  // Its mode not known yet: nothing asked until it is.
  if (channel.displayMode === null || channel.displayMode === undefined) {
    return {state, shown: {state: "due", reason: `waiting for the receiver's reading (${since})`, due: true}, ask: null, recheckAt: recheck(window.nextAt)};
  }
  // The person's off: never overridden, and a boost into it wouldn't end.
  if (channel.displayMode === "off") {
    return {state, shown: {state: "hot water off", reason: `hot water is off: hygiene needs it on auto or heat (${since})`, due: true}, ask: null, recheckAt: recheck(window.nextAt)};
  }
  // Without a current probe reading it can't tell when it's done: nothing asked.
  const cylinder = input.cylinder ?? null;
  const staleMs = input.staleMs ?? 0;
  const probeAge = cylinder ? nowMs - Date.parse(cylinder.observedAt) : Infinity;
  if (!cylinder || !cylinder.available || cylinder.temperatureC === null || (staleMs > 0 && probeAge > staleMs)) {
    return {state, shown: {state: "no reading", reason: `no cylinder reading: hygiene needs a current probe reading to boost (${since})`, due: true},
      ask: null, recheckAt: recheck(window.nextAt)};
  }
  if (state.missedWindows >= HYGIENE_MISSED_MAX) {
    return {state, shown: {state: "failed", reason: `hygiene not reached in ${state.missedWindows} nights: check the probe and the cylinder thermostat`, due: true},
      ask: null, recheckAt: recheck(window.nextAt)};
  }
  if (state.boosts >= HYGIENE_MAX_BOOSTS) {
    return {state, shown: {state: "failed", reason: `${state.boosts} boosts this window without reaching ${settings.hygieneAtC}°C; trying again next window`, due: true},
      ask: null, recheckAt: recheck(window.nextAt)};
  }
  if (dryRun) {
    return {state, shown: {state: "would boost", reason: `dry run: would boost hot water ${HYGIENE_BOOST_MINUTES} min for hygiene (${since})`, due: true},
      ask: null, recheckAt: recheck(window.nextAt)};
  }
  if (own === "failed" && state.lastAskAt !== null && nowMs - state.lastAskAt < RETRY_GAP_MS) {
    const again = state.lastAskAt + RETRY_GAP_MS;
    return {state, shown: {state: "due", reason: `boost request ${command!.outcome}; asking again at ${clock(again)}`, due: true}, ask: null, recheckAt: recheck(again, window.nextAt)};
  }
  return {state, shown: {state: "boosting", reason: `boost ${state.boosts + 1} of at most ${HYGIENE_MAX_BOOSTS} this window (${since})`, due: true},
    ask: {boost: {minutes: HYGIENE_BOOST_MINUTES}}, recheckAt: recheck(window.nextAt)};
}

// ---- Frost (the heating node) ----

// The room temperature it judges: the independent sensor's while current,
// else the receiver's while it reports and isn't frozen, else unknown.
export function frostTemperature(input: {roomC: number | null; receiverC: number | null; receiverFrozen: boolean | null; receiverProblem: boolean | null}):
  {temperatureC: number; source: "room sensor" | "receiver"} | {temperatureC: null; why: string} {
  if (input.roomC !== null) return {temperatureC: input.roomC, source: "room sensor"};
  if (input.receiverC === null) return {temperatureC: null, why: "no room temperature"};
  if (input.receiverProblem !== false) return {temperatureC: null, why: "the receiver isn't reporting"};
  if (input.receiverFrozen === true) return {temperatureC: null, why: "the receiver's room temperature is frozen"};
  return {temperatureC: input.receiverC, source: "receiver"};
}

// Below Frost below: a boost to a degree above it, renewed while still below
// and the receiver has ended it, until the room is a degree above it. A
// receiver boosted but idle is said to be not heating.
export function frostStep(input: {floorC: number | null; dryRun: boolean; state: PolicyState; temperature: ReturnType<typeof frostTemperature>;
  channel: ChannelNow; command: CommandRecord | null; nowMs: number}): PolicyStep<FrostState> {
  const {floorC, dryRun, nowMs, channel, command, temperature} = input;
  let state = input.state;
  if (floorC === null) return {state, shown: {state: "off", reason: "Frost below is empty"}, ask: null, recheckAt: null};
  if (temperature.temperatureC === null) {
    return {state, shown: {state: "unknown", reason: `${temperature.why}: frost protection can't judge, and does nothing`}, ask: null, recheckAt: null};
  }
  const t = temperature.temperatureC;
  const target = floorC + FROST_MARGIN_C;
  const reading = `${t}°C from the ${temperature.source}`;
  if (t < floorC) state = {...state, active: true};
  else if (t >= target) state = {...state, active: false, idleSince: null};
  // Its heat over the person's off: given back once warm, unless a person
  // changed the mode meanwhile (a request not its own, or the receiver no
  // longer in the heat it asked for), when it's theirs and left alone.
  if (state.offOverrideId !== null) {
    const outcome = (id: string | null) => {
      if (!id || command?.id !== id) return null;
      if (command.outcome === "confirmed") return "confirmed";
      if (command.outcome === "requested" || command.outcome === "sent" || command.outcome === "retry") {
        const at = Date.parse(command.at);
        return Number.isFinite(at) && nowMs - at >= RETRY_GAP_MS ? "failed" : "in-hand";
      }
      return "failed";
    };
    // The receiver still showing the heat it asked for: heat at the floor + 1, no boost.
    const showsOwnHeat = channel.displayMode === "heat" && channel.boost !== true && channel.setpointC === target;
    const restoring = outcome(state.restoreId);
    const heating = outcome(state.offOverrideId);
    const ourLatest = heating !== null || restoring !== null;
    const done = {...state, offOverrideId: null, restoreId: null, restoreTries: 0};
    if (restoring === "confirmed" || (state.restoreId !== null && channel.displayMode === "off")) {
      // Off again, as it was: the override done.
      state = done;
    } else if (state.restoreId !== null && ourLatest && restoring === "in-hand") {
      return {state, shown: {state: "ok", reason: `${reading}, back at ${target}°C: restoring off`}, ask: null, recheckAt: null};
    } else if (state.restoreId !== null && ourLatest && showsOwnHeat) {
      // Restoring off failed, its heat still in place: asked again after the gap, a few times, then said and left.
      if (state.restoreTries >= FROST_RESTORE_TRIES) {
        return {state, shown: {state: "not heating", reason: `heating left on at ${target}°C: restore to off failed ${state.restoreTries} times; set the Mode`},
          ask: null, recheckAt: null};
      }
      const again = (state.lastAskAt ?? nowMs) + RETRY_GAP_MS;
      if (nowMs < again) {
        return {state, shown: {state: "not heating", reason: `heating left on at ${target}°C: restore to off failed; trying again at ${clock(again)}`},
          ask: null, recheckAt: again};
      }
      return {state, shown: {state: "ok", reason: `${reading}, back at ${target}°C: heating off again, as it was`}, ask: {mode: "off"}, recheckAt: null};
    } else if (state.restoreId !== null) {
      // Its restore failed and the heating changed since: a person's, left alone.
      state = done;
    } else if (!ourLatest || (heating === "failed" && !showsOwnHeat) || (heating === "confirmed" && !showsOwnHeat && channel.displayMode != null)) {
      // A person's choice since (another request, a boost, another setpoint, another mode), or its heat never took: theirs, left alone.
      state = done;
    } else if (!state.active) {
      return {state, shown: {state: "ok", reason: `${reading}, back at ${target}°C: heating off again, as it was`}, ask: {mode: "off"}, recheckAt: null};
    } else {
      // Honest about a receiver that doesn't heat.
      if (channel.running === false) {
        const idleSince = state.idleSince ?? nowMs;
        state = {...state, idleSince};
        if (nowMs - idleSince >= IDLE_GRACE_MS) {
          return {state, shown: {state: "not heating", reason: `heat to ${target}°C asked over the heating's off, but the receiver is not heating (${reading})`}, ask: null, recheckAt: null};
        }
        return {state, shown: {state: "boosting", reason: `${reading}, below ${floorC}°C: heating to ${target}°C over the heating's off, back to off at ${target}°C`},
          ask: null, recheckAt: idleSince + IDLE_GRACE_MS};
      }
      state = {...state, idleSince: null};
      return {state, shown: {state: "boosting", reason: `${reading}, below ${floorC}°C: heating to ${target}°C over the heating's off, back to off at ${target}°C`}, ask: null, recheckAt: null};
    }
  }
  if (!state.active) return {state, shown: {state: "ok", reason: `${reading}, floor ${floorC}°C`}, ask: null, recheckAt: null};
  // Its mode not known yet (no reading since a restart): nothing asked until it is.
  if (channel.displayMode === null || channel.displayMode === undefined) {
    return {state, shown: {state: "unknown", reason: `${reading}, below ${floorC}°C: waiting for the receiver's reading`}, ask: null, recheckAt: null};
  }
  // Manual heat at exactly its target with no record of asking: perhaps its own, from before a redeploy. Said, not undone.
  const mayBeOwn = channel.displayMode === "heat" && channel.boost !== true && channel.setpointC === target && state.offOverrideId === null;
  if (channel.boost === true && !state.seenBoost) state = {...state, seenBoost: true};
  const own = ownRequest(state, command, nowMs);
  // Someone else's request (a person's control) in the last while: not fought.
  const otherAt = command && command.id !== state.pendingId && command.id !== state.endId ? Date.parse(command.at) : NaN;
  const waitFor = Number.isFinite(otherAt) && nowMs - otherAt < RETRY_GAP_MS ? otherAt + RETRY_GAP_MS : null;
  // Heating off and below the floor: the floor holds even then. Never a
  // boost into off (it wouldn't end): heat at the floor + 1, and off again
  // once there.
  if (channel.displayMode === "off") {
    if (own === "in-hand") return {state, shown: {state: "boosting", reason: `${reading}, below ${floorC}°C: heat to ${target}°C requested over the heating's off`}, ask: null, recheckAt: null};
    if (waitFor !== null) {
      return {state, shown: {state: "waiting", reason: `${reading}: another request at ${clock(otherAt)}; frost protection waits until ${clock(waitFor)}`}, ask: null, recheckAt: waitFor};
    }
    if (dryRun) return {state, shown: {state: "would boost", reason: `dry run: would heat to ${target}°C (heating off, below frost floor; ${reading})`}, ask: null, recheckAt: null};
    if (own === "failed" && state.lastAskAt !== null && nowMs - state.lastAskAt < RETRY_GAP_MS) {
      const again = state.lastAskAt + RETRY_GAP_MS;
      return {state, shown: {state: "boosting", reason: `heat request ${command!.outcome}; asking again at ${clock(again)} (${reading})`}, ask: null, recheckAt: again};
    }
    return {state, shown: {state: "boosting", reason: `${reading}, below ${floorC}°C with heating off: heat to ${target}°C, then off again`},
      ask: {mode: "heat", setpointC: target}, recheckAt: null};
  }
  if (own === "in-hand") return {state, shown: {state: "boosting", reason: `${reading}, below ${floorC}°C: boost to ${target}°C requested`}, ask: null, recheckAt: null};
  if (channel.boost === true) {
    if (channel.running === false) {
      const idleSince = state.idleSince ?? nowMs;
      state = {...state, idleSince};
      if (nowMs - idleSince >= IDLE_GRACE_MS) {
        return {state, shown: {state: "not heating", reason: `frost boost requested but receiver not heating (${reading})`}, ask: null, recheckAt: null};
      }
      return {state, shown: {state: "boosting", reason: `${reading}: boosting to ${target}°C`}, ask: null, recheckAt: idleSince + IDLE_GRACE_MS};
    }
    state = {...state, idleSince: null};
    return {state, shown: {state: "boosting", reason: `${reading}: boosting to ${target}°C`}, ask: null, recheckAt: null};
  }
  state = {...state, idleSince: null};
  // The receiver already heating, or aiming at least as high: nothing to ask,
  // and never a boost that would lower its target.
  if (mayBeOwn) {
    return {state, shown: {state: "ok", reason: `${reading}: the heating is in manual heat at the frost floor's ${target}°C; if frost protection set it, set the Mode`},
      ask: null, recheckAt: null};
  }
  if (channel.running === true) {
    return {state, shown: {state: "ok", reason: `${reading}, below ${floorC}°C, but the receiver is already heating${channel.setpointC != null ? ` to ${channel.setpointC}°C` : ""}`},
      ask: null, recheckAt: null};
  }
  if (channel.targetOff !== true && typeof channel.setpointC === "number" && channel.setpointC >= target) {
    return {state, shown: {state: "ok", reason: `${reading}, below ${floorC}°C, but the receiver already aims for ${channel.setpointC}°C`}, ask: null, recheckAt: null};
  }
  // Someone else's request (a person's control) in the last while: not fought.
  if (waitFor !== null) {
    return {state, shown: {state: "waiting", reason: `${reading}: another request at ${clock(otherAt)}; frost protection waits until ${clock(waitFor)}`}, ask: null, recheckAt: waitFor};
  }
  if (dryRun) {
    return {state, shown: {state: "would boost", reason: `dry run: would boost heating to ${target}°C for ${FROST_BOOST_MINUTES} min (${reading}, below ${floorC}°C)`}, ask: null, recheckAt: null};
  }
  if (own === "failed" && state.lastAskAt !== null && nowMs - state.lastAskAt < RETRY_GAP_MS) {
    const again = state.lastAskAt + RETRY_GAP_MS;
    return {state, shown: {state: "boosting", reason: `boost request ${command!.outcome}; asking again at ${clock(again)} (${reading})`}, ask: null, recheckAt: again};
  }
  return {state, shown: {state: "boosting", reason: `${reading}, below ${floorC}°C: boost to ${target}°C for ${FROST_BOOST_MINUTES} min`},
    ask: {boost: {minutes: FROST_BOOST_MINUTES, setpointC: target}}, recheckAt: null};
}

// A trace when what a policy says changes, or it asks.
export function policyTraces(name: "hygiene" | "frost", before: PolicyShown<string> | null, step: PolicyStep<string>): TraceEntry[] {
  if (!step.ask && before && before.state === step.shown.state && before.reason === step.shown.reason) return [];
  return [{event: `${name}-policy`, outcome: step.ask ? "asked" : step.shown.state, reason: step.shown.reason, details: step.ask ? {ask: step.ask} : {}}];
}
