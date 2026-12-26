"use strict";

// The heating and hot water nodes' shared wiring: each follows one channel
// of a zigbee2mqtt heating node (msg.heating), passes its readings on, shows
// them on its status, and, with a Broker, gives Home Assistant when it last
// reported and whether its reporting is a problem: offline, or no report
// for longer than its Stale after setting, checked on its own timer, so
// silence shows without another message. Its Home Assistant controls
// (lib/heating-controls.ts) become requests on its second output, for the
// zigbee2mqtt heating node, which alone writes to the receiver; their
// results come back with its readings. Each node says only what differs
// (heating.ts, hot-water.ts).

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {ID_SCHEMES, discoveryPrefixSetting} from "../lib/ha-discovery";
import {
  heatingRetainedTopics,
  heatingStartingOutputs,
  heatingStateOutputs,
  cylinderFields,
  cylinderInput,
  cylinderFiguresFromReading,
  figuresFromReading,
  roomFields,
  transitionRoomReading,
  heatingShownChanged,
  heatingStoppingOutputs,
  transitionCylinder,
  shownRecheckAt,
  shownReport,
  transitionChannelReport,
  type ChannelReport,
  type ShownReport,
  type HeatingInput,
  type HeatingPublishingConfig
} from "../lib/heating-reporting";
import {publishingChoice} from "../lib/home-assistant-setting";
import {boostInHand, boostSetTopic, commandFromResult, commandStatus, controlAsk, controlSetTopics, ownRequest, refusedControl, removedControlTopics, restoreCommand} from "../lib/heating-controls";
import {heatTargetSetting, heatTo, overrideNotKept, targetChange, targetStatus, type Override} from "../lib/heating-target";
import {FROST_ROOM_MAX_AGE_MS, asked, dryRunSetting, frostBelowSetting, frostStep, frostTemperature, hygienePolicySetting, hygieneStep, policyTraces, restorePolicy,
  type HygieneSettings, type PolicyState} from "../lib/heating-policies";
import type {TraceEntry} from "../lib/bounded-trace";
import {SETPOINT_NOT_KEPT, type HeatingAsk, type HeatingChannel, type HeatingResult} from "../lib/heating-requests";
import {publishesDiscovery, publishesState} from "../lib/publishing-node";
import {retainedClears} from "../lib/retained-topics";
import {optionalChoiceSetting} from "../lib/settings";
import {publishingArea} from "../lib/topic-names";
import {formatClock} from "../lib/wall-clock";
import {invalidConfig, objectField, onInput, runReducer, type InputMessage, type Send} from "./adapter";
import {deadlineTimer} from "./deadline-timer";
import {roomInput, roomNow} from "../lib/room-temperature";
import {readyAtSetting} from "../lib/hot-water-ready";
import {hygieneAtSetting, frozenAfterSetting} from "../lib/heating-figures";
import {inputNotice} from "./input-notice";
import {brokerSetting, publishingSide} from "./publishing-side";
import {topicRoot} from "./topic-root";

export interface ChannelNodeSpec {
  type: string;
  channel: HeatingChannel;
  // Its name in topics and its Home Assistant device's label.
  name: HeatingPublishingConfig["name"];
  label: string;
  // The reading's fields it keeps and passes on.
  fields: readonly string[];
  // Its status for a reading (offline and waiting are shared).
  status(reading: Record<string, unknown>): string;
  // Takes a cylinder temperature from a probe on its input too (hot water).
  cylinder?: boolean;
  // Watches whether its room temperature is frozen (heating).
  watchTemperature?: boolean;
}

