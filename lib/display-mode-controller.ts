"use strict";

import {isProbe, targetObservation, type TargetObservationOutput} from "./target-observation";
import {ADOPTED_MISMATCH, adoptableRefresh, readsOnly, savedAdoptedGeneration, adoptionReason, carryOn, answersRequest, savedCarried, type Carried} from "./adopted-request";
import type {TraceEntry} from "./bounded-trace";
import {booleanSetting, numberSetting} from "./settings";

import {boundObservedAt, isOutOfOrder, parseObservedAt} from "./observation-time";
import {classifyPower, type PowerReading} from "./power-reading";
import {
  TOGGLE_SETTLE,
  TOGGLE_SHUTDOWN_OBSERVE,
  TOGGLE_START,
  beginShutdownConfirm,
  cooldownPending,
  holdForWarmup,
  needsShutdownConfirm,
  shutdownRequestPending,
  startReadyAt,
  togglePowerSatisfied,
  type TogglePowerTiming
} from "./toggle-power";
import {asTargetStatus, targetStateEvent, type TargetStateEvent} from "./target-state";

export type DisplayMode = "off" | "tv" | "projector";
export type DisplayDevice = "tv" | "screen" | "projector";

const MODES: Record<DisplayMode, true> = {off: true, tv: true, projector: true};
const DEVICES = ["tv", "screen", "projector"] as const;

export interface DisplayConfig {
  // Where projector mode opens the screen, as a percentage of its travel; null
  // to use the screen's own open command and its fully open state.
  screenOpenPosition: number | null;
  screenTolerance: number;
  pollMs: number;
  queryTimeoutMs: number;
  tvTimeoutMs: number;
  screenTimeoutMs: number;
  projectorWarmupMs: number;
  projectorMinimumWarmupMs: number;
  projectorShutdownConfirmMs: number;
  // "set-power": the projector's neutral set_power {on | standby}, for its
  // device node (broadlink ir), which owns its button presses, the confirm
  // press included. "toggle", deprecated (removed in 7.0): this node sends
  // power_toggle presses itself, and the confirm press when the reading
  // still shows on.
  projectorPower: "set-power" | "toggle";
  projectorCooldownMs: number;
  maxAttempts: number;
  projectorOnWatts: number;
  projectorOffWatts: number;
  projectorPowerFallback?: boolean;
}

interface DisplayDesired {
  requestId: string;
  generation: number;
  mode: DisplayMode;
}

interface DeviceObservation {
  observedAt: string;
  source: string;
}

interface TvObservation extends DeviceObservation {
  power: "on" | "standby";
}

interface ScreenObservation extends DeviceObservation {
  // Null when the screen reports only that it is open or closed.
  position: number | null;
  // open, closed, opening, closing or stopped, as the transport normalises it.
  state: string;
}

interface ProjectorObservation extends DeviceObservation {
  // Null when the reading gave the power state rather than a meter's watts.
  watts: number | null;
  power: PowerReading;
}

interface DisplayObserved {
  tv: TvObservation | null;
  screen: ScreenObservation | null;
  projector: ProjectorObservation | null;
}

export interface DisplayCommand {
  device: DisplayDevice;
  operation: string;
  requestId: string | null;
  generation: number;
  attempt: number;
  [key: string]: unknown;
}

interface DisplayPending {
  device: DisplayDevice;
  operation: string;
  command: DisplayCommand;
  attempt: number;
  retryable: boolean;
  deadlineAt: number;
  nextAt: number;
  readyAt?: number;
}

interface DisplayFailure {
  device: DisplayDevice;
  operation: string;
  reason: string;
  occurredAt: string;
}

export interface DisplayState {
  desired: DisplayDesired | null;
  generation: number;
  phase: string;
  observed: DisplayObserved;
  seen: Record<DisplayDevice, boolean>;
  querying: Record<DisplayDevice, boolean>;
  pending: DisplayPending | null;
  failure: DisplayFailure | null;
  blockedGeneration: number | null;
  classification: "manual_override" | null;
  lastAttempt: number;
  fallbackUsed: boolean;
  // The generation adopted from a refresh (see adopted-request.ts).
  adoptedGeneration: number | null;
  // The generation a request carried on from (see carryOn).
  carried?: Carried | null;
  // When the theatre's recovery probe asked, with no request of its own: it
  // answers once every device has reported since (see target-observation.ts).
  probeAt?: string | null;
  // While discovering: when to re-query a device that hasn't reported, and
  // after maxAttempts, fail naming it. Absent otherwise.
  discovery?: {attempt: number; nextAt: number};
}

export type DisplayInputEvent =
  | {kind: "startup"}
  | {kind: "intent"; requestId: string; generation: number; mode: DisplayMode}
  | {
    kind: "observed";
    device: DisplayDevice;
    generation?: number;
    observedAt?: string;
    source?: string;
    power?: string;
    position?: number | null;
    state?: string;
    watts?: number;
  }
  | {
    kind: "transport_failed";
    device: DisplayDevice;
    operation: string;
    generation?: number;
    reason?: string;
  }
  | {kind: "tick"; generation?: number}
  // From the theatre activity controller, with the activity's wanted values.
  | {kind: "refresh"; requestId?: string | null; generation?: number; mode?: string};

