"use strict";

import {refusal, type TraceEntry} from "./bounded-trace";
import type {LightStyle} from "./light-styling";
import {backlightIdGeneration} from "./backlight-light";
import {describeValue} from "./enable-input";
import {isLightReading, type LightCommandMessage, type LightField, type LightRoomMessage} from "./light-contract";
import {joinRequest, requestAnswer, savedJoined, settleRequest, type AnsweredRequest, type AnswerOutcome, type RequestAnswer} from "./request-core";
import {REQUEST_ID, areaId} from "./topic-names";
import {addOwner, heldOff as holdHeldOff, ownerOnlyHold, newHold, releaseOwner, savedHolds, setOwnerSent, setOwnerSpec, type LightHold} from "./room-holds";
import {ECHO_WINDOW_MS, checkStateReport, commandSent, commandSkipped, fingerprint, rememberCommand, type ExpectedCommand} from "./command-echo";

export {fingerprint, parsePayload, type ExpectedCommand} from "./command-echo";

// A light, by the room's id for it. Its device is reached through its
// adapter (such as the Zigbee2MQTT light), which the id also names.
export interface RoomTarget {
  id: string;
  // A light that only switches on and off: it is never sent brightness,
  // colour or a transition.
  onOffOnly?: boolean;
}

export interface RoomConfig {
  area: string;
  displayName: string;
  targets: RoomTarget[];
  // The transition for a light switched on, styled or with an intent's
  // values. A restyle of a light already on uses the style's own.
  initialTransitionSeconds: number;
}

// How lights should look, as a style source (such as the circadian lighting
// policy) last said: values null means style nothing. It stands until
// `until`, so a source that stopped stops affecting lights.
export interface RoomStyle {
  values: LightStyle | null;
  transitionSeconds: number;
  until: string;
  source: string;
}


// A light's last reading, as its adapter gave it.
export interface RoomObservation {
  on: boolean;
  brightnessPct?: number;
  colorTempKelvin?: number;
  fields?: LightField[];
  observedAt: string;
  // The room's command it shows, when its adapter says it shows the last one
  // sent to it (showsLast, with that command's id).
  shows?: string;
}

// An intent or release with a requestId, answered once every command it sent
// is confirmed by the light's report of its power (or failed at its
// deadline). waiting: each light it waits on, the command and the power it
// asked; reason: its done's reason (partial, held) or null. A room has no
// generations: its answers' generation is null.
export interface RoomRequest extends AnsweredRequest<null> {
  waiting: Array<{target: string; id: string; on: boolean}>;
  deadlineAt: number;
  reason: string | null;
}

// How long a request waits for its lights to confirm: the echo window, as
// after it the room can no longer tell its own command's report from
// someone else's change.
export const ROOM_CONFIRM_MS = ECHO_WINDOW_MS;
// The most requests a room waits on at once; another is rejected
// (too-many-requests), not acted on.
export const ROOM_OPEN_REQUESTS = 32;


// Who controls a light. A target with no entry is "in-control": a style may
// restyle it. "overridden": another owner (an activity, a scene)
// holds it until released. "manual": a person changed it.
export type TargetControlState = "in-control" | "overridden" | "manual";
export type TargetControl = {state: "manual"} | {state: "overridden"; owner: string};

export type {HeldSpec, LightHold} from "./room-holds";

// Traced when an intent's brightnessPct or colorTempKelvin is unusable (not
// a number, or a kelvin of 0 or less): it is left out of the command, and
// the node warns.
export const INVALID_LIGHT_VALUES = "invalid-light-values";
// Intent values the light contract doesn't name (a device's own vocabulary,
// an effect): left out, and the node says so.
export const UNKNOWN_LIGHT_FIELDS = "unknown-light-fields";
// An intent with both the contract's colour and a colour temperature: a
// light can't show both, and devices don't say which wins, so both are
// left out (brightness and the switch still apply), and the node says so.
export const COLOUR_AND_TEMPERATURE = "colour-and-temperature";

// Traced when an intent gives values for a light that only switches on and
// off: they are left out, and the node warns.
export const ON_OFF_ONLY = "on-off-only";

// Targets that name a light's topics (stateTopic, commandTopic) rather
// than reaching it through its light adapter: their ids. A room with any
// is an invalid configuration, so a light is never left out unsaid.
export function targetsWithTopics(targets: unknown): string[] {
  let parsed: unknown = targets;
  if (typeof targets === "string") {
    try { parsed = JSON.parse(targets); } catch { return []; }
  }
  return Array.isArray(parsed)
    ? parsed.filter((target) => target && typeof target === "object" && ("stateTopic" in target || "commandTopic" in target))
      .map((target) => String((target as {id?: unknown}).id))
    : [];
}

// Traced when the room is sent circadian, sleep or schedule messages, which
// the circadian lighting policy takes: ignored, and the node warns.
export const MOVED_TO_CIRCADIAN = "moved-to-circadian";
// An observe for a light this room doesn't have.
export const UNKNOWN_OBSERVE_TARGET = "unknown-observe-target";
// A reading answering a backlighting controller's command: a backlight isn't
// a room light, and the two would fight over it.
export const BACKLIGHT_IN_ROOM = "backlight-in-room";