interface ChannelNodeConfig extends NodeDef {
  // °C at which the cylinder is ready (hot water); missing: 50.
  readyAtC?: string | number;
  // Hours an unchanged room temperature, while reporting, counts as frozen (heating); empty: off.
  frozenAfterHours?: string | number;
  // °C the cylinder must reach for a hygiene heat (hot water); empty: off.
  hygieneAtC?: string | number;
  // Minutes without a report before reporting is a problem; 0: never.
  staleMinutes?: string | number;
  // The hygiene policy (hot water): days between hygiene heats and its
  // window, HH:MM; all empty: off.
  hygieneEveryDays?: string | number;
  hygieneWindowStart?: string;
  hygieneWindowEnd?: string;
  // Heat target, °C (heating): what Heat and Boost heat to with no current target; missing: 20.5.
  heatTargetC?: string | number;
  // The frost policy (heating), °C; empty: off.
  frostBelowC?: string | number;
  // compat: lasting-defaults
  // A policy sends nothing in dry run; missing (a node saved before it existed): on, and stays so.
  dryRun?: boolean | string;
  area?: string;
  homeAssistant?: string | null;
  broker?: string;
  discoveryPrefix?: string;
  idScheme?: string | null;
}

// The default Stale after: three times Zigbee2MQTT's own availability
// timeout for a mains device (10 minutes), so a receiver reporting at about
// that rate can miss two reports without raising it; a few minutes would
// be raised falsely by a receiver that goes several minutes between reports.
export const STALE_MINUTES_DEFAULT = 30;

// compat: lasting-defaults
// A node saved before the setting existed, or with it left empty, reads as
// the default.
export function staleMinutesSetting(value: unknown): number {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return STALE_MINUTES_DEFAULT;
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 0) throw new Error("Stale after must be a number of minutes, 0 or more (0: never stale)");
  return minutes;
}

const clock = (iso: string) => {
  const at = new Date(iso);
  return formatClock(at.getHours() * 60 + at.getMinutes());
};