export interface DisplayMessage {
  display?: DisplayInputEvent;
}

export type DisplayTargetState = TargetStateEvent<"display", Record<string, unknown>, DisplayFailure>;

export interface DisplayOutputEvent {
  display: Record<string, unknown>;
}

function iso(now: Date): string {
  return now.toISOString();
}

function initialState(saved: Partial<DisplayState> = {}): DisplayState {
  return {
    desired: saved.desired || null,
    generation: Number.isInteger(saved.generation) ? saved.generation! : 0,
    phase: saved.phase || "idle",
    observed: saved.observed || {tv: null, screen: null, projector: null},
    seen: saved.seen || {tv: false, screen: false, projector: false},
    querying: saved.querying || {tv: false, screen: false, projector: false},
    pending: saved.pending || null,
    failure: saved.failure || null,
    blockedGeneration: saved.blockedGeneration || null,
    classification: saved.classification === "manual_override" ? "manual_override" : null,
    lastAttempt: Number.isInteger(saved.lastAttempt) && (saved.lastAttempt ?? -1) >= 0
      ? saved.lastAttempt!
      : 0,
    fallbackUsed: saved.fallbackUsed === true,
    adoptedGeneration: savedAdoptedGeneration(saved),
    carried: savedCarried(saved),
    probeAt: typeof saved.probeAt === "string" ? saved.probeAt : null,
    ...(saved.discovery && Number.isFinite(saved.discovery.nextAt) ? {discovery: {...saved.discovery}} : {})
  };
}

// The projector's power from its meter, with the display's own bands.
export function classifyProjectorPower(
  watts: number,
  previous: ProjectorObservation["power"] = "unknown",
  config: Partial<DisplayConfig> = {}
): ProjectorObservation["power"] {
  return classifyPower(watts, previous, {
    onWatts: Number(config.projectorOnWatts ?? 20),
    offWatts: Number(config.projectorOffWatts ?? 10)
  });
}

// What a projector power reading says: a meter's watts, classified against
// the on and standby watts, or the state itself from any adapter. A
// "transitioning" lamp is read as a reading between the two would be: it
// keeps its last settled state, or is transitioning if it has none. Given
// both, the state wins and the watts are kept for reporting.
const PROJECTOR_POWER_STATES = ["on", "standby", "transitioning"];

function projectorReading(
  event: {power?: unknown; watts?: unknown},
  previous: ProjectorObservation["power"],
  config: DisplayConfig
): {watts: number | null; power: ProjectorObservation["power"]} {
  const watts = event.watts === undefined ? null : Number(event.watts);
  if (watts !== null && (!Number.isFinite(watts) || watts < 0)) throw new Error("invalid projector power observation");
  if (event.power === undefined) {
    if (watts === null) throw new Error("invalid projector power observation");
    return {watts, power: classifyProjectorPower(watts, previous, config)};
  }
  // Lower case only. A smart plug's own ON and OFF are its relay, not the
  // lamp: a projector in standby on a switched-on plug would read as on, and
  // a request for TV mode would then toggle it on. So they fail as invalid.
  const power = typeof event.power === "string" ? event.power.trim() : "";
  if (!PROJECTOR_POWER_STATES.includes(power)) {
    throw new Error("projector power must be on, standby or transitioning");
  }
  const settled = previous === "on" || previous === "standby" ? previous : "transitioning";
  return {watts, power: power === "transitioning" ? settled : power as ProjectorObservation["power"]};
}

function statusFor(state: DisplayState) {
  const mode = state.desired?.mode || "none";
  const text = state.phase === "failed"
    ? `${mode}: ${state.failure?.reason || "failed"}`
    : `${mode}: ${state.phase}`;
  return {phase: state.phase, text};
}

function displayEvent(
  kind: string,
  state: DisplayState,
  details: Record<string, unknown> = {}
): DisplayOutputEvent {
  return {
    display: {
      kind,
      requestId: state.desired?.requestId || null,
      generation: state.desired?.generation || state.generation,
      mode: state.desired?.mode || null,
      ...details
    }
  };
}

function commandFor(
  state: DisplayState,
  device: DisplayDevice,
  operation: string,
  values: Record<string, unknown> = {},
  attempt = 1
): DisplayCommand {
  return {
    device,
    operation,
    requestId: state.desired?.requestId || null,
    generation: state.desired?.generation || state.generation,
    attempt,
    ...values
  };
}

function queryFor(state: DisplayState, device: DisplayDevice): DisplayCommand {
  const operation = device === "screen" ? "query_position" : "query_power";
  return commandFor(state, device, operation);
}

