"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {parseRequest} from "../lib/heating-requests";
import {comfortSetting, commandStatus, controlAsk, controlSetTopics, ownRequest, restoreComfort} from "../lib/heating-controls";
import {cylinderInput, heatingDiscovery, heatingStateOutputs, modeStatus, shownReport, staleAt, transitionCylinder, reportingProblem, transitionChannelReport, type ChannelReport} from "../lib/heating-reporting";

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
  assert.deepEqual(commanding.map(([, entity]) => entity.name), ["Mode", "Setpoint", "Boost 30 min", "Boost 60 min", "End boost"]);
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
    ["Boost 30 min", "home/house/hot-water/boost/set"], ["Boost 60 min", "home/house/hot-water/boost/set"], ["End boost", "home/house/hot-water/end-boost/set"]]);
  assert.deepEqual(controlSetTopics(water), ["home/house/hot-water/mode/set", "home/house/hot-water/boost/set", "home/house/hot-water/end-boost/set"]);
  const heat = {topicRoot: "home", area: "House", name: "heating" as const};
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", "off"), {ask: {mode: "off"}});
  // The Setpoint changes the node's own setpoint; Heat and a heating Boost carry it; hot water's Boost only minutes.
  assert.deepEqual(controlAsk(heat, "home/house/heating/setpoint/set", "20.5"), {comfort: 20.5});
  assert.match(String((controlAsk(heat, "home/house/heating/setpoint/set", "1") as {refused: string}).refused), /5 to 32 °C in half degrees/);
  assert.deepEqual(controlAsk(heat, "home/house/heating/mode/set", "heat", 21), {ask: {mode: "heat", setpointC: 21}});
  assert.deepEqual(controlAsk(heat, "home/house/heating/boost/set", "30", 21), {ask: {boost: {minutes: 30, setpointC: 21}}});
  assert.deepEqual(controlAsk({...heat, name: "hot-water"}, "home/house/hot-water/boost/set", "30", 21), {ask: {boost: {minutes: 30}}});
  assert.deepEqual(controlAsk({...heat, name: "hot-water"}, "home/house/hot-water/mode/set", "heat", 21), {ask: {mode: "heat"}});
  assert.deepEqual(controlAsk(heat, "home/house/heating/boost/set", "60"), {ask: {boost: {minutes: 60}}});
  assert.deepEqual(controlAsk(heat, "home/house/heating/end-boost/set", "PRESS"), {ask: {endBoost: true}});
  assert.match(String((controlAsk(heat, "home/house/heating/setpoint/set", "warm") as {refused: string}).refused), /a setpoint is 5 to 32 °C in half degrees, not "warm"/);
  assert.match(String((controlAsk(heat, "home/house/heating/boost/set", "") as {refused: string}).refused), /whole number of minutes/);
  // Hot water takes no setpoint: its topic isn't one of its controls.
  assert.equal(controlAsk({...heat, name: "hot-water"}, "home/house/hot-water/setpoint/set", "20"), null);
  // Newer than the last it gave, and than the time (a lost context starts no lower).
  const first = ownRequest("heat", "n1", {mode: "auto"}, null, 1000, "2026-12-22T12:00:00.000Z");
  assert.deepEqual([first.request.generation, first.request.id], [1000, "n1-1000"]);
  assert.equal(ownRequest("heat", "n1", {mode: "auto"}, first.command, 1000, "2026-12-22T12:00:00.000Z").request.generation, 1001);
  assert.equal(commandStatus({...first.command, outcome: "failed", reason: "no-read-back"}), "mode auto: failed (no-read-back)");
});

test("the Setpoint control's state is the node's own setpoint, never the receiver's; still only a value it could set (#392, #393)", () => {
  const config = {topicRoot: "home", area: "House", name: "heating" as const, label: "Heating", publishState: true, discovery: true, frozen: true,
    discoveryPrefix: "homeassistant", nodeId: "h1", idScheme: "node" as const};
  assert.ok(!heatingDiscovery(config).some(({payload}) => /reported.setpoint/i.test(payload)), "no Reported setpoint entity");
  const states = (reading: Record<string, unknown> | null, comfort?: number) => {
    const published = Object.fromEntries(heatingStateOutputs(config, shownReport({reading, online: true, lastReportedAt: t(0),
      ...(comfort === undefined ? {} : {comfort: {setpointC: comfort, fromSetting: 20.5}})}, Date.parse(t(0)), 0))
      .map(({topic, payload}) => [topic.replace("home/house/heating/", ""), payload]));
    return [published["setpoint/state"], published["mode/state"]];
  };
  // Whatever the receiver says (off, 1 °C, another setpoint), the Setpoint is the node's own.
  assert.deepEqual(states({setpointC: null, targetOff: true, displayMode: "auto"}, 20.5), ["20.5", "auto"]);
  assert.deepEqual(states({setpointC: 1}, 21), ["21", "None"]);
  assert.deepEqual(states({setpointC: 18, displayMode: "heat"}, 21), ["21", "heat"]);
  // The guard stays: a value the control couldn't set is never published.
  assert.deepEqual(states({setpointC: 20}, 20.3), ["None", "None"]);
  assert.deepEqual(states(null), ["None", "None"]);
  // The Mode select likewise: only a mode it lists.
  assert.deepEqual(states({displayMode: "emergency_heating"}, 20.5), ["20.5", "None"]);
  // The command range is unchanged: 1 °C is never asked for.
  assert.match(String((parseRequest({channel: "heat", id: "r", generation: 1, setpointC: 1}) as {refused: string}).refused), /5 to 32/);
});

test("the node's own setpoint: the setting to start; a changed setting wins on deploy, an unchanged one keeps the live value; 20.5 by default", () => {
  assert.equal(comfortSetting(undefined), 20.5);
  assert.equal(comfortSetting(""), 20.5);
  assert.equal(comfortSetting("19"), 19);
  assert.throws(() => comfortSetting("20.3"), /half degrees/);
  assert.throws(() => comfortSetting("1"), /5 to 32/);
  assert.deepEqual(restoreComfort(undefined, 20.5), {setpointC: 20.5, fromSetting: 20.5});
  // Changed in Home Assistant, the setting unchanged: kept.
  assert.deepEqual(restoreComfort({setpointC: 22, fromSetting: 20.5}, 20.5), {setpointC: 22, fromSetting: 20.5});
  // The setting changed in the editor: the setting.
  assert.deepEqual(restoreComfort({setpointC: 22, fromSetting: 20.5}, 19), {setpointC: 19, fromSetting: 19});
});
