"use strict";

import assert from "node:assert/strict";
import test from "node:test";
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
  const added = entries.slice(2);
  assert.deepEqual(added.map(([topic]) => topic), ["homeassistant/sensor/nrha_h1_heating_mode/config",
    "homeassistant/binary_sensor/nrha_h1_heating_boost/config", "homeassistant/sensor/nrha_h1_heating_boost_minutes_left/config"]);
  const [mode, boost, minutes] = added.map(([, entity]) => entity);
  assert.deepEqual([mode.name, mode.device_class, mode.options, mode.state_topic], ["Mode", "enum", ["auto", "heat", "off"], "home/house/heating/mode/state"]);
  assert.deepEqual([boost.name, boost.state_topic, boost.payload_on, boost.payload_off], ["Boost", "home/house/heating/boost/state", "ON", "OFF"]);
  assert.deepEqual([minutes.name, minutes.device_class, minutes.unit_of_measurement, minutes.state_topic],
    ["Boost minutes left", "duration", "min", "home/house/heating/boost-minutes-left/state"]);
  // Nothing that changes anything: no command topic on any entity, and no climate entity.
  assert.ok(entries.every(([topic, entity]) => !("command_topic" in entity) && !topic.includes("/climate/")));
  const states = (reading: Record<string, unknown> | null) =>
    heatingStateOutputs(config, shownReport({reading, online: true, lastReportedAt: t(0)}, Date.parse(t(0)), 0)).slice(2).map(({payload}) => payload);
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
  assert.deepEqual(cylinderInput({source: "temperature", payload: 52.5}), {temperatureC: 52.5});
  assert.deepEqual(cylinderInput({payload: 48}), {temperatureC: 48});
  assert.deepEqual(cylinderInput({source: "temperature", payload: "52"}), {refused: "not-a-number"});
  assert.deepEqual(cylinderInput({source: "temperature", payload: Number.NaN}), {refused: "not-a-number"});
  assert.deepEqual(cylinderInput({payload: Infinity}), {refused: "not-a-number"});
  assert.deepEqual(cylinderInput({source: "humidity", payload: 40}), {refused: "wrong-source", source: "humidity"});
  // msg.heating, or nothing like a temperature: not one.
  assert.equal(cylinderInput({heating: {kind: "observed"}, payload: 1}), null);
  assert.equal(cylinderInput({payload: "on"}), null);
  const taken = transitionCylinder(undefined, 52.5, t(4), "water", ["mode", "running"]);
  assert.deepEqual(taken.out, {kind: "observed", channel: "water", mode: null, running: null, cylinderTemperatureC: 52.5, cylinderObservedAt: t(4), observedAt: t(4)});
  const after = transitionChannelReport(taken.report, {kind: "observed", channel: "water", mode: "auto", running: false, temperatureC: 60, observedAt: t(5)}, "water", ["mode", "running"]);
  assert.deepEqual(after.report.cylinder, {temperatureC: 52.5, observedAt: t(4)}, "the receiver's reading leaves the cylinder's alone");
  assert.equal(after.report.reading?.temperatureC, undefined);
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