function allSeen(state: DisplayState): boolean {
  return DEVICES.every((device) => state.seen[device]);
}

function screenAtPosition(
  observed: ScreenObservation | null,
  target: number,
  tolerance: number
): boolean {
  if (!observed || observed.position === null || !Number.isFinite(observed.position)) return false;
  if (observed.state === "opening" || observed.state === "closing") return false;
  return Math.abs(observed.position - target) <= tolerance;
}

// Closed: at 0, or reported closed.
function screenClosed(observed: ScreenObservation | null, config: DisplayConfig): boolean {
  return observed?.state === "closed" || screenAtPosition(observed, 0, config.screenTolerance);
}

// Open for projector mode: at the configured position, or with none
// configured, reported fully open (or stopped at the top).
function screenOpen(observed: ScreenObservation | null, config: DisplayConfig): boolean {
  if (config.screenOpenPosition !== null) return screenAtPosition(observed, config.screenOpenPosition, config.screenTolerance);
  return observed?.state === "open" || screenAtPosition(observed, 100, config.screenTolerance);
}

function operationSatisfied(
  operation: string,
  observed: DisplayObserved,
  config: DisplayConfig
): boolean {
  switch (operation) {
    case "tv_on": return observed.tv?.power === "on";
    case "tv_standby": return observed.tv?.power === "standby";
    case "screen_open": return screenOpen(observed.screen, config);
    case "screen_close": return screenClosed(observed.screen, config);
    default: return togglePowerSatisfied(operation, observed.projector?.power) ?? false;
  }
}

// Where projector mode opens the screen: a percentage above 0, or nothing
// (empty, missing) for the screen's own open command. There is no default
// position: each screen has its own.
function screenOpenPositionSetting(value: unknown): number | null {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return null;
  const position = numberSetting(value, "screen open position", NaN);
  if (!(position > 0 && position <= 100)) throw new Error("screen open position must be above 0 and at most 100, or empty");
  return position;
}

// Settings may be editor strings; missing or unusable numbers take defaults.
export function normaliseConfig(config: {[K in keyof DisplayConfig]?: unknown} = {}): DisplayConfig {
  const projectorWarmupMs = Math.max(1000, numberSetting(config.projectorWarmupMs, "projector warm-up", 60000));
  return {
    screenOpenPosition: screenOpenPositionSetting(config.screenOpenPosition),
    screenTolerance: Math.max(0, numberSetting(config.screenTolerance, "screen tolerance", 2)),
    pollMs: Math.max(250, numberSetting(config.pollMs, "poll interval", 2000)),
    queryTimeoutMs: Math.max(1000, numberSetting(config.queryTimeoutMs, "query timeout", 5000)),
    tvTimeoutMs: Math.max(1000, numberSetting(config.tvTimeoutMs, "TV timeout", 30000)),
    screenTimeoutMs: Math.max(1000, numberSetting(config.screenTimeoutMs, "screen timeout", 65000)),
    projectorWarmupMs,
    projectorMinimumWarmupMs: Math.min(
      projectorWarmupMs,
      Math.max(0, numberSetting(config.projectorMinimumWarmupMs, "projector minimum warm-up", 15000))
    ),
    projectorShutdownConfirmMs: Math.max(1000, numberSetting(config.projectorShutdownConfirmMs, "projector shutdown confirmation", 5000)),
    projectorCooldownMs: Math.max(1000, numberSetting(config.projectorCooldownMs, "projector cool-down", 120000)),
    maxAttempts: Math.max(1, Math.floor(numberSetting(config.maxAttempts, "max attempts", 2))),
    projectorOnWatts: numberSetting(config.projectorOnWatts, "projector on watts", 20),
    projectorOffWatts: numberSetting(config.projectorOffWatts, "projector off watts", 10),
    projectorPowerFallback: booleanSetting(config.projectorPowerFallback, "projector power fallback", false),
    // Not set (saved before it existed): the toggles, as before.
    projectorPower: config.projectorPower === "set-power" ? "set-power" : "toggle"
  };
}

// Whether the devices show a mode: what each mode sets them to.
function modeShown(mode: DisplayMode, observed: DisplayObserved, config: DisplayConfig): boolean {
  if (mode === "tv") {
    return observed.tv?.power === "on" &&
      observed.projector?.power === "standby" &&
      screenClosed(observed.screen, config);
  }
  if (mode === "projector") {
    return observed.tv?.power === "standby" &&
      observed.projector?.power === "on" &&
      screenOpen(observed.screen, config);
  }
  return observed.tv?.power === "standby" &&
    observed.projector?.power === "standby" &&
    screenClosed(observed.screen, config);
}

function modeSatisfied(state: DisplayState, config: DisplayConfig): boolean {
  if (!state.desired || !allSeen(state)) return false;
  return modeShown(state.desired.mode, state.observed, config);
}