export function channelNode(spec: ChannelNodeSpec): NodeInitializer {
  return (RED) => {
    function ChannelNode(this: Node, config: ChannelNodeConfig) {
      RED.nodes.createNode(this, config);
      const node = this;
      let publishing: HeatingPublishingConfig;
      let broker: ReturnType<typeof brokerSetting>;
      let staleMs: number;
      let readyAtC: number | undefined;
      let frozenAfterMs: number | null = null;
      let hygieneC: number | null = null;
      let hygienePolicy: HygieneSettings | null = null;
      let frostBelowC: number | null = null;
      let heatTargetC: number | null = null;
      const dryRun = dryRunSetting(config.dryRun);
      const area = typeof config.area === "string" ? config.area.trim() : "";
      try {
        staleMs = staleMinutesSetting(config.staleMinutes) * 60_000;
        // When the cylinder counts as ready: the hot water node only.
        readyAtC = spec.cylinder ? readyAtSetting(config.readyAtC) ?? undefined : undefined;
        // No default: empty is off (the heating node only).
        const hours = spec.watchTemperature ? frozenAfterSetting(config.frozenAfterHours) : null;
        frozenAfterMs = hours === null ? null : hours * 3_600_000;
        // No default: empty is off (the hot water node only).
        hygieneC = spec.cylinder ? hygieneAtSetting(config.hygieneAtC) : null;
        // The policies: off while their settings are empty.
        hygienePolicy = spec.cylinder ? hygienePolicySetting({everyDays: config.hygieneEveryDays, start: config.hygieneWindowStart, end: config.hygieneWindowEnd}, hygieneC) : null;
        frostBelowC = spec.watchTemperature ? frostBelowSetting(config.frostBelowC) : null;
        // Heat target (the heating node only: the hot water's setpoint is fixed by the receiver).
        heatTargetC = spec.watchTemperature ? heatTargetSetting(config.heatTargetC) : null;
        const publish = publishingChoice(config);
        if (publish.needsArea) publishingArea(area, true);
        broker = brokerSetting(RED, config.broker, publish.publishState);
        publishing = {
          topicRoot: topicRoot(RED),
          area,
          name: spec.name,
          label: spec.label,
          cylinder: spec.cylinder === true,
          frozen: spec.watchTemperature === true,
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
      const trace = {area, component: spec.name};
      const tell = inputNotice(node, trace);
      const saved = () => (node.context().get("state") as Partial<ChannelReport> | undefined) ?? {};
      const asReport = (state: Partial<ChannelReport>): ChannelReport => ({reading: state.reading ?? null, online: state.online ?? null,
        lastReportedAt: state.lastReportedAt ?? null, cylinder: state.cylinder ?? null, ...(state.ready ? {ready: state.ready} : {}),
        ...(state.temperatureWatch ? {temperatureWatch: state.temperatureWatch} : {}), ...(state.runtime ? {runtime: state.runtime} : {}),
        ...(state.warmup ? {warmup: state.warmup} : {}), ...(state.room !== undefined ? {room: state.room} : {}),
        ...(state.warmupRoom ? {warmupRoom: state.warmupRoom} : {}), ...(state.scheduled !== undefined ? {scheduled: state.scheduled} : {}),
        ...(state.hygieneLastAt !== undefined ? {hygieneLastAt: state.hygieneLastAt} : {}), ...(state.cooling ? {cooling: state.cooling} : {}),
        ...(state.cylinderDay !== undefined ? {cylinderDay: state.cylinderDay} : {}), ...(state.command !== undefined ? {command: state.command} : {}),
        ...(state.refused !== undefined ? {refused: state.refused} : {}), ...(state.week !== undefined ? {week: state.week} : {}),
        ...(state.hygienePolicy ? {hygienePolicy: state.hygienePolicy} : {}), ...(state.frostPolicy ? {frostPolicy: state.frostPolicy} : {}),
        ...(state.override ? {override: state.override} : {})});
      // Its report as of now: what the status and Home Assistant show.
      const shownNow = (report: ChannelReport = asReport(saved())) => shownReport(report, Date.now(), staleMs, readyAtC, frozenAfterMs);

      // Its two entities, through its Broker: announced on each connect from its context.
      const lifecycle = publishingSide(RED, node, broker, {
        retainedTopics: () => heatingRetainedTopics(publishing),
        possible: {owner: publishing, topics: () => publishesState(publishing) ? heatingRetainedTopics({...publishing, publishState: true, discovery: true}) : []},
        // With discovery, the heating's old Boost buttons are cleared as it starts, under either ID scheme.
        starting: () => [...heatingStartingOutputs(publishing, shownNow()), ...(publishesDiscovery(publishing) ? retainedClears(removedControlTopics(publishing)) : [])],
        stopping: () => heatingStoppingOutputs(publishing),
        startupMessage: {source: "startup"},
        statusTopic: publishing.discovery ? publishing.discoveryPrefix + "/status" : null,
        reconnect: "announce",
        connect: "announce",
        wiredForm: "msg.heating, from a zigbee2mqtt heating node",
        // Its controls' set topics: requests, never written to the receiver from here.
        setTopics: publishesState(publishing) ? controlSetTopics(publishing) : []
      }, trace, (msg, send) => handle(msg, send));

      function show(report: ShownReport) {
        const reported = report.lastReportedAt ? ` · reported ${clock(report.lastReportedAt)}` : "";
        // The cylinder's own temperature, and when it was read: an old time is a stale reading.
        const cylinder = !report.cylinder ? ""
          : report.cylinder.available ? `cylinder ${report.cylinder.temperatureC}°C at ${clock(report.cylinder.observedAt)}`
          : `cylinder unavailable since ${clock(report.cylinder.observedAt)}`;
        // An estimate, so "~": ready, ready in ~25 min, or ready at ~07:40.
        const readiness = report.readiness?.state === "ready" ? "ready"
          : report.readiness?.state === "heating"
            ? (report.readiness.minutes < 60 ? `ready in ~${report.readiness.minutes} min` : `ready at ~${clock(report.readiness.readyAt)}`)
            : "";
        // The independent room temperature, when current: labelled, so it isn't taken for the receiver's.
        const room = report.rates.roomTemperatureC !== null && report.room ? `room ${report.rates.roomTemperatureC}°C at ${clock(report.room.observedAt)}` : "";
        const frozen = report.temperatureFrozen === true ? "room temperature frozen" : "";
        // What the receiver's schedule says, as its device node sent it.
        // The heating's target and where it comes from: "auto: schedule 20°C, next 16:30 → 16°C".
        // Only while it's reporting: an old target isn't shown as current.
        const scheduled = spec.watchTemperature && report.problem === false ? targetStatus(report.target, report.rates.scheduled) : "";
        // Today's on-time and cycles, once there's any to say.
        const today = report.figures.onTodayMin === null || (report.figures.onTodayMin === 0 && !report.figures.cyclesToday) ? ""
          : `${report.figures.onTodayMin < 60 ? `${report.figures.onTodayMin}m` : `${Math.floor(report.figures.onTodayMin / 60)}h ${report.figures.onTodayMin % 60}m`} on today, ` +
            `${report.figures.cyclesToday} ${report.figures.cyclesToday === 1 ? "cycle" : "cycles"}`;
        // The last request and what became of it: "boost 30 min: confirmed".
        const command = commandStatus(report.command ?? null);
        // A policy, when it has something to say.
        const quiet = ["off", "idle", "ok", "done"];
        const policy = [report.hygienePolicy && !quiet.includes(report.hygienePolicy.shown.state) ? `hygiene ${report.hygienePolicy.shown.state}` : "",
          report.frostPolicy && !quiet.includes(report.frostPolicy.shown.state) ? `frost ${report.frostPolicy.shown.state}` : ""].filter(Boolean).join(" · ");
        const withCylinder = (text: string) => [text, scheduled, room, cylinder, readiness, frozen, today, policy, command].filter(Boolean).join(" · ");
        if (report.problem === true) {
          node.status({fill: "red", shape: "ring", text: withCylinder(report.online === false ? "offline" : "not reporting") + reported});
        } else if (report.problem === null) {
          // Nothing yet says it's reporting: what it last said isn't shown as current.
          node.status({fill: "grey", shape: "ring", text: withCylinder("waiting for a report")});
        } else if (report.reading) {
          node.status({fill: report.reading.running ? "yellow" : "green", shape: "dot", text: withCylinder(spec.status(report.reading)) + reported});
        } else {
          node.status({fill: "grey", shape: "dot", text: withCylinder("reporting") + reported});
        }
      }

      // Silence shows on its own: a timer to when the last report goes stale.
      let lastShown = shownNow();
      const stale = deadlineTimer(node, () => settle(node.send.bind(node)));
      // When a policy next wants looking at with no message.
      let policyRecheckAt: number | null = null;

      // The policies (lib/heating-policies.ts), on what the node knows now:
      // a request asked for goes out on the second output, as a control's
      // does. Nothing when both are off.
      function applyPolicies(send: Send): ChannelReport | null {
        if (!hygienePolicy && frostBelowC === null) return null;
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined, now) => {
          const report = asReport(state ?? {});
          const nowMs = now.getTime();
          const shown = shownReport(report, nowMs, staleMs, readyAtC, frozenAfterMs);
          const channel = {boost: typeof report.reading?.boost === "boolean" ? report.reading.boost : null,
            running: typeof report.reading?.running === "boolean" ? report.reading.running : null,
            displayMode: typeof report.reading?.displayMode === "string" ? report.reading.displayMode : null,
            setpointC: typeof report.reading?.setpointC === "number" ? report.reading.setpointC : null,
            targetOff: typeof report.reading?.targetOff === "boolean" ? report.reading.targetOff : null};
          const next: Partial<ChannelReport> = {...(state ?? {})};
          const requests: Array<Record<string, unknown>> = [];
          const traces: TraceEntry[] = [];
          const rechecks: Array<number | null> = [];
          const events: Array<Record<string, unknown>> = [];
          // A policy's state changed (dry run's "would boost" included): one event, on change only.
          const changed = (policy: "hygiene" | "frost", before: {state: string} | undefined, step: {shown: {state: string; reason: string}}) => {
            if (before?.state === step.shown.state) return;
            events.push({kind: "policy", policy, channel: spec.channel, from: before?.state ?? null, to: step.shown.state, reason: step.shown.reason,
              at: now.toISOString()});
          };
          const ask = (policy: "hygiene" | "frost", step: {ask: HeatingAsk | null; state: PolicyState; shown: {reason: string}}) => {
            if (!step.ask) return step.state;
            // Who asked, and why: the policy, with its reason.
            const own = ownRequest(spec.channel, node.id, step.ask, restoreCommand(next.command), nowMs, now.toISOString(), policy, step.shown.reason);
            next.command = own.command;
            next.refused = null;
            requests.push(own.request);
            traces.push(...own.traces);
            return asked(step.state, own.request.id, nowMs, step.ask);
          };
          if (hygienePolicy) {
            const step = hygieneStep({settings: hygienePolicy, dryRun, state: restorePolicy(report.hygienePolicy?.state), lastHygieneAt: report.hygieneLastAt ?? null,
              channel, command: restoreCommand(next.command), nowMs, cylinder: report.cylinder ?? null, staleMs});
            traces.push(...policyTraces("hygiene", report.hygienePolicy?.shown ?? null, step));
            changed("hygiene", report.hygienePolicy?.shown, step);
            next.hygienePolicy = {state: ask("hygiene", step), shown: step.shown};
            rechecks.push(step.recheckAt);
          }
          if (frostBelowC !== null) {
            // The room sensor for frost: never older than FROST_ROOM_MAX_AGE_MS, even with Stale after 0 (never stale).
            const roomC = roomNow(report.room ?? null, nowMs, staleMs > 0 ? Math.min(staleMs, FROST_ROOM_MAX_AGE_MS) : FROST_ROOM_MAX_AGE_MS);
            const temperature = frostTemperature({roomC, receiverC: typeof report.reading?.temperatureC === "number" ? report.reading.temperatureC : null,
              receiverFrozen: shown.temperatureFrozen, receiverProblem: shown.problem});
            const step = frostStep({floorC: frostBelowC, dryRun, state: restorePolicy(report.frostPolicy?.state), temperature, channel, command: restoreCommand(next.command), nowMs});
            traces.push(...policyTraces("frost", report.frostPolicy?.shown ?? null, step));
            changed("frost", report.frostPolicy?.shown, step);
            next.frostPolicy = {state: ask("frost", step), shown: step.shown};
            rechecks.push(step.recheckAt);
          }
          const later = rechecks.filter((time): time is number => time !== null && time > nowMs);
          return {state: next, requests, events, traces, recheckAt: later.length ? Math.min(...later) : null};
        });
        policyRecheckAt = result.recheckAt;
        // Its decisions on the first output, beside the readings; its requests on the second.
        for (const event of result.events) send({topic: spec.name, payload: event.to, heating: event});
        for (const request of result.requests) send([null, {topic: spec.name, payload: result.state.command?.request ?? null, heating: request}]);
        return asReport(result.state);
      }

      // Its own boost or hold the receiver didn't keep (its setpoint not held):
      // ended, once, by a request of the node's own. Only ever stops heat, so
      // it runs whether or not the policies are in dry run.
      function endNotKept(send: Send): ChannelReport | null {
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined, now) => {
          const report = asReport(state ?? {});
          const override = report.override ?? null;
          if (!overrideNotKept(override, report.reading, restoreCommand(report.command), now.getTime())) return {state: report, request: null, traces: []};
          const own = ownRequest(spec.channel, node.id, {endBoost: true}, restoreCommand(report.command), now.getTime(), now.toISOString(), "node", SETPOINT_NOT_KEPT);
          return {state: {...report, command: own.command, refused: null, override: {...override!, notKept: true}}, request: own.request as Record<string, unknown> | null,
            ended: override!, offPeriod: report.scheduled?.currentOff === true, traces: [...own.traces,
              {event: "override", outcome: "not-kept", reason: SETPOINT_NOT_KEPT, details: {id: override!.id ?? null, setpointC: override!.setpointC}}]};
        });
        if (!result.request) return null;
        const ended = (result as {ended?: Override}).ended!;
        const seen = (result as {offPeriod?: boolean}).offPeriod ? " (seen in a schedule's off period)" : "";
        tell(SETPOINT_NOT_KEPT, `the receiver didn't keep the ${ended.kind ?? "boost"}'s ${ended.setpointC} °C${seen}; ended`,
          `${ended.kind ?? "boost"} not kept: ended`);
        send([null, {topic: spec.name, payload: result.state.command!.request, heating: result.request}]);
        return asReport(result.state);
      }

      function settle(send: Send, given: ChannelReport = asReport(saved())) {
        // What came in, published as it came (a request's failure, say), before the node acts on it.
        const arrived = shownNow(given);
        if (heatingShownChanged(lastShown, arrived)) lifecycle.publish(send, heatingStateOutputs(publishing, arrived));
        lastShown = arrived;
        const ended = endNotKept(send);
        const report = applyPolicies(send) ?? ended ?? given;
        const now = shownNow(report);
        if (heatingShownChanged(lastShown, now)) lifecycle.publish(send, heatingStateOutputs(publishing, now));
        lastShown = now;
        show(now);
        const times = [shownRecheckAt(report, staleMs, frozenAfterMs), policyRecheckAt].filter((time): time is number => time !== null);
        stale.at(times.length ? Math.min(...times) : null);
      }

      // A cylinder temperature (hot water): kept, passed on with the receiver's
      // last reading, and shown. Wrong input is refused, said once.
      function takeCylinder(msg: InputMessage, send: Send): boolean {
        const input = spec.cylinder ? cylinderInput(msg as Parameters<typeof cylinderInput>[0]) : null;
        if (input === null) return false;
        if (input.kind === "refused") {
          if (input.reason === "wrong-source") {
            tell("wrong-source", `a ${spec.label.toLowerCase()} node takes msg.heating, or a cylinder temperature {source: "temperature", payload: °C}, not a ${input.detail} reading`,
              `${input.detail} isn't a temperature`);
          } else if (input.reason === "wrong-unit") {
            tell("wrong-unit", `a cylinder temperature must be in celsius or fahrenheit (unit: "celsius" or "fahrenheit"), not ${input.detail}`, `cylinder temperature in ${input.detail}`);
          } else {
            tell("not-a-number", `a cylinder temperature must be a number of °C in msg.payload`, "cylinder temperature not a number");
          }
          return true;
        }
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined, now) => {
          const next = transitionCylinder(state, input, now.toISOString(), spec.channel, spec.fields);
          // The cylinder's cool-down, hygiene heat and today's range with it.
          const report = cylinderFiguresFromReading(next.report, input, next.report.cylinder?.observedAt ?? now.toISOString(), hygieneC);
          return {...next, report, state: report};
        });
        send({topic: spec.name, payload: result.out.running ?? null, heating: result.out});
        settle(send, result.report);
        return true;
      }

      // An independent room temperature (heating), from any device node's
      // temperature reading: kept apart from the receiver's, passed on and shown.
      // Another of a device's measurements is quietly not this node's.
      function takeRoomTemperature(msg: InputMessage, send: Send): boolean {
        const input = spec.watchTemperature ? roomInput(msg as Parameters<typeof roomInput>[0]) : null;
        if (input === null) return false;
        if (input.kind === "other-measurement") {
          runReducer(node, trace, (state: unknown) => ({state, traces: [{event: "room-temperature", outcome: "ignored", reason: "other-measurement", details: {source: input.source}}]}));
          return true;
        }
        if (input.kind === "refused") {
          if (input.reason === "wrong-source") {
            tell("wrong-source", `a ${spec.label.toLowerCase()} node takes msg.heating, or a room temperature {source: "temperature", payload, unit}, not a ${input.detail} reading`,
              `${input.detail} isn't a temperature`);
          } else if (input.reason === "wrong-unit") {
            tell("wrong-unit", `a room temperature must be in celsius or fahrenheit (unit: "celsius" or "fahrenheit"), not ${input.detail}`, `room temperature in ${input.detail}`);
          } else {
            tell("not-a-number", "a room temperature must be a number in msg.payload", "room temperature not a number");
          }
          return true;
        }
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined, now) => {
          const next = transitionRoomReading(state, input, now.toISOString(), spec.channel, spec.fields);
          return {...next, state: next.report};
        });
        if (result.out) send({topic: spec.name, payload: result.out.running ?? null, heating: result.out});
        settle(send, result.report);
        return true;
      }

      // A Home Assistant control: a request on the second output, for the
      // zigbee2mqtt heating node; what can't be one is refused, said once.
      function takeControl(msg: InputMessage, send: Send): boolean {
        // Only from its Broker: by wire, a set topic is refused before here.
        if (!lifecycle.broker || typeof msg.topic !== "string" || !controlSetTopics(publishing).includes(msg.topic)) return false;
        const shown = shownNow();
        const heatC = heatTargetC === null ? null : heatTo(shown.target, heatTargetC);
        const control = controlAsk(publishing, msg.topic, msg.payload, heatC);
        if (!control) return false;
        // A Target change: a request by mode, or refused (heating off, no end known).
        const asked = "target" in control ? targetChange(control.target, shown.target, shown.rates.scheduled, Date.now()) : control;
        const requestId = "requestId" in control ? control.requestId ?? null : null;
        // A Boost repeated with the requestId of the boost in hand: the same request, so nothing is asked again
        // and nothing changes; its answer stays on Last request. Not a refusal: no warning.
        if (msg.topic === boostSetTopic(publishing) && boostInHand(requestId, shown.command ?? null, shown.target.source === "boost")) {
          const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined) =>
            ({state: state ?? {}, traces: [{event: "control", outcome: "duplicate", reason: null, details: {topic: msg.topic, requestId, id: shown.command!.id}}]}));
          settle(send, asReport(result.state));
          return true;
        }
        // Refused before it became a request: kept as the last request too, so a frontend sees why.
        const refuse = (reason: string) => {
          const topic = msg.topic as string;
          const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined, now) =>
            ({state: {...(state ?? {}), refused: refusedControl(publishing, topic, msg.payload, reason, requestId, now.toISOString())},
              traces: [{event: "control", outcome: "refused", reason, details: {topic, requestId}}]}));
          settle(send, asReport(result.state));
        };
        if ("refused" in asked) {
          // Once per deploy for each control: a refused Boost never hides a refused Mode.
          tell(`control-refused:${msg.topic}`, `a ${spec.label.toLowerCase()} control was refused: ${asked.refused}`, "control refused", {topic: msg.topic});
          refuse(asked.refused);
          return true;
        }
        const ask = asked.ask;
        // A boost into a channel that's off: refused here, as the device node would.
        if (("boost" in ask || "hold" in ask) && (shown.reading?.displayMode === "off" || typeof shown.reading?.displayMode !== "string")) {
          const off = shown.reading?.displayMode === "off";
          tell(off ? "boost-refused" : "boost-unknown", `a ${spec.label.toLowerCase()} control was refused: ` +
            (off ? "boost needs the channel on: it's off" : "the channel's mode isn't known yet: wait for a reading"),
            off ? "boost refused: it's off" : "boost refused: mode not known yet", {topic: msg.topic});
          refuse(off ? "boost needs the channel on: it's off" : "the channel's mode isn't known yet: wait for a reading");
          return true;
        }
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined, now) => {
          const next: Partial<ChannelReport> = {...(state ?? {})};
          const own = ownRequest(spec.channel, node.id, ask, restoreCommand(next.command), now.getTime(), now.toISOString(), "control", null, requestId);
          next.command = own.command;
          // A request now: the last request, past any refusal before it.
          next.refused = null;
          // A hold or a heating boost: its target and end, for the Target while it runs.
          const id = own.request.id;
          if ("hold" in ask) next.override = {setpointC: ask.hold.setpointC, until: ask.hold.until, from: now.toISOString(), kind: "hold", id};
          else if ("boost" in ask && ask.boost.setpointC !== undefined) {
            next.override = {setpointC: ask.boost.setpointC, until: new Date(now.getTime() + ask.boost.minutes * 60_000).toISOString(), from: now.toISOString(), kind: "boost", id};
          }
          return {state: next, request: own.request as Record<string, unknown> | null, traces: own.traces};
        });
        if (result.request) send([null, {topic: spec.name, payload: result.state.command!.request, heating: result.request}]);
        settle(send, asReport(result.state));
        return true;
      }

      // A request's result from the zigbee2mqtt heating node: kept to show, and passed on.
      function takeResult(heating: Record<string, unknown>, send: Send): boolean {
        if (heating.kind !== "result") return false;
        if (heating.channel !== spec.channel) {
          tell("other-channel", `this ${spec.label.toLowerCase()} node takes the ${spec.channel} channel, not ${String(heating.channel)}: wire it to the zigbee2mqtt heating node's ` +
            `${spec.channel === "heat" ? "first" : "second"} output`, `wired to the ${String(heating.channel)} output`);
          return true;
        }
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined) => {
          const command = commandFromResult(heating as unknown as HeatingResult, restoreCommand(state?.command));
          return {state: {...(state ?? {}), command}, traces: [{event: "request", outcome: command.outcome, reason: command.reason, details: {id: command.id, request: command.request}}]};
        });
        send({topic: spec.name, payload: heating.outcome, heating});
        settle(send, asReport(result.state));
        return true;
      }

      function handle(msg: InputMessage, send: Send) {
        if (msg.source === "startup") {
          lifecycle.startup(send, heatingStartingOutputs(publishing, shownNow()));
          return;
        }
        if (takeControl(msg, send)) return;
        if (takeCylinder(msg, send)) return;
        if (takeRoomTemperature(msg, send)) return;
        const heating = objectField<HeatingInput>(msg, "heating");
        if (!heating) {
          tell("not-heating", `a ${spec.label.toLowerCase()} node takes msg.heating from a zigbee2mqtt heating node's ${spec.channel === "heat" ? "first" : "second"} output`,
            "input not understood");
          return;
        }
        if (takeResult(heating as Record<string, unknown>, send)) return;
        const result = runReducer(node, trace, (state: Partial<ChannelReport> | undefined) => {
          const next = transitionChannelReport(state, heating, spec.channel, spec.fields);
          // Its own channel's reading: on-time, cycles and the link with it.
          const report = next.wrongChannel === null ? figuresFromReading(next.report, heating, staleMs, spec.watchTemperature === true) : next.report;
          return {...next, report, state: report};
        });
        if (result.wrongChannel !== null) {
          tell("other-channel", `this ${spec.label.toLowerCase()} node takes the ${spec.channel} channel, not ${result.wrongChannel}: wire it to the zigbee2mqtt heating node's ` +
            `${spec.channel === "heat" ? "first" : "second"} output`, `wired to the ${result.wrongChannel} output`);
          return;
        }
        // The cylinder's temperature goes with the water channel's readings, null before the first.
        const out = result.out && result.out.kind === "observed" && spec.cylinder ? {...result.out, ...cylinderFields(result.report)}
          // Only once a room sensor is wired: unwired, its readings are as before.
          : result.out && result.out.kind === "observed" && spec.watchTemperature && result.report.room !== undefined ? {...result.out, ...roomFields(result.report)} : result.out;
        if (out) send({topic: spec.name, payload: out.kind === "availability" ? out.online : out.kind === "schedule" ? out.currentSetpointC : out.running, heating: out});
        // Home Assistant hears of a change in what it shows; the timer starts again.
        settle(send, result.report);
      }
      onInput(node, (msg, send) => lifecycle.input(msg, send, handle));
      // As it starts: what its saved state proves now (a report within the
      // setting is still fresh after a restart; none is unknown), and its timer.
      // A deploy starts the hygiene policy's count of missed windows again.
      if (hygienePolicy && (saved().hygienePolicy?.state.missedWindows ?? 0) > 0) {
        runReducer(node, trace, (state: Partial<ChannelReport> | undefined) => ({
          state: {...(state ?? {}), hygienePolicy: {...state!.hygienePolicy!, state: {...state!.hygienePolicy!.state, missedWindows: 0}}},
          traces: [{event: "hygiene-policy", outcome: "reset", reason: "deployed", details: {}}]
        }));
      }
      show(lastShown);
      // A policy looks at things a second after deploy, then on its own times.
      stale.at(hygienePolicy || frostBelowC !== null ? Date.now() + 1000 : shownRecheckAt(asReport(saved()), staleMs, frozenAfterMs));
    }
    RED.nodes.registerType(spec.type, ChannelNode);
  };
}
