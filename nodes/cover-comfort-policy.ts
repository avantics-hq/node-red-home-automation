"use strict";

// The cover comfort policy node: one cover's comfort, by the decisions in
// lib/cover-comfort.ts. It reads the cover controller's state output and its
// own messages (temperatures, the window, enable), follows the sun at a home
// location and a house schedule's times, and asks the cover controller to
// move only when its target changes. Until switched from a dry run it asks
// nothing, and says what it would do.

import {inUnit} from "../lib/readings";
import type {Node, NodeDef, NodeInitializer} from "node-red";
import {
  COMFORT_DEFAULTS,
  transitionComfort,
  type ComfortConfig,
  type ComfortEvent,
  type ComfortResult,
  type ComfortState
} from "../lib/cover-comfort";
import {
  comfortEnabledTopic,
  comfortInbound,
  comfortRetainedTopics,
  comfortStartingOutputs,
  comfortStateOutputs,
  comfortStoppingOutputs,
  type ComfortPublishingConfig
} from "../lib/cover-comfort-publishing";
import {resolveSchedule} from "../lib/circadian-schedule";
import {ID_SCHEMES, discoveryPrefixSetting} from "../lib/ha-discovery";
import {publishingChoice} from "../lib/home-assistant-setting";
import {publishesState} from "../lib/publishing-node";
import {booleanSetting, numberSetting, optionalChoiceSetting, textSetting} from "../lib/settings";
import {areaId, publishingArea} from "../lib/topic-names";
import {guarded, invalidConfig, objectField, onInput, optionalArea, runReducer, whenFlowsStarted, type InputMessage, type Send} from "./adapter";
import type {HomeLocation} from "./home-location";
import {contactReading} from "../lib/contact";
import {inputNotice} from "./input-notice";
import {brokerSetting, publishingSide} from "./publishing-side";
import {referencedSchedule} from "./shared-schedule";
import {topicRoot} from "./topic-root";