export interface RoomState {
  observed: Record<string, RoomObservation>;
  desired: Record<string, boolean>;
  control: Record<string, TargetControl>;
  // The owners of each overridden light, and what it was before them
  // (room-holds.ts).
  holds: Record<string, LightHold>;
  expected: Record<string, ExpectedCommand[]>;
  // The style last received, or none yet.
  style: RoomStyle | null;
  // When a person last set each light: a person or manual intent, or someone
  // else's command seen on the light's command topic (epoch ms).
  personAt: Record<string, number>;
  // Lights the room hasn't been told about since it started with nothing
  // saved (a first deploy, or a redeploy or restart without a context
  // store), when it can't know which were held or set by a person. It leaves
  // them as they are, with no restyle, until an intent or release names them
  // or a style takes lights back (circadian lighting switched on).
  untold: string[];
  // When the room last restyled each light after someone else's bare ON
  // (epoch ms): at most one such restyle per light per echo window.
  restyledAt: Record<string, number>;
  // Each light's availability, as its adapter last reported it: shown on its
  // control state and the node's status, never acted on.
  available: Record<string, boolean>;
  // Numbers the room's commands, for the ids its adapters answer with.
  commandSeq: number;
  // The id of the last command sent to each light.
  lastCommand: Record<string, string>;
  // The requests it is still answering.
  requests: RoomRequest[];
}

export interface LightingEvent {
  kind?: string;
  // On an intent or release: the room it is for, by its Area, so a scene
  // wired to several rooms reaches only its own lights. Absent: any room it
  // reaches.
  area?: string;
  targets?: string[];
  target?: string;
  state?: string;
  values?: Record<string, unknown>;
  updateOnOnly?: boolean;
  updateOffOnly?: boolean;
  preserveManual?: boolean;
  manual?: boolean;
  // A person asked for this (a wall-switch press); it reaches held lights.
  person?: boolean;
  owner?: string;
  source?: string;
  retained?: boolean;
  // On a motion OFF: when the room went vacant (ISO time).
  vacantSince?: string;
  // On a "style": how lights should look (values null: style nothing),
  // the transition for lights already on, when it goes stale, and whether to
  // take back the lights a person set.
  transitionSeconds?: number;
  until?: string;
  takeBack?: boolean;
  // Optional, on an intent or a release: the request is answered on the
  // room's Answers output. Without one it isn't.
  requestId?: unknown;
}

export interface RoomMessage {
  lighting?: LightingEvent;
  // A light adapter's reading (light-contract.ts).
  light?: unknown;
  topic?: string;
  payload?: unknown;
  retain?: boolean;
}

// A retained MQTT publication: a light's control state, the room's
// availability, its discovery.
export interface RoomOutput {
  topic: string;
  payload: unknown;
  retain: boolean;
}

function savedControl(saved: Partial<RoomState>): Record<string, TargetControl> {
  if (saved.control) {
    return Object.fromEntries(Object.entries(saved.control).map(([target, entry]) => [target, {...entry}]));
  }
  return {};
}

export function createRoomState(
  config: RoomConfig,
  saved: Partial<RoomState> = {}
): RoomState {
  const control = savedControl(saved);
  return {
    observed: {...(saved.observed || {})},
    desired: {...(saved.desired || {})},
    control,
    holds: savedHolds(saved.holds, (target) => control[target]?.state === "overridden"),
    expected: Object.fromEntries(
      Object.entries(saved.expected || {}).map(([target, entries]) => [target, entries.map((entry) => ({...entry}))])
    ),
    style: savedStyle(saved.style),
    personAt: Object.fromEntries(Object.entries(saved.personAt || {})
      .filter(([, at]) => Number.isFinite(at))),
    untold: Array.isArray(saved.untold)
      ? saved.untold.filter((id) => config.targets.some((target) => target.id === id))
      : [],
    restyledAt: Object.fromEntries(Object.entries(saved.restyledAt || {})
      .filter(([target, at]) => Number.isFinite(at) && config.targets.some((entry) => entry.id === target))),
    available: Object.fromEntries(Object.entries(saved.available || {}).filter(([, online]) => typeof online === "boolean")),
    commandSeq: Number.isInteger(saved.commandSeq) ? saved.commandSeq! : 0,
    lastCommand: Object.fromEntries(Object.entries(saved.lastCommand || {}).filter(([, id]) => typeof id === "string")),
    requests: savedRequests(saved.requests)
  };
}

function savedRequests(saved: unknown): RoomRequest[] {
  if (!Array.isArray(saved)) return [];
  return saved.filter((entry): entry is RoomRequest => !!entry && typeof entry === "object" && typeof entry.requestId === "string" &&
    Number.isFinite(entry.deadlineAt) && Array.isArray(entry.waiting))
    .slice(0, ROOM_OPEN_REQUESTS)
    .map((entry) => ({
      requestId: entry.requestId,
      generation: null,
      answer: null,
      joined: savedJoined(entry.joined) ?? [],
      waiting: entry.waiting.filter((wait) => typeof wait?.target === "string" && typeof wait.id === "string" && typeof wait.on === "boolean")
        .map(({target, id, on}) => ({target, id, on})),
      deadlineAt: entry.deadlineAt,
      reason: typeof entry.reason === "string" ? entry.reason : null
    }));
}

// When a room next needs a tick: its first request's deadline, or null.
export function roomRequestWakeAt(state: Pick<RoomState, "requests">): number | null {
  return state.requests.length ? Math.min(...state.requests.map((request) => request.deadlineAt)) : null;
}

// An owner's spec as a light shows it: power and values, not the transition.
function specPrint(spec: {state: string; brightnessPct?: number; colorTempKelvin?: number; colour?: unknown} | null | undefined): string {
  return spec ? fingerprint({state: spec.state, brightnessPct: spec.brightnessPct, colorTempKelvin: spec.colorTempKelvin, colour: spec.colour}) : "";
}

