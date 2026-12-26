"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {WEEK_DAYS, parseRequest, type HeatingWeek} from "../lib/heating-requests";
import {commandStatus, controlAsk, controlSetTopics, ownRequest, removedControlTopics} from "../lib/heating-controls";
import {currentTarget, heatTargetSetting, heatTo, overrideNow, targetChange, targetStatus} from "../lib/heating-target";
import {cylinderInput, heatingDiscovery, heatingRetainedTopics, roomTemperatureShown, heatingStateOutputs, modeStatus, shownReport, staleAt, transitionCylinder, reportingProblem, transitionChannelReport, type ChannelReport} from "../lib/heating-reporting";

const fields = ["temperatureC", "setpointC", "mode", "running"];
const t = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 12, minutes)).toISOString();

test("a channel's report: readings passed on with its fields, any report (changed or not) is the last reported, availability sets online", () => {
  let report: Partial<ChannelReport> | undefined;
  const step = (input: Record<string, unknown>) => {
    const result = transitionChannelReport(report, input, "heat", fields);
    report = result.report;
    return result;
  };
  let result = step({kind: "observed", channel: "heat", temperatureC: 19.5, setpointC: 20, mode: "heat", running: true, observedAt: t(0)});
  assert.deepEqual(result.out, {kind: "observed", channel: "heat", temperatureC: 19.5, setpointC: 20, mode: "heat", running: true, observedAt: t(0)});
  assert.deepEqual([report!.lastReportedAt, report!.online], [t(0), true]);
  // An unchanged report: nothing passed on, but it reported.
  result = step({kind: "reported", channel: "heat", observedAt: t(5)});
  assert.deepEqual([result.out, report!.lastReportedAt], [null, t(5)]);
  result = step({kind: "availability", channel: "heat", online: false, observedAt: t(6)});
  assert.deepEqual(result.out, {kind: "availability", channel: "heat", online: false, observedAt: t(6)});
  assert.equal(reportingProblem(report as ChannelReport, Date.parse(t(6)), 0), true, "offline is a problem");
  assert.equal(report!.lastReportedAt, t(5), "availability isn't a report");
  // A report brings it back.
  step({kind: "reported", channel: "heat", observedAt: t(20)});
  assert.equal(reportingProblem(report as ChannelReport, Date.parse(t(20)), 0), false);
  // The hot water's fields only.
  assert.deepEqual(transitionChannelReport(undefined, {kind: "observed", channel: "water", temperatureC: null, setpointC: 55, mode: "auto", running: false, observedAt: t(0)},
    "water", ["mode", "running"]).out, {kind: "observed", channel: "water", mode: "auto", running: false, observedAt: t(0)});
  // The other channel's reading, or not a reading.
  assert.equal(transitionChannelReport(undefined, {kind: "observed", channel: "water", observedAt: t(0)}, "heat", fields).wrongChannel, "water");
  assert.throws(() => transitionChannelReport(undefined, {kind: "set"}, "heat", fields), /zigbee2mqtt heating node's reading/);
});

test("its Home Assistant side: a Last reported timestamp and a reporting problem sensor; None before any report", () => {
  const config = {topicRoot: "home", area: "House", name: "hot-water" as const, label: "Hot water", publishState: true, discovery: true,
    discoveryPrefix: "homeassistant", nodeId: "hw1", idScheme: "node" as const};
  const entries = heatingDiscovery(config).map(({topic, payload}) => [topic, JSON.parse(payload)]);
  assert.deepEqual(entries.slice(0, 2).map(([topic]) => topic), ["homeassistant/sensor/nrha_hw1_hot_water_last_reported/config", "homeassistant/binary_sensor/nrha_hw1_hot_water_reporting/config"]);
  const [, lastReported] = entries[0]!; const [, reporting] = entries[1]!;
  assert.deepEqual([lastReported.device_class, lastReported.state_topic, reporting.device_class, reporting.name, reporting.state_topic],
    ["timestamp", "home/house/hot-water/last-reported/state", "problem", "Hot water reporting", "home/house/hot-water/reporting/state"]);
  const shown = (report: ChannelReport) => shownReport(report, Date.parse(t(6)), 0);
  // Before any report, unknown (7.7): None, not a healthy OFF.
  assert.deepEqual(heatingStateOutputs(config, shown({reading: null, online: null, lastReportedAt: null})).slice(0, 2).map(({payload}) => payload), ["None", "None"]);
  assert.deepEqual(heatingStateOutputs(config, shown({reading: null, online: false, lastReportedAt: t(5)})).slice(0, 2).map(({payload}) => payload), [t(5), "ON"]);
  assert.deepEqual(heatingStateOutputs({...config, publishState: false, discovery: false}, shown({reading: null, online: false, lastReportedAt: null})), []);
});

test("its mode, boost and boost minutes left in Home Assistant: read-only sensors, None while unknown (#8)", () => {
  const config = {topicRoot: "home", area: "House", name: "heating" as const, label: "Heating", publishState: true, discovery: true,
    discoveryPrefix: "homeassistant", nodeId: "h1", idScheme: "node" as const};
  const entries = heatingDiscovery(config).map(({topic, payload}) => [topic, JSON.parse(payload)] as const);
  const added = entries.slice(2, 5);
  assert.deepEqual(added.map(([topic]) => topic), ["homeassistant/sensor/nrha_h1_heating_mode/config",
    "homeassistant/binary_sensor/nrha_h1_heating_boost/config", "homeassistant/sensor/nrha_h1_heating_boost_minutes_left/config"]);
  const [mode, boost, minutes] = added.map(([, entity]) => entity);
  assert.deepEqual([mode.name, mode.device_class, mode.options, mode.state_topic], ["Mode", "enum", ["auto", "heat", "off"], "home/house/heating/mode/state"]);
  assert.deepEqual([boost.name, boost.state_topic, boost.payload_on, boost.payload_off], ["Boost", "home/house/heating/boost/state", "ON", "OFF"]);
  assert.deepEqual([minutes.name, minutes.device_class, minutes.unit_of_measurement, minutes.state_topic],
    ["Boost minutes left", "duration", "min", "home/house/heating/boost-minutes-left/state"]);
  // Its sensors change nothing: only its controls have a command topic, the node's own set topics (requests
  // to the node, never to the receiver), and there's no climate entity.
  const commanding = entries.filter(([, entity]) => "command_topic" in entity);
  // No heating Boost buttons: a heating boost says its temperature and minutes, which a button can't.
  assert.deepEqual(commanding.map(([, entity]) => entity.name), ["Mode", "Target", "End boost"]);
  assert.ok(commanding.every(([, entity]) => /^home\/house\/heating\/[a-z-]+\/set$/.test(entity.command_topic)));
  assert.ok(entries.every(([topic]) => !topic.includes("/climate/")));
  const states = (reading: Record<string, unknown> | null) =>
    heatingStateOutputs(config, shownReport({reading, online: true, lastReportedAt: t(0)}, Date.parse(t(0)), 0)).slice(2, 5).map(({payload}) => payload);
  assert.deepEqual(states(null), ["None", "None", "None"]);
  assert.deepEqual(states({displayMode: "heat", boost: true, boostMinutesLeft: 25}), ["heat", "ON", "25"]);
  assert.deepEqual(states({displayMode: "auto", boost: false, boostMinutesLeft: null}), ["auto", "OFF", "None"]);
  assert.deepEqual(states({displayMode: null, boost: null, boostMinutesLeft: null}), ["None", "None", "None"]);
});

test("the status's mode: the displayed one, else the receiver's own, and a boost with its minutes", () => {
  assert.equal(modeStatus({mode: "heat", displayMode: "auto", boost: false}), "(auto)");
  assert.equal(modeStatus({mode: "emergency_heating", displayMode: "heat", boost: true, boostMinutesLeft: 30}), "(heat) · boost 30m");
  assert.equal(modeStatus({mode: "emergency_heating", displayMode: "heat", boost: true, boostMinutesLeft: null}), "(heat) · boost");
  assert.equal(modeStatus({mode: "heat", displayMode: null, boost: false}), "(heat)");
  assert.equal(modeStatus({mode: null, displayMode: null, boost: null}), "");
});

test("a cylinder temperature on the input: a temperature reading or a plain number; anything else refused or not one; kept across the receiver's readings (#9)", () => {
  const value = (temperatureC: number, observedAt: string | null = null) => ({kind: "value", temperatureC, observedAt});
  assert.deepEqual(cylinderInput({source: "temperature", payload: 52.5}), value(52.5));
  assert.deepEqual(cylinderInput({payload: 48}), value(48));
  assert.deepEqual(cylinderInput({source: "temperature", payload: "52"}), {kind: "refused", reason: "not-a-number", detail: '"52"'});
  assert.deepEqual(cylinderInput({source: "temperature", payload: Number.NaN}), {kind: "refused", reason: "not-a-number", detail: "NaN"});
  assert.deepEqual(cylinderInput({payload: Infinity}), {kind: "refused", reason: "not-a-number", detail: "Infinity"});
  assert.deepEqual(cylinderInput({source: "humidity", payload: 40}), {kind: "refused", reason: "wrong-source", detail: "humidity"});
  // msg.heating, or nothing like a temperature: not one.
  assert.equal(cylinderInput({heating: {kind: "observed"}, payload: 1}), null);
  assert.equal(cylinderInput({payload: "on"}), null);
  const taken = transitionCylinder(undefined, value(52.5) as {kind: "value"; temperatureC: number; observedAt: null}, t(4), "water", ["mode", "running"]);
  assert.deepEqual(taken.out, {kind: "observed", channel: "water", mode: null, running: null, cylinderTemperatureC: 52.5, cylinderObservedAt: t(4),
    cylinderAvailable: true, observedAt: t(4)});
  const after = transitionChannelReport(taken.report, {kind: "observed", channel: "water", mode: "auto", running: false, temperatureC: 60, observedAt: t(5)}, "water", ["mode", "running"]);
  assert.deepEqual(after.report.cylinder, {temperatureC: 52.5, observedAt: t(4), available: true}, "the receiver's reading leaves the cylinder's alone");
  assert.equal(after.report.reading?.temperatureC, undefined);
  // Saved before 7.7, without available: a value, so available.
  const old = transitionChannelReport({cylinder: {temperatureC: 50, observedAt: t(1)} as never}, {kind: "reported", channel: "water", observedAt: t(2)}, "water", ["mode"]);
  assert.deepEqual(old.report.cylinder, {temperatureC: 50, observedAt: t(1), available: true});
});

test("the cylinder input follows the readings contract: its own time, °C only, availability (7.7)", () => {
  const fields = ["mode", "running"];
  // A contract reading with its time: taken at that time, not when it came.
  let taken = transitionCylinder(undefined, cylinderInput({source: "temperature", payload: 51, unit: "celsius", observedAt: t(3)}) as never, t(4), "water", fields);
  assert.deepEqual([taken.report.cylinder, taken.out.observedAt], [{temperatureC: 51, observedAt: t(3), available: true}, t(3)]);
  // Another unit is refused, not converted.
  // Fahrenheit is converted, so the cylinder is kept in °C; a unit of another quantity is refused.
  assert.deepEqual(cylinderInput({source: "temperature", payload: 123.08, unit: "fahrenheit", observedAt: t(3)}), {kind: "value", temperatureC: 50.6, observedAt: t(3)});
  assert.deepEqual(cylinderInput({source: "temperature", payload: 32, unit: "fahrenheit"}), {kind: "value", temperatureC: 0, observedAt: null});
  assert.deepEqual(cylinderInput({source: "temperature", payload: 40, unit: "percent"}), {kind: "refused", reason: "wrong-unit", detail: "percent"});
  // Unavailable: its value dropped, so never passed on or published as current.
  taken = transitionCylinder(taken.report, cylinderInput({source: "temperature", payload: null, available: false, observedAt: t(5)}) as never, t(5), "water", fields);
  assert.deepEqual(taken.report.cylinder, {temperatureC: null, observedAt: t(5), available: false});
  assert.deepEqual([taken.out.cylinderTemperatureC, taken.out.cylinderAvailable], [null, false]);
  const config = {topicRoot: "home", area: "House", name: "hot-water" as const, label: "Hot water", cylinder: true, publishState: true, discovery: false,
    discoveryPrefix: "homeassistant", nodeId: "hw1", idScheme: "node" as const};
  const cylinderState = (report: ChannelReport) => heatingStateOutputs(config, shownReport(report, Date.parse(t(5)), 0)).find(({topic}) => topic.endsWith("cylinder-temperature/state"))?.payload;
  assert.equal(cylinderState(taken.report), "None");
  // Available again, with no value yet: still none shown; the next value is.
  taken = transitionCylinder(taken.report, cylinderInput({source: "temperature", payload: null, available: true, observedAt: t(6)}) as never, t(6), "water", fields);
  assert.equal(taken.report.cylinder?.available, true);
  assert.equal(cylinderState(taken.report), "None", "the value from before the outage isn't shown as current");
  taken = transitionCylinder(taken.report, cylinderInput({source: "temperature", payload: 49.5, observedAt: t(7)}) as never, t(7), "water", fields);
  assert.equal(cylinderState(taken.report), "49.5");
});

test("reporting freshness (#5a): unknown before a report, fresh within the setting, a problem once older or offline, back on a fresh report; 0 never stale", () => {
  const staleMs = 30 * 60_000;
  const at = (minutes: number) => Date.parse(t(0)) + minutes * 60_000;
  const step = (saved: Partial<ChannelReport> | undefined, input: Record<string, unknown>) => transitionChannelReport(saved, input, "heat", ["running"]).report;
  // Unknown: nothing has reported, even with the receiver said online (a retained availability can say that).
  let report = step(undefined, {kind: "availability", channel: "heat", online: true, observedAt: t(0)});
  assert.equal(reportingProblem(report, at(0), staleMs), null);
  // Fresh, up to the setting; stale from it, with no message needed.
  report = step(report, {kind: "reported", channel: "heat", observedAt: t(0)});
  assert.deepEqual([reportingProblem(report, at(0), staleMs), reportingProblem(report, at(29.99), staleMs), reportingProblem(report, at(30), staleMs)], [false, false, true]);
  assert.equal(staleAt(report, staleMs), at(30));
  // A fresh report clears it.
  report = step(report, {kind: "reported", channel: "heat", observedAt: t(45)});
  assert.equal(reportingProblem(report, at(45), staleMs), false);
  // Offline is a problem whatever the time; a report brings it back.
  report = step(report, {kind: "availability", channel: "heat", online: false, observedAt: t(46)});
  assert.equal(reportingProblem(report, at(46), staleMs), true);
  report = step(report, {kind: "observed", channel: "heat", running: false, observedAt: t(50)});
  assert.equal(reportingProblem(report, at(50), staleMs), false);
  // 0: never stale, still offline and unknown.
  assert.deepEqual([reportingProblem(report, at(5000), 0), staleAt(report, 0), reportingProblem(step(undefined, {kind: "availability", channel: "heat", online: false, observedAt: t(0)}), at(0), 0),
    reportingProblem(step(undefined, {kind: "availability", channel: "heat", online: true, observedAt: t(0)}), at(0), 0)], [false, null, true, null]);
});

test("a report's time is when Zigbee2MQTT last heard the receiver, if it says: a cached state sent again refreshes nothing (#5a)", () => {
  const staleMs = 30 * 60_000;
  const step = (saved: Partial<ChannelReport> | undefined, input: Record<string, unknown>) => transitionChannelReport(saved, input, "heat", ["running"]).report;
  let report = step(undefined, {kind: "reported", channel: "heat", observedAt: t(10), lastSeenAt: t(9)});
  assert.equal(report.lastReportedAt, t(9));
  // Zigbee2MQTT restarts at 60 and sends its cache: last heard at 9, so stale, not fresh.
  report = step(report, {kind: "observed", channel: "heat", running: true, observedAt: t(60), lastSeenAt: t(9)});
  assert.equal(report.lastReportedAt, t(9));
  assert.equal(reportingProblem(report, Date.parse(t(60)), staleMs), true);
  // An older last_seen never moves it back; a newer one moves it on.
  report = step(report, {kind: "reported", channel: "heat", observedAt: t(61), lastSeenAt: t(5)});
  assert.equal(report.lastReportedAt, t(9));
  report = step(report, {kind: "reported", channel: "heat", observedAt: t(62), lastSeenAt: t(62)});
  assert.equal(reportingProblem(report, Date.parse(t(62)), staleMs), false);
  // Without last_seen, the message's time; one not a time is ignored for it.
  report = step(report, {kind: "reported", channel: "heat", observedAt: t(70), lastSeenAt: "yesterday"});
  assert.equal(report.lastReportedAt, t(70));
});

test("the controls: hot water has Mode, Boost and End boost, no Setpoint; a control's payload as a request, or refused; its own generations always newer", () => {
  const water = {topicRoot: "home", area: "House", name: "hot-water" as const, label: "Hot water", publishState: true, discovery: true, cylinder: true,
    discoveryPrefix: "homeassistant", nodeId: "w1", idScheme: "node" as const};
  const commanding = heatingDiscovery(water).map(({payload}) => JSON.parse(payload)).filter((entity) => "command_topic" in entity);
  assert.deepEqual(commanding.map(({name, command_topic}) => [name, command_topic]), [["Mode", "home/house/hot-water/mode/set"],
    ["Boost 60 min", "home/house/hot-water/boost/set"], ["End boost", "home/house/hot-water/end-boost/set"]]);
  // Its old Boost 30 min is cleared as it starts; the heating's 30 and 60 too.
  assert.deepEqual(removedControlTopics(water), ["homeassistant/button/nrha_w1_hot_water_boost_30/config"]);
  assert.deepEqual(removedControlTopics({...water, name: "heating" as const, nodeId: "h1"}),
    ["homeassistant/button/nrha_h1_heating_boost_30/config", "homeassistant/button/nrha_h1_heating_boost_60/config"]);
  assert.deepEqual(controlSetTopics(water), ["home/house/hot-water/mode/set", "home/house/hot-water/boost/set", "home/house/hot-water/end-boost/set"]);
  const heat = {topicRoot: "home", area: "House", name: "heating" as const};
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", "off"), {ask: {mode: "off"}, requestId: null});
  // The Target changes the target; Heat carries Heat target; a heating Boost its own temperature and minutes, as JSON; hot water's Boost only minutes.
  assert.deepEqual(controlAsk(heat, "home/house/heating/target/set", "20.5"), {target: 20.5, requestId: null});
  assert.match(String((controlAsk(heat, "home/house/heating/target/set", "1") as {refused: string}).refused), /5 to 32 °C in half degrees/);
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", "heat", 21), {ask: {mode: "heat", setpointC: 21}, requestId: null});
  assert.deepEqual(controlAsk(heat, "home/house/heating/boost/set", '{"minutes": 30, "setpointC": 22}', 21), {ask: {boost: {minutes: 30, setpointC: 22}}, requestId: null});
  assert.deepEqual(controlAsk(heat, "home/house/heating/boost/set", {minutes: 360, setpointC: 5}), {ask: {boost: {minutes: 360, setpointC: 5}}, requestId: null});
  // Never inferred: a bare number, either missing, out of range or a quarter degree is refused, naming what's needed.
  const boostRefused = (payload: unknown) => String((controlAsk(heat, "home/house/heating/boost/set", payload, 21) as {refused?: string}).refused);
  const needed = /a heating boost is JSON \{"minutes": 1 to 360, "setpointC": 5 to 32 °C in half degrees\}/;
  for (const payload of ["30", 30, "", "warm", "[30, 22]", '{"minutes": 30}', '{"setpointC": 22}', '{"minutes": 0, "setpointC": 22}', '{"minutes": 361, "setpointC": 22}',
    '{"minutes": 30.5, "setpointC": 22}', '{"minutes": "30", "setpointC": 22}', '{"minutes": 30, "setpointC": 22.25}', '{"minutes": 30, "setpointC": 33}', '{"minutes": 30, "setpointC": 4.5}']) {
    assert.match(boostRefused(payload), needed, JSON.stringify(payload));
  }
  assert.match(boostRefused('{"minutes": 30}'), /setpointC missing/);
  assert.match(boostRefused("{}"), /minutes and setpointC missing/);
  assert.deepEqual(controlAsk({...heat, name: "hot-water"}, "home/house/hot-water/boost/set", "30", 21), {ask: {boost: {minutes: 30}}, requestId: null});
  assert.deepEqual(controlAsk({...heat, name: "hot-water"}, "home/house/hot-water/mode/set", "heat", 21), {ask: {mode: "heat"}, requestId: null});
  assert.deepEqual(controlAsk(heat, "home/house/heating/end-boost/set", "PRESS"), {ask: {endBoost: true}, requestId: null});
  // Each control also takes JSON with its field and an optional requestId (additive: the plain forms above still work).
  const waterControls = {...heat, name: "hot-water" as const};
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", '{"mode": "auto", "requestId": "m1"}'), {ask: {mode: "auto"}, requestId: "m1"});
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", {mode: "heat", requestId: "m2"}, 21), {ask: {mode: "heat", setpointC: 21}, requestId: "m2"});
  assert.deepEqual(controlAsk(heat, "home/house/heating/target/set", '{"target": 21.5, "requestId": "t1"}'), {target: 21.5, requestId: "t1"});
  assert.deepEqual(controlAsk(water, "home/house/hot-water/boost/set", '{"minutes": 60, "requestId": "w1"}'), {ask: {boost: {minutes: 60}}, requestId: "w1"});
  assert.deepEqual(controlAsk(heat, "home/house/heating/end-boost/set", '{"requestId": "e1"}'), {ask: {endBoost: true}, requestId: "e1"});
  assert.deepEqual(controlAsk(water, "home/house/hot-water/end-boost/set", '{}'), {ask: {endBoost: true}, requestId: null});
  // Refused with its id where it can be read: a value the control doesn't take, or its field missing.
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", '{"mode": "warm", "requestId": "m3"}'), {refused: 'a mode is auto, heat or off, not "warm"', requestId: "m3"});
  assert.deepEqual(controlAsk(heat, "home/house/heating/target/set", '{"target": 21.3, "requestId": "t2"}'), {refused: 'a target is 5 to 32 °C in half degrees, not "21.3"', requestId: "t2"});
  assert.deepEqual(controlAsk(water, "home/house/hot-water/boost/set", '{"requestId": "w2"}'), {refused: 'as JSON, this control needs "minutes"', requestId: "w2"});
  // An over-long requestId, refused; JSON that doesn't parse is taken as text, and refused as such.
  assert.deepEqual(controlAsk(heat, "home/house/heating/end-boost/set", JSON.stringify({requestId: "x".repeat(65)})),
    {refused: "a requestId is a string of 1 to 64 characters", requestId: null});
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", '{"mode": "auto"'), {refused: 'a mode is auto, heat or off, not "{\\"mode\\": \\"auto\\""', requestId: null});
  assert.match(String((controlAsk(heat, "home/house/heating/target/set", "warm") as {refused: string}).refused), /a target is 5 to 32 °C in half degrees, not "warm"/);
  assert.match(String((controlAsk({...heat, name: "hot-water"}, "home/house/hot-water/boost/set", "") as {refused: string}).refused), /whole number of minutes/);
  // Hot water takes no setpoint: its topic isn't one of its controls.
  assert.equal(controlAsk({...heat, name: "hot-water"}, "home/house/hot-water/target/set", "20"), null);
  // Newer than the last it gave, and than the time (a lost context starts no lower).
  const first = ownRequest("heat", "n1", {mode: "auto"}, null, 1000, "2026-12-22T12:00:00.000Z");
  assert.deepEqual([first.request.generation, first.request.id], [1000, "n1-1000"]);
  assert.equal(ownRequest("heat", "n1", {mode: "auto"}, first.command, 1000, "2026-12-22T12:00:00.000Z").request.generation, 1001);
  assert.equal(commandStatus({...first.command, outcome: "failed", reason: "no-read-back"}), "mode auto: failed (no-read-back)");
});

test("the Target: the real target now, by mode, never a receiver's 1 °C; changing it asks by mode (a hold in auto, never a boost); Heat target when nothing else", () => {
  const config = {topicRoot: "home", area: "House", name: "heating" as const, label: "Heating", publishState: true, discovery: true, frozen: true,
    discoveryPrefix: "homeassistant", nodeId: "h1", idScheme: "node" as const};
  const entities = heatingDiscovery(config).map(({payload}) => JSON.parse(payload));
  assert.ok(!entities.some((entity) => /setpoint/i.test(entity.name)), "no Setpoint, Reported or Scheduled setpoint entity");
  const nowMs = Date.parse("2026-12-23T08:00:00.000Z");
  const schedule: {currentSetpointC: number | null; nextSetpointC: number | null; nextChangeAt: string | null; currentOff: boolean; nextOff: boolean} =
    {currentSetpointC: 20, nextSetpointC: 16, nextChangeAt: "2026-12-23T16:30:00.000Z", currentOff: false, nextOff: false};
  const target = (reading: Record<string, unknown> | null, scheduled: typeof schedule | null = schedule, override: {setpointC: number; until: string; kind?: "hold" | "boost"} | null = null) =>
    currentTarget(reading, scheduled, override, nowMs);
  const state = (reading: Record<string, unknown> | null, scheduled: typeof schedule | null = schedule) =>
    heatingStateOutputs(config, shownReport({reading, online: true, lastReportedAt: t(0), scheduled}, nowMs, 0)).find(({topic}) => topic.endsWith("/target/state"))!.payload;
  // By mode: auto the schedule's, heat the receiver's, a boost its own, off blank; never 1 °C.
  assert.deepEqual(target({displayMode: "auto", setpointC: 19}), {setpointC: 20, source: "schedule", offBySchedule: false, until: null, from: null});
  assert.deepEqual(target({displayMode: "auto", setpointC: null, targetOff: true}, {...schedule, currentSetpointC: null, currentOff: true}),
    {setpointC: null, source: "schedule", offBySchedule: true, until: null, from: null});
  assert.deepEqual(target({displayMode: "heat", setpointC: 20.5}), {setpointC: 20.5, source: "heat", offBySchedule: false, until: null, from: null});
  assert.deepEqual(target({displayMode: "heat", boost: true, setpointC: null, boostMinutesLeft: null}, schedule, {setpointC: 21, until: "2026-12-23T09:00:00.000Z", kind: "hold"}),
    {setpointC: 21, source: "hold", offBySchedule: false, until: "2026-12-23T09:00:00.000Z", from: null});
  assert.deepEqual(target({displayMode: "off", setpointC: null, targetOff: true}).setpointC, null);
  assert.deepEqual([state({displayMode: "auto"}), state({displayMode: "heat", setpointC: 20.5}), state({displayMode: "off", setpointC: null})], ["20", "20.5", "None"]);
  assert.equal(state({displayMode: "auto", setpointC: 1}, {...schedule, currentSetpointC: null, currentOff: true}), "None");
  // The guard stays: a value the control couldn't set is never published.
  assert.equal(state({displayMode: "heat", setpointC: 20.3}), "None");
  // Changing it, by mode.
  // The next change at 16:30 is 8.5 hours off: the hold is at most 6 hours, to 14:00 (L6).
  assert.deepEqual(targetChange(21, target({displayMode: "auto"}), schedule, nowMs), {ask: {hold: {setpointC: 21, until: "2026-12-23T14:00:00.000Z"}}});
  assert.deepEqual(targetChange(21, target({displayMode: "auto"}), {...schedule, nextChangeAt: "2026-12-23T09:30:00.000Z"}, nowMs),
    {ask: {hold: {setpointC: 21, until: "2026-12-23T09:30:00.000Z"}}});
  assert.deepEqual(targetChange(21, target({displayMode: "heat", setpointC: 20}), schedule, nowMs), {ask: {mode: "heat", setpointC: 21}});
  assert.deepEqual(targetChange(22, target({displayMode: "heat", boost: true}, schedule, {setpointC: 21, until: "2026-12-23T09:00:00.000Z"}), schedule, nowMs),
    {ask: {hold: {setpointC: 22, until: "2026-12-23T09:00:00.000Z"}}});
  assert.match(String((targetChange(21, target({displayMode: "off"}), schedule, nowMs) as {refused: string}).refused), /heating is off/);
  assert.match(String((targetChange(21, target({displayMode: "auto"}), {...schedule, nextChangeAt: null as never}, nowMs) as {refused: string}).refused), /no schedule change known/);
  assert.match(String((targetChange(21, target({displayMode: "heat", boost: true}), schedule, nowMs) as {refused: string}).refused), /boost's end isn't known/);
  // Never a boost for an override.
  for (const reading of [{displayMode: "auto"}, {displayMode: "heat", setpointC: 20}]) {
    const change = targetChange(21, target(reading), schedule, nowMs);
    assert.ok("ask" in change && !("boost" in change.ask), JSON.stringify(change));
  }
  // Heat and Boost: the current target if any, else Heat target.
  assert.equal(heatTo(target({displayMode: "auto"}), 20.5), 20);
  assert.equal(heatTo(target({displayMode: "off"}), 20.5), 20.5);
  assert.equal(heatTo(target(null), 20.5), 20.5);
  assert.deepEqual([heatTargetSetting(undefined), heatTargetSetting("19")], [20.5, 19]);
  assert.throws(() => heatTargetSetting("1"), /5 to 32/);
  // Status, with the source.
  assert.equal(targetStatus(target({displayMode: "auto"}), schedule), "auto: schedule 20°C, next 16:30 → 16°C");
  assert.equal(targetStatus(target({displayMode: "heat", setpointC: 20.5}), schedule), "heat: 20.5°C");
  assert.equal(targetStatus(target({displayMode: "auto"}, {...schedule, currentSetpointC: null, currentOff: true}), {...schedule, currentSetpointC: null, currentOff: true}),
    "off by schedule, next 16:30 → 16°C");
  // The command range is unchanged: 1 °C is never asked for.
  assert.match(String((parseRequest({channel: "heat", id: "r", generation: 1, setpointC: 1}) as {refused: string}).refused), /5 to 32/);
});


test("Override: one state from the target and the node's own record; Override ends only for a hold or boost; Boost on only for a real boost", () => {
  const nowMs = Date.parse("2026-12-24T10:00:00.000Z");
  const schedule = {currentSetpointC: 20, nextSetpointC: 16, nextChangeAt: "2026-12-24T16:30:00.000Z", currentOff: false, nextOff: false};
  const hold = {setpointC: 21, until: "2026-12-24T11:00:00.000Z", kind: "hold" as const};
  const state = (reading: Record<string, unknown> | null, override: typeof hold | null = null, problem: boolean | null = false, channel: "heat" | "water" = "heat") =>
    overrideNow(currentTarget(reading, schedule, override, nowMs), problem, channel, reading, null).state;
  // heat with the hold off: the schedule (auto).
  assert.equal(state({displayMode: "auto", mode: "heat", hold: false}), "schedule");
  // heat, hold on, minutes left: a hold made on the wall; with no minutes, manual heat.
  assert.equal(state({displayMode: "heat", mode: "heat", hold: true, holdDurationMin: 45, setpointC: 22}), "hold");
  assert.equal(state({displayMode: "heat", mode: "heat", hold: true, holdDurationMin: null, setpointC: 19}), "manual");
  assert.equal(state({displayMode: "heat", mode: "heat", hold: true, holdDurationMin: 0, setpointC: 19}), "manual");
  // emergency_heating: a boost, or the node's own hold (its record).
  const boosting = {displayMode: "heat", mode: "emergency_heating", boost: true, hold: true, boostMinutesLeft: 30, setpointC: 23};
  assert.equal(state(boosting), "boost");
  assert.equal(state({...boosting, boostMinutesLeft: null, setpointC: null}, hold), "hold");
  // off; no reading; a stale or offline receiver, or not yet known: unknown.
  assert.equal(state({displayMode: "off", mode: "off", targetOff: true}), "off");
  assert.deepEqual([state(null), state({displayMode: "auto"}, null, true), state({displayMode: "auto"}, null, null), state({displayMode: null, mode: "heat", hold: null, setpointC: 18})],
    ["unknown", "unknown", "unknown", "unknown"]);
  // Hot water has no hold: heat with the hold on is manual, minutes or not.
  assert.equal(state({displayMode: "heat", mode: "heat", hold: true, holdDurationMin: 45}, null, false, "water"), "manual");

  // Published: Override and Override ends; Boost on and its minutes only for a real boost.
  const config = {topicRoot: "home", area: "House", name: "heating" as const, label: "Heating", publishState: true, discovery: true,
    discoveryPrefix: "homeassistant", nodeId: "h1", idScheme: "node" as const};
  const published = (reading: Record<string, unknown> | null, override: typeof hold | null = null) => Object.fromEntries(heatingStateOutputs(config,
    shownReport({reading, online: true, lastReportedAt: new Date(nowMs).toISOString(), scheduled: schedule, override}, nowMs, 0))
    .filter(({topic}) => /\/(override|override-ends|boost|boost-minutes-left)\/state$/.test(topic)).map(({topic, payload}) => [topic.split("/").slice(3).join("/"), payload]));
  const nodeHold = {displayMode: "heat", mode: "emergency_heating", boost: true, hold: true, boostMinutesLeft: 60, setpointC: 21, thenMode: "auto", thenSetpointC: null};
  assert.deepEqual(published(nodeHold, hold), {"boost/state": "OFF", "boost-minutes-left/state": "None", "override/state": "hold", "override-ends/state": "2026-12-24T11:00:00.000Z"});
  assert.deepEqual(published(nodeHold), {"boost/state": "ON", "boost-minutes-left/state": "60", "override/state": "boost", "override-ends/state": "2026-12-24T11:00:00.000Z"});
  // Under the schedule, now ends at its next change, but nothing overrides it: no Override ends.
  assert.deepEqual(published({displayMode: "auto", mode: "heat", hold: false}), {"boost/state": "OFF", "boost-minutes-left/state": "None", "override/state": "schedule",
    "override-ends/state": "None"});
  assert.deepEqual(published(null), {"boost/state": "None", "boost-minutes-left/state": "None", "override/state": "unknown", "override-ends/state": "None"});
  // Announced for both channels, always: hot water's without hold.
  for (const [channel, options] of [["heating", ["schedule", "manual", "hold", "boost", "off", "unknown"]], ["hot-water", ["schedule", "manual", "boost", "off", "unknown"]]] as const) {
    const entities = heatingDiscovery({...config, name: channel, label: channel}).map(({payload}) => JSON.parse(payload));
    const override = entities.find((entity) => entity.name === "Override");
    const ends = entities.find((entity) => entity.name === "Override ends");
    assert.deepEqual([override?.device_class, override?.options, override?.state_topic, override?.json_attributes_topic],
      ["enum", options, `home/house/${channel}/override/state`, `home/house/${channel}/override/attributes`]);
    assert.deepEqual([ends?.device_class, ends?.state_topic], ["timestamp", `home/house/${channel}/override-ends/state`]);
  }
});

test("Override's attributes: now, then and next, each {kind, target_c, off, from, until}, from the target, the node's own record and the week, by UK time", (context) => {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  context.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
  // Every day: off, 20 °C at 06:30, 16 °C at 16:30, off at 22:00. Hot water: on 06:00 to 09:00 and 17:00 to 20:00.
  const week = (steps: Array<[string, number | null, boolean]>): HeatingWeek =>
    ({source: "receiver", readAt: "2026-12-20T00:00:00.000Z", days: WEEK_DAYS.map((day) => ({day, steps: steps.map(([from, setpointC, off]) => ({from, setpointC, off}))}))});
  const heatWeek = week([["00:00", null, true], ["06:30", 20, false], ["16:30", 16, false], ["22:00", null, true]]);
  const waterWeek = week([["00:00", null, true], ["06:00", null, false], ["09:00", null, true], ["17:00", null, false], ["20:00", null, true]]);
  const heating = {topicRoot: "home", area: "House", name: "heating" as const, label: "Heating", publishState: true, discovery: true,
    discoveryPrefix: "homeassistant", nodeId: "h1", idScheme: "node" as const};
  const water = {...heating, name: "hot-water" as const, label: "Hot water", nodeId: "w1"};
  // Thursday 24 December, 10:00 (GMT).
  const nowMs = Date.parse("2026-12-24T10:00:00.000Z");
  const at = (time: string, day = 24) => `2026-12-${day}T${time}:00.000Z`;
  const scheduled = {currentSetpointC: 20, nextSetpointC: 16, nextChangeAt: at("16:30"), currentOff: false, nextOff: false};
  type Report = Partial<ChannelReport> & {config?: typeof heating | typeof water; nowMs?: number; staleMs?: number};
  const attributes = (reading: Record<string, unknown> | null, report: Report = {}) => {
    const {config = heating, nowMs: when = nowMs, staleMs = 0, ...rest} = report;
    const shown = shownReport({reading, online: true, lastReportedAt: new Date(when).toISOString(), scheduled, week: config === water ? waterWeek : heatWeek, ...rest} as ChannelReport,
      when, staleMs);
    return JSON.parse(heatingStateOutputs(config, shown).find(({topic}) => topic.endsWith("/override/attributes"))!.payload);
  };
  const step = (kind: string, target_c: number | null, off: boolean | null, from: string | null = null, until: string | null = null) => ({kind, target_c, off, from, until});
  const auto = {displayMode: "auto", mode: "heat", hold: false};
  const boosting = {displayMode: "heat", mode: "emergency_heating", boost: true, hold: true, boostMinutesLeft: 30, setpointC: 23};

  // Under the schedule: now is the step in force, next the step after it.
  assert.deepEqual(attributes(auto), {now: step("schedule", 20, false, at("06:30"), at("16:30")), then: null, next: step("schedule", 16, false, at("16:30"), at("22:00"))});
  // An off step, over midnight: no target, off; until Friday's 06:30, not midnight.
  const lateMs = Date.parse(at("23:00"));
  assert.deepEqual(attributes({...auto, targetOff: true}, {nowMs: lateMs, scheduled: {currentSetpointC: null, nextSetpointC: 20, nextChangeAt: at("06:30", 25), currentOff: true, nextOff: false}}),
    {now: step("schedule", null, true, at("22:00"), at("06:30", 25)), then: null, next: step("schedule", 20, false, at("06:30", 25), at("16:30", 25))});

  // A boost from auto: then is the schedule's step now, with its target; next isn't said.
  assert.deepEqual(attributes({...boosting, thenMode: "auto", thenSetpointC: null}),
    {now: step("boost", 23, false, null, at("10:30")), then: step("schedule", 20, false, at("06:30"), at("16:30")), next: null});
  // From manual heat at 20.5 °C: then manual 20.5; from off: then off.
  assert.deepEqual(attributes({...boosting, thenMode: "heat", thenSetpointC: 20.5}).then, step("manual", 20.5, false));
  assert.deepEqual(attributes({...boosting, thenMode: "off", thenSetpointC: null}).then, step("off", null, true));
  // The node's own hold: from when it was asked for, until its end; then the schedule, as End boost.
  const hold = {setpointC: 21, until: at("11:00"), from: at("09:30"), kind: "hold" as const, id: "h"};
  assert.deepEqual(attributes({...boosting, boostMinutesLeft: 60, setpointC: 21, thenMode: "auto", thenSetpointC: null}, {override: hold}),
    {now: step("hold", 21, false, at("09:30"), at("11:00")), then: step("schedule", 20, false, at("06:30"), at("16:30")), next: null});
  // A hold made on the receiver itself: what follows it isn't known.
  assert.deepEqual(attributes({displayMode: "heat", mode: "heat", hold: true, holdDurationMin: 45, setpointC: 22, thenMode: null, thenSetpointC: null}),
    {now: step("hold", 22, false, null, at("10:45")), then: null, next: null});
  // Manual and off: no end, nothing then or next, whatever the reading says follows.
  assert.deepEqual(attributes({displayMode: "heat", mode: "heat", hold: true, setpointC: 19, thenMode: "auto"}), {now: step("manual", 19, false), then: null, next: null});
  assert.deepEqual(attributes({displayMode: "off", mode: "off", targetOff: true}), {now: step("off", null, true), then: null, next: null});
  // Without a week read, the schedule reading: what it doesn't say (when the step began, when the next ends) is null.
  assert.deepEqual(attributes(auto, {week: null}), {now: step("schedule", 20, false, null, at("16:30")), then: null, next: step("schedule", 16, false, at("16:30"))});

  // Stale, offline, or no reading: all null.
  const none = {now: null, then: null, next: null};
  assert.deepEqual(attributes(auto, {lastReportedAt: at("07:00"), staleMs: 30 * 60_000}), none);
  assert.deepEqual(attributes({...boosting, thenMode: "auto"}, {online: false}), none);
  assert.deepEqual(attributes(null), none);

  // Hot water: never a target (its receiver's setpoint is fixed), and off tells an on step from an off one.
  const waterScheduled = {currentSetpointC: 60, nextSetpointC: 60, nextChangeAt: at("17:00"), currentOff: true, nextOff: false};
  assert.deepEqual(attributes(auto, {config: water, scheduled: waterScheduled}),
    {now: step("schedule", null, true, at("09:00"), at("17:00")), then: null, next: step("schedule", null, false, at("17:00"), at("20:00"))});
  assert.deepEqual(attributes(auto, {config: water, scheduled: {...waterScheduled, currentOff: false, nextOff: true}, nowMs: Date.parse(at("07:00"))}),
    {now: step("schedule", null, false, at("06:00"), at("09:00")), then: null, next: step("schedule", null, true, at("09:00"), at("17:00"))});
  assert.deepEqual(attributes({displayMode: "heat", mode: "emergency_heating", boost: true, hold: true, boostMinutesLeft: 60, setpointC: 60, thenMode: "heat", thenSetpointC: null},
    {config: water, scheduled: waterScheduled}), {now: step("boost", null, false, null, at("11:00")), then: step("manual", null, false), next: null});

  // Over the clock change: Saturday 24 October, 23:00 BST, off since 22:00 BST, until 06:30 GMT on Sunday.
  const autumnMs = Date.parse("2026-10-24T22:00:00.000Z");
  assert.deepEqual(attributes({...auto, targetOff: true}, {nowMs: autumnMs,
    scheduled: {currentSetpointC: null, nextSetpointC: 20, nextChangeAt: "2026-10-25T06:30:00.000Z", currentOff: true, nextOff: false}}),
  {now: step("schedule", null, true, "2026-10-24T21:00:00.000Z", "2026-10-25T06:30:00.000Z"), then: null,
    next: step("schedule", 20, false, "2026-10-25T06:30:00.000Z", "2026-10-25T16:30:00.000Z")});
});

test("Room temperature (heating) and Calling for heat (both): the room temperature the node goes by, the channel's running; blank when unknown or stale; always announced", () => {
  const nowMs = Date.parse("2026-12-24T10:00:00.000Z");
  const at = (minutesAgo: number) => new Date(nowMs - minutesAgo * 60_000).toISOString();
  const heating = {topicRoot: "home", area: "House", name: "heating" as const, label: "Heating", publishState: true, discovery: true, frozen: true,
    discoveryPrefix: "homeassistant", nodeId: "h1", idScheme: "node" as const};
  const water = {...heating, name: "hot-water" as const, label: "Hot water", frozen: false, cylinder: true, nodeId: "w1"};
  const staleMs = 30 * 60_000;
  const shown = (report: Partial<ChannelReport>, last = at(1)) => shownReport({reading: null, online: true, lastReportedAt: last, ...report} as ChannelReport, nowMs, staleMs);
  const published = (config: typeof heating | typeof water, report: Partial<ChannelReport>, last = at(1)) => Object.fromEntries(heatingStateOutputs(config, shown(report, last))
    .filter(({topic}) => /\/(room-temperature|calling)\/state$/.test(topic)).map(({topic, payload}) => [topic, payload]));
  const room = (temperatureC: number, minutesAgo: number) => ({temperatureC, available: true, observedAt: at(minutesAgo)});
  // The independent room sensor's while current, preferred over the receiver's; to one decimal.
  assert.deepEqual(published(heating, {reading: {temperatureC: 18.4, running: true}, room: room(19.26, 5)}),
    {"home/house/heating/calling/state": "ON", "home/house/heating/room-temperature/state": "19.3"});
  // Its room sensor stale: the receiver's own.
  assert.deepEqual(published(heating, {reading: {temperatureC: 18.44, running: false}, room: room(19.2, 45)}),
    {"home/house/heating/calling/state": "OFF", "home/house/heating/room-temperature/state": "18.4"});
  assert.equal(roomTemperatureShown(shown({reading: {temperatureC: 18.4}, room: {...room(19, 1), available: false}})), 18.4);
  // Unknown: no reading, no running said; or the receiver's reporting stale or offline.
  assert.deepEqual(published(heating, {reading: null}), {"home/house/heating/calling/state": "None", "home/house/heating/room-temperature/state": "None"});
  assert.deepEqual(published(heating, {reading: {temperatureC: 18.4, running: null}}),
    {"home/house/heating/calling/state": "None", "home/house/heating/room-temperature/state": "18.4"});
  assert.deepEqual(published(heating, {reading: {temperatureC: 18.4, running: true}}, at(45)),
    {"home/house/heating/calling/state": "None", "home/house/heating/room-temperature/state": "None"});
  assert.deepEqual(published(heating, {reading: {temperatureC: 18.4, running: true}, online: false}),
    {"home/house/heating/calling/state": "None", "home/house/heating/room-temperature/state": "None"});
  // A current room sensor still gives the room, with the receiver stale; calling stays unknown.
  assert.deepEqual(published(heating, {reading: {temperatureC: 18.4, running: true}, room: room(19, 5)}, at(45)),
    {"home/house/heating/calling/state": "None", "home/house/heating/room-temperature/state": "19"});
  // Hot water: Calling for heat only.
  assert.deepEqual(published(water, {reading: {running: true}}), {"home/house/hot-water/calling/state": "ON"});

  // Announced, always, by the existing schemes; their topics retained, so cleared with the rest.
  const entity = (config: typeof heating | typeof water, name: string) =>
    heatingDiscovery(config).map(({topic, payload}) => ({topic, ...JSON.parse(payload)})).find((entry) => entry.name === name);
  const temperature = entity(heating, "Room temperature");
  assert.deepEqual([temperature.topic, temperature.unique_id, temperature.device_class, temperature.state_class,
    temperature.unit_of_measurement, temperature.suggested_display_precision, temperature.state_topic],
  ["homeassistant/sensor/nrha_h1_heating_room_temperature/config", "nrha_h1_heating_room_temperature", "temperature",
    "measurement", "°C", 1, "home/house/heating/room-temperature/state"]);
  for (const [config, id, base] of [[heating, "nrha_h1_heating_calling", "home/house/heating"], [water, "nrha_w1_hot_water_calling", "home/house/hot-water"]] as const) {
    const calling = entity(config, "Calling for heat");
    assert.deepEqual([calling.topic, calling.unique_id, calling.device_class, calling.state_topic, calling.payload_on, calling.payload_off],
      [`homeassistant/binary_sensor/${id}/config`, id, "heat", `${base}/calling/state`, "ON", "OFF"]);
    assert.ok(heatingRetainedTopics(config).includes(`${base}/calling/state`));
  }
  assert.equal(entity(water, "Room temperature"), undefined);
  assert.ok(heatingRetainedTopics(heating).includes("home/house/heating/room-temperature/state"));
  assert.ok(!heatingRetainedTopics(water).some((topic) => topic.endsWith("/room-temperature/state")));
});

test("Schedule: the week as retained JSON {source, days, readAt}, None until read; a timestamp sensor with the week as attributes, for both channels; cleared with the rest", () => {
  const nowMs = Date.parse("2026-12-24T12:00:00.000Z");
  const heating = {topicRoot: "home", area: "House", name: "heating" as const, label: "Heating", publishState: true, discovery: true, frozen: true,
    discoveryPrefix: "homeassistant", nodeId: "h1", idScheme: "node" as const};
  const water = {...heating, name: "hot-water" as const, label: "Hot water", frozen: false, cylinder: true, nodeId: "w1"};
  const day = (name: string) => ({day: name, steps: [{from: "00:00", setpointC: null, off: true}, {from: "06:30", setpointC: 20, off: false}]});
  const week = {source: "receiver", days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(day), readAt: "2026-12-24T11:59:00.000Z"};
  // Taken from the device node's schedule reading, passed on, and published.
  const taken = transitionChannelReport(undefined, {kind: "schedule", channel: "heat", currentSetpointC: 20, nextSetpointC: null, nextChangeAt: null, currentOff: false,
    nextOff: null, week, observedAt: "2026-12-24T11:59:00.000Z"}, "heat", []);
  assert.deepEqual((taken.out as {week: unknown}).week, week);
  const published = (config: typeof heating | typeof water, report: Partial<ChannelReport>) => heatingStateOutputs(config,
    shownReport({reading: null, online: true, lastReportedAt: new Date(nowMs).toISOString(), ...report} as ChannelReport, nowMs, 0))
    .find(({topic}) => topic.endsWith("/schedule/state"))?.payload;
  assert.deepEqual(JSON.parse(published(heating, taken.report)!), week);
  // Not read yet, or not a week: None, never an empty week.
  assert.equal(published(heating, {}), "None");
  assert.equal(published(heating, transitionChannelReport(undefined, {kind: "schedule", channel: "heat", week: {...week, days: []}, observedAt: week.readAt}, "heat", []).report), "None");
  assert.equal(published(water, {}), "None");
  // Announced for both: the state is its readAt (a timestamp), its attributes the week, from the one topic.
  for (const [config, id, base] of [[heating, "nrha_h1_heating_schedule", "home/house/heating"], [water, "nrha_w1_hot_water_schedule", "home/house/hot-water"]] as const) {
    const entry = heatingDiscovery(config).map(({topic, payload}) => ({topic, ...JSON.parse(payload)})).find((entity) => entity.name === "Schedule");
    assert.deepEqual([entry.topic, entry.unique_id, entry.device_class, entry.state_topic, entry.json_attributes_topic],
      [`homeassistant/sensor/${id}/config`, id, "timestamp", `${base}/schedule/state`, `${base}/schedule/state`]);
    assert.match(entry.value_template, /value_json\.readAt/);
    assert.match(entry.json_attributes_template, /'days': value_json\.days/);
    assert.ok(heatingRetainedTopics(config).includes(`${base}/schedule/state`));
  }
});