export function transitionDisplay(
  saved: Partial<DisplayState> | undefined,
  msg: DisplayMessage,
  suppliedConfig: Partial<DisplayConfig> = {},
  now = new Date()
) {
  const config = normaliseConfig(suppliedConfig);
  // The projector's toggle-only power, with the display's own timings.
  const toggleTiming: TogglePowerTiming = {
    pollMs: config.pollMs,
    queryTimeoutMs: config.queryTimeoutMs,
    warmupMs: config.projectorWarmupMs,
    minimumWarmupMs: config.projectorMinimumWarmupMs,
    shutdownConfirmMs: config.projectorShutdownConfirmMs,
    cooldownMs: config.projectorCooldownMs
  };
  const state = initialState(saved);
  const previousPhase = state.phase;
  // Set when a device reading is stored: only then may a settled display
  // report itself ready again.
  let observationAccepted = false;
  const event = msg?.display;
  const commands: DisplayCommand[] = [];
  const events: DisplayOutputEvent[] = [];
  const targetStates: Array<{theatre: DisplayTargetState}> = [];
  // Its answer to the theatre's recovery probe, for output 2 as the target states.
  const observations: TargetObservationOutput[] = [];
  const traces: TraceEntry[] = [];

  function trace(name: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) {
    traces.push({event: name, outcome, reason, details});
  }

  function fail(device: DisplayDevice, operation: string, reason: string) {
    state.pending = null;
    delete state.discovery;
    state.phase = "failed";
    state.blockedGeneration = state.desired?.generation || state.generation;
    state.failure = {device, operation, reason, occurredAt: iso(now)};
    events.push(displayEvent("failed", state, {failure: state.failure}));
    trace("transition", "failed", reason, {device, operation});
  }

  // Re-send a retryable command with a full deadline of its own, whether its
  // deadline passed or its transport failed.
  function retry(pending: NonNullable<DisplayState["pending"]>, reason: string | null) {
    const attempt = pending.attempt + 1;
    const retried = {...pending.command, attempt};
    commands.push(retried);
    pending.command = retried;
    pending.attempt = attempt;
    const timeout = pending.device === "tv" ? config.tvTimeoutMs : config.screenTimeoutMs;
    pending.deadlineAt = now.getTime() + timeout;
    pending.nextAt = now.getTime() + config.pollMs;
    trace("command", "retried", reason, {device: pending.device, operation: pending.operation, attempt});
    state.lastAttempt = Math.max(state.lastAttempt, attempt);
  }

  function issue(device: DisplayDevice, operation: string, command: DisplayCommand, timeoutMs: number, retryable = true) {
    const attempt = command.attempt || 1;
    state.pending = {
      device,
      operation,
      command,
      attempt,
      retryable,
      deadlineAt: now.getTime() + timeoutMs,
      nextAt: now.getTime() + config.pollMs
    };
    state.phase = "transitioning";
    commands.push(command);
    trace("command", "emitted", null, {device, operation, attempt});
    state.lastAttempt = Math.max(state.lastAttempt, attempt);
    if (device === "projector" && operation.startsWith("projector_") &&
      config.projectorPowerFallback) {
      state.fallbackUsed = true;
    }
  }

  function issueTv(power: "on" | "standby") {
    const operation = power === "on" ? "tv_on" : "tv_standby";
    issue("tv", operation, commandFor(state, "tv", "set_power", {power}), config.tvTimeoutMs);
  }

  // The screen open or closed. Opening with an open position configured, the
  // command carries the position; otherwise the transport uses the screen's
  // own open or close. Closing always runs to the end, which also restores a
  // position the screen has lost.
  function issueScreen(open: boolean) {
    const position = open && config.screenOpenPosition !== null ? {position: config.screenOpenPosition} : {};
    issue("screen", open ? "screen_open" : "screen_close", commandFor(state, "screen", open ? "open" : "close", position), config.screenTimeoutMs);
  }

  function issueProjectorStart() {
    issue(
      "projector",
      TOGGLE_START,
      config.projectorPower === "set-power"
        ? commandFor(state, "projector", "set_power", {power: "on"})
        : commandFor(state, "projector", "power_toggle", {reason: "start"}),
      toggleTiming.warmupMs,
      false
    );
    if (!state.pending) throw new Error("projector start did not create pending state");
    state.pending.readyAt = startReadyAt(now.getTime(), toggleTiming);
  }

  function issueProjectorShutdown() {
    if (config.projectorPower === "set-power") {
      // The device node presses (and confirms) itself: wait for the
      // cool-down, until the reading shows standby.
      const command = commandFor(state, "projector", "set_power", {power: "standby"});
      state.pending = cooldownPending("projector", command, now.getTime(), toggleTiming);
      state.phase = "transitioning";
      commands.push(command);
      trace("command", "emitted", null, {device: "projector", operation: "set_power", power: "standby", attempt: 1});
      state.lastAttempt = Math.max(state.lastAttempt, 1);
      if (config.projectorPowerFallback) state.fallbackUsed = true;
      return;
    }
    const command = commandFor(state, "projector", "power_toggle", {reason: "shutdown-request"});
    state.pending = shutdownRequestPending("projector", command, now.getTime(), toggleTiming);
    state.phase = "transitioning";
    commands.push(command);
    trace("command", "emitted", null, {device: "projector", operation: "shutdown-request", attempt: 1});
    state.lastAttempt = Math.max(state.lastAttempt, 1);
    if (config.projectorPowerFallback) state.fallbackUsed = true;
  }

  function beginDiscovery() {
    state.phase = "discovering";
    if (!state.discovery) state.discovery = {attempt: 1, nextAt: now.getTime() + config.queryTimeoutMs};
    for (const device of DEVICES) {
      if (!state.seen[device] && !state.querying[device]) {
        state.querying[device] = true;
        commands.push(queryFor(state, device));
      }
    }
  }

  // A reading between projectorOffWatts and projectorOnWatts is a lamp warming
  // up or cooling down: re-query at pollMs until it settles, never toggle on it.
  // Either phase may legitimately last up to its own timeout.
  function awaitProjectorPower() {
    state.pending = {
      device: "projector",
      operation: TOGGLE_SETTLE,
      command: queryFor(state, "projector"),
      attempt: 1,
      retryable: false,
      deadlineAt: now.getTime() + Math.max(config.projectorWarmupMs, config.projectorCooldownMs),
      nextAt: now.getTime() + config.pollMs
    };
    state.phase = "transitioning";
    trace("projector", "settling", null, {watts: state.observed.projector?.watts ?? null});
  }

  function markReady() {
    if (state.phase !== "ready") {
      state.phase = "ready";
      state.failure = null;
      events.push(displayEvent("ready", state));
      trace("transition", "ready");
    }
    state.classification = null;
  }

  function reconcile() {
    if (!state.desired) {
      state.phase = allSeen(state) ? "idle" : state.phase;
      return;
    }
    if (state.blockedGeneration === state.desired.generation) {
      state.phase = "failed";
      return;
    }
    if (state.classification === "manual_override") {
      state.phase = "manual_override";
      return;
    }
    if (state.pending) return;
    if (!allSeen(state)) {
      beginDiscovery();
      return;
    }

    const mode = state.desired.mode;
    if (mode === "tv") {
      if (state.observed.tv?.power !== "on") return issueTv("on");
      if (state.observed.projector?.power !== "standby") {
        if (state.observed.projector?.power === "on") return issueProjectorShutdown();
        return awaitProjectorPower();
      }
      if (!screenClosed(state.observed.screen, config)) return issueScreen(false);
      return markReady();
    }

    // Make before break, as TV mode does: the projector warms up and the
    // screen opens while the TV still shows the picture, which goes to
    // standby last. A projector that fails to start leaves the TV on.
    if (mode === "projector") {
      if (state.observed.projector?.power !== "on") {
        if (state.observed.projector?.power === "standby") return issueProjectorStart();
        return awaitProjectorPower();
      }
      if (!screenOpen(state.observed.screen, config)) {
        // A position to go to needs a screen that knows where it is: close it
        // first, which restores a lost position; one still without a
        // position once closed isn't calibrated for positions.
        if (config.screenOpenPosition !== null && state.observed.screen?.position === null) {
          if (!screenClosed(state.observed.screen, config)) return issueScreen(false);
          return fail("screen", "screen_open", "screen-not-calibrated");
        }
        return issueScreen(true);
      }
      if (state.observed.tv?.power !== "standby") return issueTv("standby");
      return markReady();
    }

    if (state.observed.tv?.power !== "standby") return issueTv("standby");
    if (state.observed.projector?.power !== "standby") {
      if (state.observed.projector?.power === "on") return issueProjectorShutdown();
      return awaitProjectorPower();
    }
    if (!screenClosed(state.observed.screen, config)) return issueScreen(false);
    return markReady();
  }

  function acceptObservation(event: Extract<DisplayInputEvent, {kind: "observed"}>) {
    const device = event.device;
    if (!DEVICES.includes(device)) throw new Error("unknown display observation device");
    if (Number.isInteger(event.generation) && state.desired && !answersRequest(state.carried, state.desired.generation, event.generation)) {
      trace("observation", "ignored", "stale-generation", {device, generation: event.generation});
      return;
    }
    // A future time counts as now; a reading older than the stored one (an
    // overlapping poll answering late) is ignored.
    const reportedMs = event.observedAt ? parseObservedAt(event.observedAt) : null;
    const bounded = reportedMs === null ? null : boundObservedAt(event.observedAt!, reportedMs, now.getTime());
    if (bounded?.skewed) {
      trace("observation", "adjusted", "clock-skew", {device, reported: event.observedAt, usedAt: bounded.observedAt});
    }
    const observedAt = bounded ? bounded.observedAt : event.observedAt || iso(now);
    if (isOutOfOrder(parseObservedAt(observedAt) ?? now.getTime(), state.observed[device]?.observedAt, now.getTime())) {
      trace("observation", "ignored", "out-of-order", {device});
      return;
    }
    const source = event.source || "unknown";
    if (device === "tv") {
      if (event.power !== "on" && event.power !== "standby") throw new Error("invalid TV power observation");
      state.observed.tv = {power: event.power, observedAt, source};
    } else if (device === "screen") {
      // A position, or none (a screen that doesn't know it): then only its
      // state says whether it is open or closed.
      const position = event.position === undefined || event.position === null ? null : Number(event.position);
      if (position !== null && (!Number.isFinite(position) || position < 0 || position > 100)) throw new Error("invalid screen position");
      state.observed.screen = {position, state: event.state || "unknown", observedAt, source};
    } else {
      const previous = state.observed.projector?.power || "unknown";
      state.observed.projector = {...projectorReading(event, previous, config), observedAt, source};
    }
    state.seen[device] = true;
    observationAccepted = true;
    state.querying[device] = false;
    trace("observation", "accepted", null, {device});

    if (state.phase === "ready" && !state.pending && state.desired &&
      allSeen(state) && !modeSatisfied(state, config)) {
      state.phase = "manual_override";
      state.classification = "manual_override";
      events.push(displayEvent("manual_override", state, {device}));
      trace("observation", "manual_override", null, {device});
      return;
    }

    if (!state.pending || state.pending.device !== device) return reconcile();
    const warming = holdForWarmup(state.pending, state.observed.projector?.power, now.getTime());
    if (warming !== null) {
      state.pending.nextAt = warming;
      return;
    }
    if (operationSatisfied(state.pending.operation, state.observed, config)) {
      state.pending = null;
      return reconcile();
    }
    if (device === "projector" && needsShutdownConfirm(state.pending, state.observed.projector?.power)) {
      const command = commandFor(state, "projector", "power_toggle", {reason: "shutdown-confirm"});
      commands.push(command);
      state.pending = cooldownPending("projector", command, now.getTime(), toggleTiming);
      trace("command", "emitted", null, {device: "projector", operation: "shutdown-confirm", attempt: 1});
      state.lastAttempt = Math.max(state.lastAttempt, 1);
      if (config.projectorPowerFallback) state.fallbackUsed = true;
    }
  }

  // A device that hasn't reported by the query timeout is asked again, up to
  // maxAttempts in all; then the request fails naming it, rather than
  // waiting in discovering for a reading that may never come.
  function discoveryDue(event: Extract<DisplayInputEvent, {kind: "tick"}>): boolean {
    const discovery = state.discovery;
    if (!discovery || now.getTime() < discovery.nextAt) return false;
    if (Number.isInteger(event.generation) && state.desired && event.generation !== state.desired.generation) return false;
    const unseen = DEVICES.filter((device) => !state.seen[device]);
    if (unseen.length === 0) {
      delete state.discovery;
      return false;
    }
    if (discovery.attempt < config.maxAttempts) {
      discovery.attempt += 1;
      discovery.nextAt = now.getTime() + config.queryTimeoutMs;
      for (const device of unseen) commands.push({...queryFor(state, device), attempt: discovery.attempt});
      trace("discovery", "retried", "no-reading", {devices: unseen, attempt: discovery.attempt});
      return false;
    }
    if (state.desired) {
      fail(unseen[0]!, "discovery", "no-reading");
    } else {
      delete state.discovery;
      trace("discovery", "unanswered", "no-reading", {devices: unseen});
    }
    return true;
  }

  function handleTick(event: Extract<DisplayInputEvent, {kind: "tick"}>) {
    if (discoveryDue(event)) return;
    const pending = state.pending;
    if (!pending) return reconcile();
    if (Number.isInteger(event.generation) && state.desired && event.generation !== state.desired.generation) {
      trace("timer", "ignored", "stale-generation", {generation: event.generation});
      return;
    }
    if (now.getTime() < pending.nextAt) return;

    if (pending.operation === TOGGLE_SHUTDOWN_OBSERVE) {
      commands.push(queryFor(state, "projector"));
      beginShutdownConfirm(pending, now.getTime(), toggleTiming);
      trace("command", "emitted", null, {device: "projector", operation: "query-before-confirm", attempt: 1});
      return;
    }

    if (now.getTime() >= pending.deadlineAt) {
      // A projector step kept from an older request (see the intent) that
      // never confirmed isn't the newer request's failure: its goal may
      // already be met. Drop it, read the projector afresh, and let the
      // newer request act on what it reports; its own steps fail it, under
      // its own generation, if the projector really is stuck.
      if (state.desired && pending.command.generation !== state.desired.generation) {
        state.pending = null;
        state.seen.projector = false;
        state.querying.projector = true;
        commands.push(queryFor(state, "projector"));
        trace("transition", "dropped", "superseded-operation-unconfirmed", {
          device: pending.device,
          operation: pending.operation,
          generation: pending.command.generation
        });
        return;
      }
      if (pending.retryable && pending.attempt < config.maxAttempts) {
        retry(pending, null);
        return;
      }
      return fail(
        pending.device,
        pending.operation,
        pending.operation === TOGGLE_SETTLE ? "projector-power-unsettled" : "confirmation-timeout"
      );
    }

    commands.push(queryFor(state, pending.device));
    pending.nextAt = Math.min(pending.deadlineAt, now.getTime() + config.pollMs);
    trace("command", "emitted", null, {device: pending.device, operation: "confirmation-query"});
  }

  if (!event || typeof event.kind !== "string") throw new Error("msg.display.kind is required");

  // A refresh with the activity's wanted values, reaching a node with
  // nothing desired (it started with nothing saved): adopt them, and
  // rediscover below as at startup (see adopted-request.ts).
  let replacedRequest = false;
  const adoptable = event.kind === "refresh" ? adoptableRefresh(event, state) : null;
  // The same wanted values as the work in hand: carry on under the new
  // request rather than adopting it read-only (see carryOn).
  const carried = event.kind === "refresh" && carryOn(state, adoptable, event.mode === state.desired?.mode,
    state.classification === "manual_override" || state.phase === "failed" || state.blockedGeneration === state.desired?.generation);
  if (carried) trace("refresh", "continued", "same-request", {generation: state.generation});
  const adopted = !carried && adoptable !== null && event.kind === "refresh" && typeof event.mode === "string" && Object.hasOwn(MODES, event.mode);
  if (adopted) {
    const reason = adoptionReason(state.desired);
    // Replacing a request the theatre already counts as ready, it answers
    // from its reading, not with an interim state the theatre would take as
    // drift.
    replacedRequest = reason === "newer-generation";
    // A request it replaces takes its classification and failure with it.
    state.failure = null;
    state.blockedGeneration = null;
    state.classification = null;
    state.lastAttempt = 0;
    state.fallbackUsed = false;
    state.desired = {...adoptable, mode: event.mode as DisplayMode};
    state.generation = adoptable.generation;
    state.adoptedGeneration = adoptable.generation;
    trace("refresh", "adopted", reason, {mode: event.mode, generation: adoptable.generation});
  }

  if (event.kind === "startup" || adopted) {
    // A projector power operation in flight cannot be repeated safely (a
    // second toggle can switch a warming lamp off), so it survives startup
    // and is only re-observed; everything else is rediscovered.
    const inFlight = state.pending && !state.pending.retryable ? state.pending : null;
    state.pending = null;
    state.seen = {tv: false, screen: false, projector: false};
    state.querying = {tv: false, screen: false, projector: false};
    delete state.discovery;
    beginDiscovery();
    if (inFlight) {
      const deadlineAt = Math.max(inFlight.deadlineAt, now.getTime() + config.queryTimeoutMs);
      state.pending = {...inFlight, deadlineAt, nextAt: Math.min(deadlineAt, now.getTime() + config.pollMs)};
      state.phase = "transitioning";
    }
    trace("startup", "querying", inFlight ? "projector-operation-kept" : null);
  } else if (event.kind === "intent") {
    if (!Object.hasOwn(MODES, event.mode)) throw new Error("display mode must be off, tv or projector");
    if (typeof event.requestId !== "string" || !event.requestId) throw new Error("display requestId is required");
    if (!Number.isInteger(event.generation) || event.generation < 1) throw new Error("display generation must be a positive integer");

    if (event.generation < state.generation) {
      events.push(displayEvent("rejected", state, {reason: "stale-generation"}));
      trace("intent", "rejected", "stale-generation");
    } else if (event.generation === state.generation && state.desired) {
      const same = state.desired.requestId === event.requestId && state.desired.mode === event.mode;
      if (!same) {
        events.push(displayEvent("rejected", state, {reason: "request-conflict"}));
        trace("intent", "rejected", "request-conflict");
      }
    } else {
      if (state.desired && state.phase !== "ready") {
        events.push(displayEvent("superseded", state, {supersededBy: event.requestId}));
      }
      state.desired = {requestId: event.requestId, generation: event.generation, mode: event.mode};
      state.generation = event.generation;
      state.failure = null;
      state.classification = null;
      state.lastAttempt = 0;
      state.fallbackUsed = false;
      state.blockedGeneration = null;
      // As at startup, a projector power operation in flight (a warm-up, a
      // shutdown or a cool-down) carries on under the new request: a toggle
      // now could switch a warming lamp off or a cooling one back on. The
      // new request's steps follow once it settles.
      state.pending = state.pending && !state.pending.retryable ? state.pending : null;
      state.seen = {tv: false, screen: false, projector: false};
      state.querying = {tv: false, screen: false, projector: false};
      delete state.discovery;
      beginDiscovery();
      trace("intent", "accepted", null, {mode: event.mode});
    }
  } else if (event.kind === "observed") {
    acceptObservation(event);
  } else if (event.kind === "transport_failed") {
    if (Number.isInteger(event.generation) && state.desired && !answersRequest(state.carried, state.desired.generation, event.generation)) {
      trace("transport", "ignored", "stale-generation", {device: event.device});
    } else if (state.querying[event.device]) {
      state.querying[event.device] = false;
      fail(event.device, event.operation, event.reason || "transport-failed");
    } else if (state.pending && state.pending.device === event.device &&
      state.pending.command.operation === event.operation) {
      if (state.pending.retryable && state.pending.attempt < config.maxAttempts) {
        retry(state.pending, event.reason || "transport-failed");
      } else {
        fail(event.device, state.pending.operation, event.reason || "transport-failed");
      }
    } else {
      trace("transport", "ignored", "confirmation-query-failed", {device: event.device});
    }
  } else if (event.kind === "tick") {
    handleTick(event);
  } else if (event.kind === "refresh") {
    // Re-confirm a settled display from fresh readings; its target state
    // follows them. These queries are not discovery, so a failed one is
    // ignored rather than failing the request. The theatre's recovery probe
    // reads every device the same way, and is answered below.
    if (!state.desired && isProbe(event)) {
      state.probeAt = now.toISOString();
      for (const device of DEVICES) commands.push(queryFor(state, device));
      trace("probe", "querying");
    } else if (state.desired && state.phase === "ready" && !state.pending) {
      for (const device of DEVICES) commands.push(queryFor(state, device));
      trace("refresh", "querying");
    } else {
      trace("refresh", "reported", null, {phase: state.phase});
    }
  } else {
    throw new Error("unknown display event kind");
  }

  // The theatre activity controller's view of this target. A settled display
  // reports ready only with a reading taken in this event, stamped with the
  // oldest of the device readings every mode relies on, so it is only as
  // fresh as its least recent confirmation.
  // An adopted request only reads the device (see adopted-request.ts): a
  // power, toggle or screen command means the display isn't as wanted.
  // Discovery is over once every device has reported.
  if (allSeen(state)) delete state.discovery;

  const held = readsOnly(state, commands, (command) => command.operation.startsWith("query"));
  if (held.mismatch) {
    commands.splice(0, commands.length, ...held.commands);
    state.pending = null;
    state.classification = "manual_override";
    state.phase = "manual_override";
    events.push(displayEvent("manual_override", state, {reason: ADOPTED_MISMATCH}));
    trace("command", "withheld", ADOPTED_MISMATCH);
  }

  if (state.desired && !replacedRequest) {
    const readings = DEVICES.map((device) => parseObservedAt(state.observed[device]?.observedAt));
    const confirmedMs = readings.every((ms): ms is number => ms !== null) ? Math.min(...readings) : null;
    const status = state.phase === "manual_override"
      ? "transitioning"
      : asTargetStatus(state.phase, "confirming");
    if (!(status === "ready" && previousPhase === "ready" && !observationAccepted)) {
      const theatre: DisplayTargetState = targetStateEvent({
        target: "display",
        requestId: state.desired.requestId,
        generation: state.desired.generation,
        status,
        observedAt: status === "ready" && confirmedMs !== null ? new Date(confirmedMs).toISOString() : now.toISOString(),
        details: {
          mode: state.desired.mode,
          observed: {
            tv: state.observed.tv?.power ?? null,
            screen: state.observed.screen?.position ?? null,
            projector: state.observed.projector?.power ?? null
          },
          recovery: {mode: state.phase === "ready" ? state.desired.mode : null},
          metrics: {
            attempts: state.lastAttempt,
            retries: Math.max(0, state.lastAttempt - 1),
            fallbackUsed: state.fallbackUsed
          }
        },
        classification: state.classification,
        failure: state.failure
      });
      targetStates.push({theatre});
    }
  }

  events.unshift(displayEvent("state", state, {
    phase: state.phase,
    observed: state.observed,
    failure: state.failure,
    classification: state.classification,
    metrics: {
      attempts: state.lastAttempt,
      retries: Math.max(0, state.lastAttempt - 1),
      fallbackUsed: state.fallbackUsed
    }
  }));
  if (!state.desired && state.probeAt) {
    // Every device read since the probe: the one mode they show, by the
    // modes' own definitions, or none.
    const since = Date.parse(state.probeAt);
    if (DEVICES.every((device) => state.observed[device] && Date.parse(state.observed[device]!.observedAt) >= since)) {
      const shown = (Object.keys(MODES) as DisplayMode[]).filter((mode) => modeShown(mode, state.observed, config));
      const values = {mode: shown.length === 1 ? shown[0] : null};
      observations.push(targetObservation("display", now.toISOString(), values));
      state.probeAt = null;
      trace("probe", "answered", null, values);
    }
  }

  return {state, commands, events, targetStates, observations, traces, status: statusFor(state)};
}