interface CoverComfortConfig extends NodeDef {
  area?: string;
  // The cover's name in its area, for its topics.
  coverName?: string;
  location?: string;
  houseSchedule?: string | null;
  wakeTime?: string;
  bedTime?: string;
  facing?: number | string;
  minElevation?: number | string;
  comfortLow?: number | string;
  comfortHigh?: number | string;
  positions?: boolean | string;
  shadePosition?: number | string;
  nightPosition?: number | string;
  safePosition?: number | string;
  hasContact?: boolean | string;
  dwellMinutes?: number | string;
  dailyCap?: number | string;
  // "dry-run" (a new node's) or "on".
  mode?: string;
  homeAssistant?: string | null;
  broker?: string;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

// How often it decides with nothing new: the sun moves, readings go stale.
const TICK_MS = 5 * 60_000;

const position = (value: unknown, label: string, fallback: number) => {
  const number = numberSetting(value, label, fallback);
  if (number < 0 || number > 100) throw new Error(`${label} must be 0 to 100`);
  return number;
};

// The policy's settings, from the node's; anything out of range names itself.
function comfortSettings(config: CoverComfortConfig, source: string, place: ComfortConfig["place"], schedule: {wakeTime: string; bedTime: string}): ComfortConfig {
  const facing = numberSetting(config.facing, "facing", Number.NaN);
  if (!Number.isFinite(facing) || facing < 0 || facing >= 360) throw new Error("facing must be a compass bearing from 0 to 359 degrees");
  const comfortLow = numberSetting(config.comfortLow, "comfort low", COMFORT_DEFAULTS.comfortLow);
  const comfortHigh = numberSetting(config.comfortHigh, "comfort high", COMFORT_DEFAULTS.comfortHigh);
  if (comfortHigh <= comfortLow) throw new Error("comfort high must be above comfort low");
  const minElevation = numberSetting(config.minElevation, "minimum sun elevation", COMFORT_DEFAULTS.minElevation);
  if (minElevation < 0 || minElevation >= 90) throw new Error("minimum sun elevation must be 0 to 89 degrees");
  const dwellMinutes = numberSetting(config.dwellMinutes, "minimum time between moves", COMFORT_DEFAULTS.dwellMs / 60_000);
  const dailyCap = numberSetting(config.dailyCap, "moves a day", COMFORT_DEFAULTS.dailyCap);
  if (dwellMinutes < 0) throw new Error("minimum time between moves must be 0 or more minutes");
  if (!Number.isInteger(dailyCap) || dailyCap < 1) throw new Error("moves a day must be a whole number from 1");
  const mode = textSetting(config.mode, "mode", "dry-run");
  if (mode !== "dry-run" && mode !== "on") throw new Error("mode must be dry-run or on");
  return {
    ...COMFORT_DEFAULTS,
    source,
    place,
    facing,
    minElevation,
    comfortLow,
    comfortHigh,
    positions: booleanSetting(config.positions, "positions", true),
    shadePosition: position(config.shadePosition, "shade position", COMFORT_DEFAULTS.shadePosition),
    nightPosition: position(config.nightPosition, "night position", COMFORT_DEFAULTS.nightPosition),
    safePosition: position(config.safePosition, "safe position", COMFORT_DEFAULTS.safePosition),
    hasContact: booleanSetting(config.hasContact, "window contact", true),
    dwellMs: dwellMinutes * 60_000,
    dailyCap,
    wakeTime: schedule.wakeTime,
    bedTime: schedule.bedTime,
    dryRun: mode === "dry-run"
  };
}

const registerCoverComfortPolicy: NodeInitializer = (RED) => {
  function HomeCoverComfortPolicy(this: Node, config: CoverComfortConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    const source = `comfort:${node.id}`;
    let settings: ComfortConfig;
    let publishing: ComfortPublishingConfig;
    let house: ReturnType<typeof referencedSchedule>["schedule"];
    let broker: ReturnType<typeof brokerSetting>;
    const area = optionalArea(config);
    try {
      const location = typeof config.location === "string" && config.location
        ? RED.nodes.getNode(config.location) as (Node & Partial<HomeLocation>) | null : null;
      if (typeof location?.place !== "function") throw new Error("choose its Location: a home location configuration node");
      const referenced = referencedSchedule(RED, config.houseSchedule);
      if (referenced.missing) throw new Error("its Schedule isn't in the flows: choose a house schedule, or none for its own times");
      house = referenced.schedule;
      const own = resolveSchedule(config.wakeTime, config.bedTime);
      settings = comfortSettings(config, source, location.place(), house ? house.schedule() : own);
      const publish = publishingChoice(config);
      // Needed only to publish (below).
      const name = typeof config.coverName === "string" ? config.coverName.trim() : "";
      if (publish.needsArea) {
        publishingArea(area, true);
        if (!areaId(name)) throw new Error("cover name is required to publish: it names its topics");
      }
      broker = brokerSetting(RED, config.broker, publish.publishState);
      publishing = {
        topicRoot: topicRoot(RED),
        area,
        name,
        publishState: publish.publishState,
        discovery: publish.discovery,
        discoveryPrefix: discoveryPrefixSetting(config.discoveryPrefix),
        nodeId: node.id,
        idScheme: optionalChoiceSetting(config.idScheme, "ID scheme", ID_SCHEMES) ?? "node"
      };
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area, component: "cover-comfort-policy"};
    const tell = inputNotice(node, trace);
    let timer: ReturnType<typeof setInterval> | undefined;

    const saved = () => node.context().get("state") as Partial<ComfortState> | undefined;
    const published = (state: Partial<ComfortState> | undefined, reason: string) => ({enabled: state?.enabled ?? true, reason});
    let lastPublished = "";
    // The reason its announcements publish: its latest evaluation's, once it
    // has one; a connect or Home Assistant's return after it never puts
    // "starting" back (#319).
    const reasonNow = () => lastPublished ? lastPublished.split("|").slice(1).join("|") : "starting";

    const lifecycle = publishingSide(RED, node, broker, {
      retainedTopics: () => comfortRetainedTopics(publishing),
      possible: {owner: publishing, topics: () => publishesState(publishing) ? comfortRetainedTopics({...publishing, publishState: true, discovery: true}) : []},
      starting: () => comfortStartingOutputs(publishing, published(saved(), reasonNow())),
      stopping: () => comfortStoppingOutputs(publishing),
      startupMessage: {source: "startup"},
      statusTopic: publishing.discovery ? publishing.discoveryPrefix + "/status" : null,
      // Its decisions run on its own timer, never on MQTT: a connect only
      // announces.
      reconnect: "announce",
      connect: "announce",
      wiredForm: 'msg.source = "enabled" with msg.payload true or false',
      setTopics: publishesState(publishing) ? [comfortEnabledTopic(publishing, "set")] : []
    }, trace, (msg, send) => handle(msg, send));

    // What it is doing and why, on its status and as Home Assistant's reason.
    function explain(result: ComfortResult): string {
      return (result.dryRun && !result.reason.startsWith("dry run") ? "dry run · " : "") + result.reason +
        (result.held === "dwell" ? " · waiting: moved recently" : "");
    }

    function updateStatus(result: ComfortResult) {
      const fill = result.rule === "off" || result.rule === "warming-up" ? "grey" : result.rule === "person" ? "yellow"
        : result.rule === "window" ? "blue" : "green";
      const shape = result.dryRun || result.rule === "warming-up" ? "ring" : "dot";
      node.status({fill, shape, text: explain(result)});
    }

    function process(event: ComfortEvent, send: Send) {
      const result = runReducer(node, trace, (state: Partial<ComfortState> | undefined, now) => {
        const decided = transitionComfort(state, event, settings, now.getTime());
        const traces = decided.request
          ? [{event: event.kind, outcome: decided.dryRun ? "would-request" : "requested", reason: decided.rule, details: {position: decided.request.position}}]
          : [];
        return {...decided, traces};
      });
      if (result.request && !result.dryRun) {
        // The cover controller's request: an automatic target, which waits
        // while a person's move holds the cover; it numbers the request.
        send([{payload: result.request.position, respectManual: true, source, comfort: {rule: result.rule, reason: result.reason}}]);
      }
      const reason = explain(result);
      const now = `${result.state.enabled}|${reason}`;
      if (now !== lastPublished) {
        lastPublished = now;
        lifecycle.publish(send, comfortStateOutputs(publishing, published(result.state, reason)));
      }
      updateStatus(result);
      return result;
    }

    function handle(msg: InputMessage, send: Send) {
      if (msg.source === "startup") {
        lifecycle.startup(send, comfortStartingOutputs(publishing, published(saved(), reasonNow())));
        process({kind: "tick"}, send);
        return;
      }
      // The cover controller's state output: its current request, the cover's
      // position, and a person's move it latched.
      const theatre = objectField<{kind?: unknown; target?: unknown; requestId?: unknown; classification?: unknown; details?: Record<string, unknown>}>(msg, "theatre");
      // Its answers to requests on the same output: the target state says what comfort needs.
      if (theatre?.kind === "answer") return;
      if (theatre?.kind === "target_state" && theatre.target === "cover") {
        const details = theatre.details ?? {};
        const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
        process({
          kind: "cover",
          requestId: typeof theatre.requestId === "string" ? theatre.requestId : null,
          source: typeof details.source === "string" ? details.source : null,
          position: number(details.position),
          observedPosition: number(details.observedPosition),
          manual: theatre.classification === "manual_override"
        }, send);
        return;
      }
      // Home Assistant's switch, through its Broker.
      const inbound = comfortInbound(msg, publishing);
      if (inbound) {
        if (inbound.enabled !== null) process({kind: "enable", enabled: inbound.enabled}, send);
        // Its refusals are shown, never dropped (#331).
        else runReducer(node, trace, (state: unknown) => ({state, traces: inbound.traces}));
        return;
      }
      const kind = typeof msg.source === "string" ? msg.source : "";
      if (kind === "room-temperature" || kind === "outdoor-temperature") {
        const value = typeof msg.payload === "number" ? msg.payload : typeof msg.payload === "string" && msg.payload.trim() !== "" ? Number(msg.payload) : Number.NaN;
        if (!Number.isFinite(value)) {
          tell(`${kind}-not-a-number`, `${kind} must be a number of °C in msg.payload, not ${JSON.stringify(msg.payload)}`, `${kind} not a number`);
          return;
        }
        // Its unit, as the readings contract names it (#371): none is °C,
        // fahrenheit is converted, anything else is refused, not misread.
        // compat: cover-comfort-unit-labels
        const unit = msg.unit === "°C" ? "celsius" : msg.unit === "°F" ? "fahrenheit" : msg.unit;
        const celsius = inUnit(value, unit, "celsius");
        if (celsius === null) {
          tell(`${kind}-wrong-unit`, `${kind} must be in celsius or fahrenheit (msg.unit "celsius" or "fahrenheit", or none for °C), not ${JSON.stringify(msg.unit)}`,
            `${kind} unit not a temperature's`);
          return;
        }
        process({kind: "temperature", scope: kind === "room-temperature" ? "room" : "outdoor", celsius}, send);
        return;
      }
      // A window contact: "window" from a flow, or "contact" from a
      // zigbee2mqtt sensor's contact output.
      if (kind === "window" || kind === "contact") {
        const state = contactReading(msg.payload);
        if (state === null) {
          tell("window-unreadable", `window must be "open", "closed", "unavailable", true or false in msg.payload, not ${JSON.stringify(msg.payload)}`,
            "window reading not understood");
          return;
        }
        process({kind: "contact", state}, send);
        return;
      }
      if (kind === "enabled") {
        if (typeof msg.payload !== "boolean") {
          tell("enabled-not-boolean", `enabled must be true or false in msg.payload, not ${JSON.stringify(msg.payload)}`, "enabled not true or false");
          return;
        }
        process({kind: "enable", enabled: msg.payload}, send);
        return;
      }
      tell("unknown-input", "not a cover comfort input: send the cover controller's state output, or msg.source " +
        '"room-temperature", "outdoor-temperature", "window" (or "contact") or "enabled" with msg.payload', "input not understood", {source: kind || null});
    }

    onInput(node, (msg, send) => {
      lifecycle.input(msg, send, handle);
    });

    // Its decisions run as the flows start and on its own timer, never
    // waiting on MQTT; the house's times as they change.
    whenFlowsStarted(RED, node, guarded(node, () => {
      const send = node.send.bind(node);
      // A new start: a saved state's readings are from before it (#313).
      process({kind: "start"}, send);
      if (house) process({kind: "schedule", ...house.schedule()}, send);
      process({kind: "tick"}, send);
      timer = setInterval(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), TICK_MS);
    }));
    if (house) {
      node.on("close", house.subscribe(guarded(node, () => process({kind: "schedule", ...house!.schedule()}, node.send.bind(node)))));
    }
    node.on("close", (_removed: boolean, done: () => void) => {
      clearInterval(timer);
      done();
    });
  }

  RED.nodes.registerType("home-cover-comfort-policy", HomeCoverComfortPolicy);
};

export = registerCoverComfortPolicy;