// A brightness percent or kelvin as a number: a number, or a finite numeric
// string; null otherwise.
function numberValue(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

// An intent's values for a light: brightnessPct and colorTempKelvin as
// numbers, colour as {hue, saturation} and transitionSeconds. An unusable
// brightnessPct or colorTempKelvin is `invalid`; anything else the contract
// doesn't name (an effect, or Zigbee2MQTT's own brightness, say) is
// `unknown`. Neither reaches the light.
export function intentValues(values: Record<string, unknown>) {
  const unknown: string[] = [];
  const invalid: string[] = [];
  let brightnessPct: number | undefined;
  let colorTempKelvin: number | undefined;
  let colour: {hue: number; saturation: number} | undefined;
  let transitionSeconds: number | undefined;
  for (const [key, value] of Object.entries(values)) {
    if (key === "colour") {
      const given = value && typeof value === "object" ? value as {hue?: unknown; saturation?: unknown} : {};
      const hue = numberValue(given.hue);
      const saturation = numberValue(given.saturation);
      if (hue === null || saturation === null || hue < 0 || hue > 360 || saturation < 0 || saturation > 100) invalid.push(key);
      else colour = {hue, saturation};
    } else if (key === "transitionSeconds") {
      const seconds = numberValue(value);
      if (seconds === null || seconds < 0) invalid.push(key);
      else transitionSeconds = seconds;
    } else if (key === "brightnessPct" || key === "colorTempKelvin") {
      const number = numberValue(value);
      if (number === null || (key === "colorTempKelvin" && number <= 0)) invalid.push(key);
      else if (key === "brightnessPct") brightnessPct = number;
      else colorTempKelvin = number;
    } else {
      unknown.push(key);
    }
  }
  const conflict = colour !== undefined && colorTempKelvin !== undefined;
  if (conflict) {
    colour = undefined;
    colorTempKelvin = undefined;
  }
  return {brightnessPct, colorTempKelvin, colour, transitionSeconds, unknown, invalid, conflict};
}

// A style as received or saved, or null if it isn't one.
function savedStyle(style: unknown): RoomStyle | null {
  if (!style || typeof style !== "object") return null;
  const entry = style as Partial<RoomStyle>;
  const values = entry.values && typeof entry.values === "object" &&
    Number.isFinite(entry.values.brightnessPct) && Number.isFinite(entry.values.colorTempKelvin) && entry.values.colorTempKelvin > 0
    ? {brightnessPct: entry.values.brightnessPct, colorTempKelvin: entry.values.colorTempKelvin}
    : null;
  if (typeof entry.until !== "string" || !Number.isFinite(Date.parse(entry.until))) return null;
  return {
    values,
    transitionSeconds: Number.isFinite(entry.transitionSeconds) ? Number(entry.transitionSeconds) : 0,
    until: entry.until,
    source: typeof entry.source === "string" && entry.source ? entry.source : "style"
  };
}

export function transitionRoom(
  saved: Partial<RoomState> | undefined,
  msg: RoomMessage,
  config: RoomConfig,
  nowValue: Date | string | number = new Date()
) {
  const now = nowValue instanceof Date ? nowValue : new Date(nowValue);
  const nowMs = now.getTime();
  const state = createRoomState(config, saved);
  if (saved === undefined) state.untold = config.targets.map((target) => target.id);
  const targetById = Object.fromEntries(config.targets.map((target) => [target.id, target]));
  const traces: TraceEntry[] = [];
  const outputs: RoomOutput[] = [];
  // Light commands (and requests for readings), for the lights' adapters.
  const commands: LightRoomMessage[] = [];

  function trace(event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) {
    traces.push({event, outcome, reason, details});
  }

  // Answers to requests, for its Answers output.
  const answers: RequestAnswer[] = [];
  const at = now.toISOString();
  function answer(requestId: string, outcome: AnswerOutcome, reason: string | null, details: Record<string, unknown> = {}) {
    answers.push(requestAnswer(requestId, outcome, reason, null, at));
    trace("request", outcome, reason, {requestId, ...details});
  }
  // A request settled: its final answer, and its repeats'.
  function settle(request: RoomRequest, outcome: AnswerOutcome, reason: string | null) {
    state.requests = state.requests.filter((entry) => entry !== request);
    for (const settled of settleRequest(request, outcome, reason, at)) {
      answers.push(settled);
      trace("request", outcome, reason, {requestId: settled.requestId});
    }
  }
  // Requests waiting on a light that went another way: each settled.
  function endWaiting(targetId: string, matches: (wait: RoomRequest["waiting"][number]) => boolean, outcome: AnswerOutcome, reason: string | null) {
    for (const request of [...state.requests]) {
      if (request.waiting.some((wait) => wait.target === targetId && matches(wait))) settle(request, outcome, reason);
    }
  }
  // A light confirmed: requests no longer wait on it, and those that wait on
  // nothing more are done.
  function confirmWaiting(targetId: string, matches: (wait: RoomRequest["waiting"][number]) => boolean) {
    for (const request of [...state.requests]) {
      const before = request.waiting.length;
      request.waiting = request.waiting.filter((wait) => !(wait.target === targetId && matches(wait)));
      if (before !== request.waiting.length && !request.waiting.length) settle(request, "done", request.reason);
    }
  }
  // Past its deadline, unconfirmed: failed, unavailable if a light it waits
  // on is offline.
  for (const request of [...state.requests]) {
    if (request.deadlineAt > nowMs) continue;
    settle(request, "failed", request.waiting.some(({target}) => state.available[target] === false) ? "unavailable" : "not-confirmed");
  }
  // While an intent is a person's, a light it changes ends the requests
  // waiting on it as a person's change.
  let personIntent = false;

  const controlChanged = new Set<string>();
  // Lights whose availability changed, for their control state publications.
  const availabilityChanged = new Set<string>();

  function controlOf(targetId: string): TargetControlState {
    return state.control[targetId]?.state ?? "in-control";
  }

  function setControl(targetId: string, next: TargetControl | null, reason: string) {
    // A light no owner holds has no owners to remember.
    if (next?.state !== "overridden") delete state.holds[targetId];
    const previous = state.control[targetId] ?? null;
    if (JSON.stringify(previous) === JSON.stringify(next)) return;
    if (next) state.control[targetId] = next;
    else delete state.control[targetId];
    controlChanged.add(targetId);
    trace("control", "changed", reason, {
      target: targetId,
      state: next?.state ?? "in-control",
      owner: next?.state === "overridden" ? next.owner : null,
      previous: previous?.state ?? "in-control"
    });
  }

  // An overridden light's owners. One with no hold kept has its one owner,
  // with nothing known of what it was before.
  function holdOf(targetId: string): LightHold {
    const entry = state.control[targetId];
    state.holds[targetId] ??= entry?.state === "overridden" ? ownerOnlyHold(entry.owner) : {owners: [], before: null};
    return state.holds[targetId];
  }

  // Whether the owner on top holds the light off.
  function heldOff(targetId: string): boolean {
    return controlOf(targetId) === "overridden" && holdHeldOff(state.holds[targetId]);
  }

  // An owner taking a light, or asking again. The first owner records what
  // the light was; a newer one goes on top. True when the owner is beneath
  // a newer one: its request is remembered for when the newer lets go, and
  // the light is left as it is.
  function takeHold(targetId: string, owner: string, wasOn: boolean): boolean {
    const entry = state.control[targetId];
    if (entry?.state !== "overridden") {
      const observed = state.observed[targetId];
      state.holds[targetId] = newHold(owner, {
        control: entry?.state === "manual" ? "manual" : "in-control",
        on: wasOn,
        ...(typeof observed?.brightnessPct === "number" ? {brightnessPct: observed.brightnessPct} : {}),
        ...(typeof observed?.colorTempKelvin === "number" ? {colorTempKelvin: observed.colorTempKelvin} : {})
      });
      setControl(targetId, {state: "overridden", owner}, "owner-intent");
      return false;
    }
    const added = addOwner(holdOf(targetId), owner);
    if (added === "pushed") setControl(targetId, {state: "overridden", owner}, "owner-intent");
    return added === "beneath";
  }

  // The last owner let go: the light goes back to what it was. One the room
  // was running is the room's again, on or off as it was, in the style in
  // force; one that was a person's gets their values back and stays theirs.
  function restoreHeld(targetId: string, before: LightHold["before"], source: string) {
    setControl(targetId, before?.control === "manual" ? {state: "manual"} : null, "released");
    told(targetId);
    const on = intendedOn(targetId);
    if (before && !before.on) {
      if (!on) return;
      state.desired[targetId] = false;
      command(targetId, {state: "OFF"}, source);
    } else if (before?.control === "manual") {
      state.desired[targetId] = true;
      command(targetId, onOffOnly(targetId) ? {state: "ON"} : {
        state: "ON",
        ...(before.brightnessPct !== undefined ? {brightnessPct: before.brightnessPct} : {}),
        ...(before.colorTempKelvin !== undefined ? {colorTempKelvin: before.colorTempKelvin} : {}),
        transitionSeconds: config.initialTransitionSeconds
      }, source);
    } else if (on) {
      // Back in the room's style, over the style's own transition.
      const style = state.style ? styled(targetId, state.style.transitionSeconds) : null;
      if (style) command(targetId, style, source);
    } else if (before) {
      state.desired[targetId] = true;
      command(targetId, styled(targetId, config.initialTransitionSeconds) ?? {state: "ON"}, source);
    }
  }

  function told(targetId: string) {
    state.untold = state.untold.filter((id) => id !== targetId);
  }

  function intendedOn(targetId: string): boolean {
    if (Object.hasOwn(state.desired, targetId)) return state.desired[targetId] === true;
    return state.observed[targetId]?.on === true;
  }

  // What a command sets, before it is numbered and sent.
  type Spec = Omit<LightCommandMessage, "kind" | "target" | "source" | "id">;

  // A command for a light, remembered for its power until a reading confirms
  // it; a restyle only tentatively, until its adapter says it sent it.
  function command(targetId: string, spec: Spec, source: string): LightCommandMessage | null {
    if (!targetById[targetId]) return null;
    // A request waiting on this light for the other power: a person's change
    // fails it; anything else asked since supersedes it.
    endWaiting(targetId, (wait) => wait.on !== (spec.state === "ON"), personIntent ? "failed" : "superseded",
      personIntent ? "manual_override" : null);
    state.commandSeq += 1;
    const id = String(state.commandSeq);
    state.lastCommand[targetId] = id;
    state.expected[targetId] = rememberCommand(state.expected[targetId], {state: spec.state}, nowMs, {id, tentative: spec.restyle === true});
    const message: LightCommandMessage = {kind: "command", target: targetId, ...spec, source, id};
    commands.push(message);
    return message;
  }

  function onOffOnly(targetId: string): boolean {
    return targetById[targetId]?.onOffOnly === true;
  }

  // The style in force: one with values that hasn't gone stale.
  function currentStyle(): LightStyle | null {
    const style = state.style;
    return style?.values && Date.parse(style.until) > nowMs ? style.values : null;
  }

  // A style command for a light, over a transition; null for a light that
  // only switches on and off, or with no style in force.
  function styled(targetId: string, transitionSeconds: number): Spec | null {
    const style = currentStyle();
    return style && !onOffOnly(targetId)
      ? {state: "ON", brightnessPct: style.brightnessPct, colorTempKelvin: style.colorTempKelvin, transitionSeconds}
      : null;
  }

  // Each light that is on and the room's to style, moved to the style in
  // force over the style's transition.
  // Each light that is on and the room's to style, moved to the style in
  // force over the style's transition. Its adapter skips a light that
  // already shows it (and says so).
  function restyleLights(source: string): void {
    const style = currentStyle();
    if (!style || !state.style) return;
    for (const target of config.targets) {
      if (!intendedOn(target.id) || controlOf(target.id) !== "in-control") continue;
      if (onOffOnly(target.id)) continue;
      if (state.untold.includes(target.id)) {
        trace("refresh", "skipped", "not-told-since-start", {target: target.id});
        continue;
      }
      command(target.id, {state: "ON", brightnessPct: style.brightnessPct, colorTempKelvin: style.colorTempKelvin,
        transitionSeconds: state.style.transitionSeconds, restyle: true}, source);
    }
  }

  // What became of each of an intent's lights, for its answer.
  interface IntentTally {
    notInRoom: string[];
    heldBy: string[];
    // Left out by the room's own rules (preserveManual, updateOnOnly or
    // updateOffOnly, the vacancy rule).
    skipped: string[];
    beneath: string[];
    // An owner's repeat: already showing its spec, or its command still on
    // its way (the request waits on that command).
    unchanged: string[];
    awaiting: RoomRequest["waiting"];
  }

  function emitIntent(event: LightingEvent, tally: IntentTally): LightCommandMessage[] {
    const targets = Array.isArray(event.targets)
      ? event.targets
      : config.targets.map((target) => target.id);
    const requestedState = String(event.state || "").toUpperCase();
    if (!["ON", "OFF", "TOGGLE"].includes(requestedState)) return [];
    const sent: Array<LightCommandMessage | null> = [];
    const manualValues = event.values && typeof event.values === "object" ? event.values : null;
    const owner = typeof event.owner === "string" && event.owner ? event.owner : null;

    for (const targetId of targets) {
      if (!targetById[targetId]) {
        tally.notInRoom.push(String(targetId));
        continue;
      }
      // A held light changes only for an owner (its own or a newer one), a
      // person (manual: true or person: true) or a release; any other intent
      // leaves it alone.
      const held = state.control[targetId];
      const person = event.manual === true || event.person === true;
      if (held?.state === "overridden" && !owner && !person) {
        trace("intent", "ignored", "held-by", {target: targetId, owner: held.owner, source: event.source || "intent"});
        tally.heldBy.push(targetId);
        continue;
      }
      const wasOn = intendedOn(targetId);
      const resolvedState = requestedState === "TOGGLE" ? (wasOn ? "OFF" : "ON") : requestedState;
      // Motion switches off a vacant room, but not a light a person set after
      // the room went vacant: they are using it.
      const vacantSince = typeof event.vacantSince === "string" ? Date.parse(event.vacantSince) : NaN;
      if (event.source === "motion" && resolvedState === "OFF" && Number.isFinite(vacantSince) &&
        (state.personAt[targetId] ?? -Infinity) >= vacantSince) {
        trace("intent", "ignored", "person-set-after-vacancy", {target: targetId, vacantSince: event.vacantSince});
        tally.skipped.push(targetId);
        continue;
      }
      if (person) state.personAt[targetId] = now.getTime();
      if ((event.updateOnOnly === true && !wasOn) || (event.updateOffOnly === true && wasOn) ||
        (event.preserveManual === true && controlOf(targetId) === "manual")) {
        tally.skipped.push(targetId);
        continue;
      }
      // The owner already on top, as it was before this intent: what it
      // asked for, and the command that set it.
      const top = owner && held?.state === "overridden" && held.owner === owner ? holdOf(targetId).owners.at(-1) : undefined;
      const topSpec = specPrint(top?.spec);
      const topSent = top?.sent;
      // An owner holds a light on or off; a newer owner goes on top.
      const beneath = owner ? takeHold(targetId, owner, wasOn) : false;
      if (owner) {
        // Held: set below.
      } else if (resolvedState === "OFF") {
        // An off light has no style to protect: it returns to the room controller.
        setControl(targetId, null, "off");
      } else if (event.manual === true) {
        // Only a person's change makes a light manual: an intent's
        // values alone don't.
        setControl(targetId, {state: "manual"}, "manual-intent");
      } else if (person && resolvedState === "ON" && heldOff(targetId)) {
        // A person switching on a light an owner holds off: theirs now.
        setControl(targetId, {state: "manual"}, "person-changed");
      }

      let spec: Spec;
      if (resolvedState === "OFF") {
        spec = {state: "OFF"};
      } else if (manualValues && onOffOnly(targetId)) {
        // Nothing to set on a light that only switches: left out, and the
        // node warns.
        trace("intent", "accepted", ON_OFF_ONLY, {target: targetId, dropped: Object.keys(manualValues)});
        spec = {state: "ON"};
      } else if (manualValues) {
        const values = intentValues(manualValues);
        if (values.invalid.length) trace("intent", "accepted", INVALID_LIGHT_VALUES, {target: targetId, dropped: values.invalid, values: manualValues});
        if (values.unknown.length) trace("intent", "accepted", UNKNOWN_LIGHT_FIELDS, {target: targetId, dropped: values.unknown});
        if (values.conflict) trace("intent", "accepted", COLOUR_AND_TEMPERATURE, {target: targetId, dropped: ["colour", "colorTempKelvin"]});
        spec = {
          state: "ON",
          ...(values.brightnessPct !== undefined ? {brightnessPct: values.brightnessPct} : {}),
          ...(values.colorTempKelvin !== undefined ? {colorTempKelvin: values.colorTempKelvin} : {}),
          ...(values.colour !== undefined ? {colour: values.colour} : {}),
          // An intent's own transitionSeconds stands.
          transitionSeconds: values.transitionSeconds ?? config.initialTransitionSeconds
        };
      } else {
        // A bare ON: the style in force for a light the room controls,
        // otherwise just on.
        spec = (controlOf(targetId) === "in-control" ? styled(targetId, config.initialTransitionSeconds) : null) ?? {state: "ON"};
      }
      if (owner) {
        setOwnerSpec(holdOf(targetId), owner, spec);
        if (beneath) {
          trace("intent", "held", "beneath-owner", {target: targetId, owner, top: (state.control[targetId] as {owner: string}).owner});
          tally.beneath.push(targetId);
          continue;
        }
        // The same owner asking again for what it holds the light at: a light
        // whose own report shows that owner's last command to it is left as
        // it is; one whose command is still on its way is waited on. Any
        // other (a person changed it, or it never confirmed) is set again.
        if (topSent && topSpec === specPrint(spec) && state.lastCommand[targetId] === topSent) {
          const shows = state.observed[targetId]?.shows === topSent;
          const onItsWay = !shows && (state.expected[targetId] ?? []).some((entry) => entry.id === topSent && entry.on !== undefined && entry.expires > nowMs);
          if (shows || onItsWay) {
            trace("intent", "unchanged", shows ? "shows-owner-spec" : "owner-command-on-its-way", {target: targetId, owner});
            tally.unchanged.push(targetId);
            if (onItsWay) tally.awaiting.push({target: targetId, id: topSent, on: resolvedState === "ON"});
            told(targetId);
            continue;
          }
        }
      }
      state.desired[targetId] = resolvedState === "ON";
      told(targetId);
      const message = command(targetId, spec, event.source || "intent");
      if (owner && message) setOwnerSent(holdOf(targetId), owner, message.id);
      sent.push(message);
    }
    return sent.filter((entry): entry is LightCommandMessage => entry !== null);
  }

  // What the room publishes, and the MQTT it reads for itself, are
  // room-publishing.ts's; this decides about lights only.
  const event: LightingEvent = msg.lighting || {};
  const reading = isLightReading(msg.light) && targetById[msg.light.target] ? msg.light : null;
  if (reading && "id" in reading && backlightIdGeneration(reading.id) !== null) {
    trace("light", "noted", BACKLIGHT_IN_ROOM, {target: reading.target});
  }
  if (reading?.kind === "observed") {
    const target = targetById[reading.target]!;
    const previousOn = state.observed[target.id]?.on;
    const nextOn = reading.on === true;
    state.observed[target.id] = {
      on: nextOn,
      ...(typeof reading.brightnessPct === "number" ? {brightnessPct: reading.brightnessPct} : {}),
      ...(typeof reading.colorTempKelvin === "number" ? {colorTempKelvin: reading.colorTempKelvin} : {}),
      fields: Array.isArray(reading.fields) ? [...reading.fields] : [],
      observedAt: now.toISOString(),
      ...(reading.showsLast === true && typeof reading.id === "string" ? {shows: reading.id} : {})
    };
    if (previousOn !== nextOn) {
      trace("state-observed", "changed", null, {
        target: target.id,
        state: nextOn ? "ON" : "OFF"
      });
    }
    const report = checkStateReport(state.expected[target.id], nextOn, nowMs);
    state.expected[target.id] = report.queue;
    if (report.verdict === "confirms") {
      // Our own command, now done: the intended state already says so.
      // A confirmed OFF deliberately leaves control alone: our OFFs come
      // from OFF intents, which already returned the light to in-control.
      trace("state-observed", "confirmed", "own-command", {target: target.id, state: nextOn ? "ON" : "OFF"});
      // Requests waiting on that power are confirmed for this light.
      confirmWaiting(target.id, (wait) => wait.on === nextOn);
    } else if (report.verdict === "stale") {
      // Older than our pending command; the light will report again.
      trace("state-observed", "ignored", "stale-report", {target: target.id, state: nextOn ? "ON" : "OFF"});
    } else {
      // A report the controller didn't cause. For a light an owner holds,
      // only a change of power (or its first report) is a person's: a
      // routine report of the same power, as a light repeats it, leaves the
      // hold alone. Not traced: some lights report every few seconds.
      const changed = previousOn === undefined || previousOn !== nextOn;
      const keepsHold = !changed && controlOf(target.id) === "overridden";
      // A request still waiting on this light: a person's change.
      if (previousOn !== undefined && previousOn !== nextOn) endWaiting(target.id, () => true, "failed", "manual_override");
      state.desired[target.id] = nextOn;
      if (keepsHold) {
        // Still the owner's.
      } else if (!nextOn) {
        setControl(target.id, null, "observed-off");
      } else if (heldOff(target.id)) {
        // Switched on while an owner holds it off: a person's now.
        setControl(target.id, {state: "manual"}, "person-changed");
      }
    }
  } else if (reading?.kind === "echo-changed") {
    // Our own command, changed on the way (the command path should pass it
    // through as it is): never answered as someone else's. Its adapter knew.
    trace("command-observed", "ignored", "mutated-own-command", {target: reading.target, state: String(reading.state || "").toUpperCase()});
  } else if (reading?.kind === "skipped") {
    // A restyle its adapter didn't send: the light already shows it.
    state.expected[reading.target] = commandSkipped(state.expected[reading.target], String(reading.id), nowMs);
    trace("refresh", "skipped", "already-at-level", {target: reading.target});
  } else if (reading?.kind === "sent") {
    state.expected[reading.target] = commandSent(state.expected[reading.target], String(reading.id), nowMs);
  } else if (reading?.kind === "availability") {
    // Shown, never acted on.
    if (state.available[reading.target] !== reading.online) {
      state.available[reading.target] = reading.online === true;
      availabilityChanged.add(reading.target);
      trace("availability", reading.online ? "online" : "offline", null, {target: reading.target});
    }
  } else if (reading?.kind === "command_result") {
    // What became of a command: the room confirms from the light's reports.
    trace("light", "ignored", "command-result", {target: reading.target, ok: reading.ok});
  } else if (reading?.kind === "external") {
    // Someone else's command, as its adapter told it from the room's own: a
    // request still waiting on this light is a person's change.
    const target = targetById[reading.target]!;
    endWaiting(target.id, () => true, "failed", "manual_override");
    const requestedState = String(reading.state || "").toUpperCase();
    if (requestedState === "OFF") {
      state.desired[target.id] = false;
      setControl(target.id, null, "external-off");
    } else if (requestedState === "ON") {
      state.desired[target.id] = true;
      if (reading.setsValues === true && !onOffOnly(target.id)) {
        setControl(target.id, {state: "manual"}, "external-values");
      } else if (heldOff(target.id)) {
        // Switched on while an owner holds it off: a person's now.
        setControl(target.id, {state: "manual"}, "person-changed");
      } else if (currentStyle() && !onOffOnly(target.id) && controlOf(target.id) === "in-control") {
        // At most one restyle per light per echo window, whatever comes
        // back: a bare ON delivered twice (two subscriptions, or a QoS
        // redelivery) can't make the room answer itself in a loop.
        const last = state.restyledAt[target.id];
        if (last !== undefined && nowMs - last >= 0 && nowMs - last < ECHO_WINDOW_MS) {
          trace("external-command", "suppressed", "restyled-recently", {target: target.id});
        } else if (command(target.id, styled(target.id, config.initialTransitionSeconds)!, "external-bare-on")) {
          state.restyledAt[target.id] = nowMs;
        }
        // Styled now, so a style keeps it in step from here.
        told(target.id);
      }
    } else if (requestedState === "TOGGLE") {
      state.desired[target.id] = !intendedOn(target.id);
    }
    state.personAt[target.id] = now.getTime();
    trace("external-command", "observed", null, {
      target: target.id,
      state: requestedState || "UNKNOWN",
      control: controlOf(target.id)
    });
  } else if (event.kind === "startup") {
    // Each light is asked for a fresh reading, rather than waiting for a change.
    for (const target of config.targets) commands.push({kind: "observe", target: target.id});
  } else if (event.kind === "observe") {
    // An activity's refresh of the lights it holds: each named light of this
    // room is asked for a fresh reading, which comes back on its light readings output.
    for (const id of Array.isArray(event.targets) ? event.targets : []) {
      if (config.targets.some((target) => target.id === id)) {
        commands.push({kind: "observe", target: id, refresh: true});
      } else {
        trace("observe", "ignored", UNKNOWN_OBSERVE_TARGET, {target: String(id)});
      }
    }
  } else if (event.kind === "circadian" || event.kind === "sleep" || event.kind === "schedule") {
    // The circadian lighting policy's: the node warns.
    trace(event.kind, "ignored", MOVED_TO_CIRCADIAN);
  } else if (event.kind === "style") {
    const previous = state.style;
    const next = savedStyle({...event, source: event.source});
    if (!next) {
      trace("style", "ignored", "not-a-style");
    } else {
      state.style = next;
      // Traced when it starts or stops styling, or comes from someone else,
      // not at every interval.
      if (!previous || (previous.values === null) !== (next.values === null) || previous.source !== next.source) {
        trace("style", "changed", null, {source: next.source, styling: next.values !== null});
      }
      if (event.takeBack === true) {
        // The one time a style changes who controls a light: circadian
        // lighting switched on takes back what a person set, and the room
        // has then been told about every light. Other owners keep theirs.
        for (const target of config.targets) {
          told(target.id);
          if (controlOf(target.id) === "manual") setControl(target.id, null, "taken-back");
        }
      }
      restyleLights(next.source);
    }
  } else if ((event.kind === "intent" || event.kind === "release") && typeof event.area === "string" && areaId(event.area) !== areaId(config.area)) {
    // For another room: not answered here, so a scene wired to several
    // rooms gets an answer only from its own.
    trace(event.kind, "ignored", "other-area", {area: event.area, source: event.source || event.kind});
  } else if ((event.kind === "intent" || event.kind === "release") && event.requestId !== undefined &&
    (typeof event.requestId !== "string" || !REQUEST_ID.test(event.requestId))) {
    // A request it can't name, so it can't answer it: not acted on, and said.
    const requestId = event.requestId;
    const shown = typeof requestId === "string" ? requestId.slice(0, 64) : describeValue(requestId);
    traces.push(refusal(event.kind, "invalid-request-id", {
      warning: `${event.kind}'s requestId ${JSON.stringify(shown)} isn't one: a letter or digit, then up to 127 letters, digits, ".", "_", ":" or "-"; not acted on`,
      note: "request ID not valid"}, {requestId: shown}));
    if (typeof requestId === "string" && requestId) answer(requestId, "rejected", "invalid-request-id");
  } else if ((event.kind === "intent" || event.kind === "release") && typeof event.requestId === "string" &&
    state.requests.length >= ROOM_OPEN_REQUESTS) {
    // Too many waiting already: not acted on.
    answer(event.requestId, "rejected", "too-many-requests");
  } else if (event.kind === "release") {
    // An owner name lets go of that owner's lights; none lets go of every
    // owner's. A light goes to the owner beneath, with what it asked for, or
    // with none left back to what it was before the first.
    const targets = Array.isArray(event.targets) ? event.targets : config.targets.map((target) => target.id);
    const owner = typeof event.owner === "string" && event.owner ? event.owner : null;
    const source = event.source || "release";
    const first = commands.length;
    for (const targetId of targets) {
      if (!targetById[targetId] || state.control[targetId]?.state !== "overridden") continue;
      const released = releaseOwner(holdOf(targetId), owner);
      if (released.kind === "dropped") {
        trace("release", "dropped", "beneath-owner", {target: targetId, owner});
      } else if (released.kind === "next") {
        setControl(targetId, {state: "overridden", owner: released.owner}, "released-to-owner");
        told(targetId);
        if (released.spec) {
          state.desired[targetId] = released.spec.state === "ON";
          const message = command(targetId, released.spec, source);
          if (message) setOwnerSent(holdOf(targetId), released.owner, message.id);
        }
      } else if (released.kind === "restore") {
        restoreHeld(targetId, released.before, source);
      }
    }
    // Answered once the lights it handed back confirm; at once when it only
    // dropped an owner or held nothing. None of its lights here: rejected.
    if (typeof event.requestId === "string") {
      if (!targets.some((targetId) => targetById[targetId])) answer(event.requestId, "rejected", "not-in-room");
      else awaitCommands(event.requestId, commandsSince(first), null);
    }
  } else if (event.kind === "intent") {
    const requestId = typeof event.requestId === "string" ? event.requestId : null;
    const targets = Array.isArray(event.targets) ? event.targets : config.targets.map((target) => target.id);
    const known = ["ON", "OFF", "TOGGLE"].includes(String(event.state || "").toUpperCase());
    const tally: IntentTally = {notInRoom: [], heldBy: [], skipped: [], beneath: [], unchanged: [], awaiting: []};
    personIntent = event.manual === true || event.person === true;
    const commanded = emitIntent(event, tally);
    personIntent = false;
    const sent = commanded.map(({target, state: power}) => ({target, state: power}));
    trace("intent", sent.length ? "commanded" : "suppressed", sent.length ? null : "no-command-required", {
      source: event.source || "intent",
      state: String(event.state || "").toUpperCase(),
      targets,
      commands: sent
    });
    if (requestId !== null) {
      const inRoom = targets.length - tally.notInRoom.length;
      if (!known) answer(requestId, "rejected", "unknown-state", {state: describeValue(event.state)});
      else if (!inRoom) answer(requestId, "rejected", "not-in-room", {targets});
      else if (tally.heldBy.length === inRoom) answer(requestId, "rejected", "held-by", {targets: tally.heldBy});
      else {
        // Done, once every light it commanded confirms: partial when the
        // room's own rules left some out, held when it is kept beneath a
        // newer owner for some.
        const left = [...tally.skipped, ...tally.heldBy, ...tally.notInRoom];
        const reason = left.length ? "partial" : tally.beneath.length ? "held" : null;
        if (left.length) trace("request", "partial", null, {requestId, skipped: tally.skipped, heldBy: tally.heldBy, notInRoom: tally.notInRoom});
        const waiting = [...commanded.map(({target, id, state: power}) => ({target, id, on: power === "ON"})), ...tally.awaiting];
        // A repeat whose lights all wait on one request's commands joins it.
        const joining = !commanded.length && tally.awaiting.length
          ? state.requests.find((request) => tally.awaiting.every((wait) => request.waiting.some((entry) => entry.id === wait.id)))
          : undefined;
        if (joining && reason === null) {
          const joined = joinRequest(joining, requestId);
          answer(requestId, joined === "full" ? "rejected" : "accepted", joined === "full" ? "join-limit" : null, {joined: joining.requestId});
        } else {
          awaitCommands(requestId, waiting, reason);
        }
      }
    }
  }

  // The commands sent since `first`, as the lights a request waits on.
  function commandsSince(first: number): RoomRequest["waiting"] {
    return commands.slice(first).flatMap((message) => message.kind === "command" ? [{target: message.target, id: message.id, on: message.state === "ON"}] : []);
  }

  // A request that sent (or waits on) commands: accepted, and answered when
  // they confirm or by its deadline; one with none to wait on: done now.
  function awaitCommands(requestId: string, waiting: RoomRequest["waiting"], reason: string | null) {
    if (!waiting.length) {
      answer(requestId, "done", reason);
      return;
    }
    state.requests.push({requestId, generation: null, answer: null, joined: [], waiting, deadlineAt: nowMs + ROOM_CONFIRM_MS, reason});
    answer(requestId, "accepted", null, {waiting: waiting.map(({target}) => target)});
  }

  const onCount = Object.values(state.desired).filter(Boolean).length;
  const control = Object.fromEntries(config.targets.map((target) => [target.id, controlOf(target.id)]));
  const manualCount = Object.values(control).filter((entry) => entry === "manual").length;
  const overriddenCount = Object.values(control).filter((entry) => entry === "overridden").length;
  const offlineCount = config.targets.filter((target) => state.available[target.id] === false).length;
  return {
    state,
    outputs,
    // Light commands for the lights' adapters, in the order sent.
    commands,
    // Answers to requests, for its Answers output.
    answers,
    traces,
    // The lights whose control state, or availability, changed, in
    // configured order.
    controlChanged: config.targets.map((target) => target.id).filter((id) => controlChanged.has(id) || availabilityChanged.has(id)),
    status: {
      // Whether a style is in force, and whose it is.
      styled: currentStyle() !== null,
      styleSource: state.style?.source ?? null,
      onCount,
      offlineCount,
      manualCount,
      overriddenCount,
      control
    }
  };
}
