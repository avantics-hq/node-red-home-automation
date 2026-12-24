"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {duration, heatingStatus, normaliseZ2mHeatingConfig, readableProperties, parseWeeklySchedule, reportingSummary, transitionZ2mHeating, type Z2mHeatingEvent, type Z2mHeatingState, displayedMode, weekOf} from "../lib/z2m-heating";
import {restoreWeek} from "../lib/heating-requests";

const config = normaliseZ2mHeatingConfig({baseTopic: "z2m", friendlyName: "boiler/receiver"});
const at = (minutes: number) => new Date(Date.UTC(2026, 11, 20, 12, 0) + minutes * 60_000);
const message = (topic: string, payload: unknown, retain = false): Z2mHeatingEvent => ({kind: "message", topic, payload: JSON.stringify(payload), retain});
const report = (payload: Record<string, unknown>, retain = false) => message("z2m/boiler/receiver", payload, retain);
// A two-channel receiver as Zigbee2MQTT lists it, its properties suffixed by endpoint: 7 = read, write, get; 5 = read, get.
const climate = (endpoint: string, withTemperature = true) => ({type: "climate", endpoint, features: [
  ...(withTemperature ? [{name: "local_temperature", property: `local_temperature_${endpoint}`, access: 5}] : []),
  {name: "occupied_heating_setpoint", property: `occupied_heating_setpoint_${endpoint}`, access: 7},
  {name: "system_mode", property: `system_mode_${endpoint}`, access: 7},
  {name: "running_state", property: `running_state_${endpoint}`, access: 5}
]});
const devices = (exposes: unknown[]) => message("z2m/bridge/devices", [
  {friendly_name: "Coordinator", type: "Coordinator"},
  {friendly_name: "boiler/receiver", ieee_address: "0xfake000000000001", definition: {exposes: [...exposes, {type: "numeric", property: "linkquality", access: 1}]}}
]);

function runner() {
  let state: Partial<Z2mHeatingState> | undefined;
  return (minutes: number, event: Z2mHeatingEvent) => {
    const result = transitionZ2mHeating(state, event, config, at(minutes));
    state = result.state;
    return result;
  };
}

// The fields added in 7.6 for a receiver that doesn't report a hold.
const noHold = {hold: null, holdDurationMin: null, displayMode: null, boostMinutesLeft: null};
// And the one added in 7.7, when Zigbee2MQTT doesn't send last_seen.
const notSeen = {lastSeenAt: null};
// And what follows a boost, added in 8.3: null while not boosting.
const notBoosting = {thenMode: null, thenSetpointC: null};

test("heating receiver settings: its friendly name, no default; the base topic zigbee2mqtt unless changed", () => {
  assert.deepEqual(normaliseZ2mHeatingConfig({friendlyName: " boiler "}), {baseTopic: "zigbee2mqtt", friendlyName: "boiler"});
  assert.throws(() => normaliseZ2mHeatingConfig({}), /friendly name is required/);
  assert.throws(() => normaliseZ2mHeatingConfig({friendlyName: "boiler/#"}), /\+ or #/);
});

test("on start it reads only the channel properties Zigbee2MQTT lists as readable for it: a get, never a set", () => {
  assert.deepEqual(readableProperties([climate("heat"), climate("water", false)]),
    ["local_temperature_heat", "occupied_heating_setpoint_heat", "occupied_heating_setpoint_water", "running_state_heat", "running_state_water", "system_mode_heat", "system_mode_water"]);
  const run = runner();
  run(0, {kind: "start"});
  const read = run(0, devices([climate("heat")]));
  assert.deepEqual(read.publications, [{topic: "z2m/boiler/receiver/get",
    payload: JSON.stringify({local_temperature_heat: "", occupied_heating_setpoint_heat: "", running_state_heat: "", system_mode_heat: ""})}]);
  // Once per connect: the list again asks nothing; a reconnect reads again.
  assert.deepEqual(run(1, devices([climate("heat")])).publications, []);
  run(2, {kind: "connect"});
  assert.equal(run(2, devices([climate("heat")])).publications.length, 1);
  // A property it can only report (access 1: no get bit), as some receivers expose running_state: never in the get.
  const reportOnly = {type: "climate", endpoint: "heat", features: [
    {name: "local_temperature", property: "local_temperature_heat", access: 5},
    {name: "running_state", property: "running_state_heat", access: 1}
  ]};
  assert.deepEqual(readableProperties([reportOnly]), ["local_temperature_heat"]);
  const fresh = runner();
  fresh(0, {kind: "start"});
  assert.deepEqual(fresh(0, devices([reportOnly])).publications.map(({payload}) => JSON.parse(String(payload))), [{local_temperature_heat: ""}]);
  // Not in the list, or nothing readable: nothing asked.
  const other = runner();
  other(0, {kind: "start"});
  assert.equal(other(0, message("z2m/bridge/devices", [{friendly_name: "lamp"}])).traces.at(-1)?.reason, "not-listed");
  assert.equal(other(0, devices([{type: "numeric", property: "linkquality", access: 1}])).traces.at(-1)?.reason, "nothing-readable");
});

test("reports become each channel's reading: heat and water apart, on change and the first since start; a retained one isn't", () => {
  const run = runner();
  run(0, {kind: "start"});
  let result = run(0, report({local_temperature_heat: 19.5, occupied_heating_setpoint_heat: 20, system_mode_heat: "heat", running_state_heat: "heat",
    system_mode_water: "auto", running_state_water: "idle", linkquality: 80}));
  assert.deepEqual(result.readings, [
    {kind: "observed", channel: "heat", temperatureC: 19.5, setpointC: 20, targetOff: false, mode: "heat", running: true, observedAt: at(0).toISOString(),
      ...noHold, ...notSeen, ...notBoosting, boost: false},
    {kind: "observed", channel: "water", temperatureC: null, setpointC: null, targetOff: null, mode: "auto", running: false, observedAt: at(0).toISOString(),
      ...noHold, ...notSeen, ...notBoosting, boost: false}
  ]);
  // The same again: nothing new, but it reported. Only the heat changes: only heat.
  assert.deepEqual(run(5, report({local_temperature_heat: 19.5, running_state_heat: "heat"})).readings, [{kind: "reported", channel: "heat", observedAt: at(5).toISOString(), ...notSeen}]);
  result = run(10, report({running_state_heat: "idle"}));
  assert.deepEqual(result.readings.map((r) => [r.channel, r.kind === "observed" && r.running, r.kind === "observed" && r.temperatureC]), [["heat", false, 19.5]]);
  // A retained report is old: not a reading, not a report.
  assert.deepEqual(run(11, report({running_state_heat: "heat"}, true)).readings, []);
  // A heat-only receiver: output 2 silent.
  const heatOnly = runner();
  heatOnly(0, {kind: "start"});
  assert.deepEqual(heatOnly(0, report({local_temperature_heat: 18, running_state_heat: "idle"})).readings.map((r) => r.channel), ["heat"]);
  assert.throws(() => run(12, message("z2m/boiler/receiver", "not json")), /must carry the receiver's state object/);
});

test("availability on both channels; how often it reports since start: the last, the typical (median) and the longest gap", () => {
  const run = runner();
  run(0, {kind: "start"});
  assert.deepEqual(run(0, message("z2m/boiler/receiver/availability", {state: "offline"})).readings.map((r) => [r.kind, r.channel, r.kind === "availability" && r.online]),
    [["availability", "heat", false], ["availability", "water", false]]);
  assert.equal(heatingStatus(run(0, message("z2m/boiler/receiver/availability", "online")).state, () => "").text, "waiting for a report");
  // Reports at 0, 5, 10, 32 and 37 minutes: gaps 5, 5, 22, 5.
  let state: Z2mHeatingState | undefined;
  for (const minutes of [0, 5, 10, 32, 37]) state = run(minutes, report({local_temperature_heat: 19 + minutes / 100, occupied_heating_setpoint_heat: 20, running_state_heat: "heat"})).state;
  assert.deepEqual(reportingSummary(state!), {typicalMs: 5 * 60_000, longestMs: 22 * 60_000});
  assert.equal(heatingStatus(state!, () => "12:37").text, "heat on 19.37°C → 20°C · last 12:37 · typical 5m, longest 22m");
  // A start measures afresh.
  const started = run(40, {kind: "start"}).state;
  assert.deepEqual([started.reports, reportingSummary(started).typicalMs], [0, null]);
  assert.equal(heatingStatus(run(41, message("z2m/boiler/receiver/availability", "offline")).state, () => "").text, "offline");
  assert.deepEqual([duration(45_000), duration(12 * 60_000), duration(125 * 60_000)], ["45s", "12m", "2h 5m"]);
});

test("the displayed mode: off when off, heat while boosting or holding, auto when not holding; nothing assumed", () => {
  const shown = (mode: string | null, hold: boolean | null) => displayedMode({mode, hold, holdDurationMin: null}).displayMode;
  assert.equal(shown("off", true), "off", "off is off, whatever the hold says");
  assert.equal(shown("off", null), "off");
  assert.equal(shown("emergency_heating", false), "heat", "a boost is heat");
  assert.equal(shown("emergency_heating", null), "heat");
  assert.equal(shown("heat", true), "heat", "a hold is heat");
  assert.equal(shown("auto", true), "heat");
  assert.equal(shown("heat", false), "auto", "not holding: auto, whatever the raw mode");
  assert.equal(shown("auto", false), "auto");
  assert.equal(shown("heat", null), null, "an unknown hold isn't taken as none");
  assert.equal(shown(null, true), null, "an unknown mode is unknown");
  assert.equal(shown(null, false), null);
});

test("boost is the emergency_heating mode; its minutes left are the hold duration from 1 to 360, else null", () => {
  const boost = (mode: string | null) => displayedMode({mode, hold: null, holdDurationMin: null}).boost;
  assert.deepEqual([boost("emergency_heating"), boost("heat"), boost("auto"), boost("off"), boost(null)], [true, false, false, false, null]);
  const left = (holdDurationMin: unknown) => displayedMode({mode: "emergency_heating", hold: true, holdDurationMin: holdDurationMin as number | null}).boostMinutesLeft;
  assert.deepEqual([left(0), left(1), left(30), left(360), left(361), left(65535)], [null, 1, 30, 360, null, null]);
  assert.deepEqual([left(null), left(Number.NaN), left(Infinity), left("30"), left(undefined)], [null, null, null, null, null]);
});

test("hold and its duration: read only when readable, passed on raw with the displayed mode; missing or null stay null; mode is never relabelled", () => {
  const step = runner();
  const hold = (endpoint: string, access: number) => [
    {type: "binary", name: "temperature_setpoint_hold", property: `temperature_setpoint_hold_${endpoint}`, access},
    {type: "numeric", name: "temperature_setpoint_hold_duration", property: `temperature_setpoint_hold_duration_${endpoint}`, access}];
  // Readable on heat, only published on water: the get asks for heat's.
  const read = step(0, devices([climate("heat"), climate("water", false), ...hold("heat", 7), ...hold("water", 1)]));
  const asked = Object.keys(JSON.parse(String(read.publications[0]!.payload)));
  assert.ok(asked.includes("temperature_setpoint_hold_heat") && asked.includes("temperature_setpoint_hold_duration_heat"));
  assert.ok(!asked.some((property) => property.startsWith("temperature_setpoint_hold") && property.endsWith("_water")));
  assert.ok(read.publications.every(({topic}) => !topic.endsWith("/set")));
  // A boost on heat.
  let result = step(1, report({system_mode_heat: "emergency_heating", running_state_heat: "heat", temperature_setpoint_hold_heat: true,
    temperature_setpoint_hold_duration_heat: 30, system_mode_water: "auto", running_state_water: "idle"}));
  const [heat, water] = result.readings as Array<Record<string, unknown>>;
  assert.deepEqual([heat!.mode, heat!.hold, heat!.holdDurationMin, heat!.displayMode, heat!.boost, heat!.boostMinutesLeft],
    ["emergency_heating", true, 30, "heat", true, 30]);
  // Water never said its hold: null, and its displayed mode unknown.
  assert.deepEqual([water!.mode, water!.hold, water!.holdDurationMin, water!.displayMode, water!.boost, water!.boostMinutesLeft],
    ["auto", null, null, null, false, null]);
  // The boost ends: back to the schedule, hold off, the duration 0. A change, passed on.
  result = step(2, report({system_mode_heat: "heat", temperature_setpoint_hold_heat: false, temperature_setpoint_hold_duration_heat: 0}));
  assert.deepEqual(result.readings.map((reading) => [reading.kind, (reading as Record<string, unknown>).displayMode, (reading as Record<string, unknown>).boostMinutesLeft]),
    [["observed", "auto", null]]);
  assert.equal((result.readings[0] as Record<string, unknown>).mode, "heat", "the raw mode, as it was");
  // A report without the hold keeps it; one that reports it null makes it unknown.
  result = step(3, report({local_temperature_heat: 19}));
  assert.equal((result.readings[0] as Record<string, unknown>).hold, false);
  result = step(4, report({temperature_setpoint_hold_heat: null, temperature_setpoint_hold_duration_heat: "soon"}));
  assert.deepEqual([(result.readings[0] as Record<string, unknown>).hold, (result.readings[0] as Record<string, unknown>).holdDurationMin,
    (result.readings[0] as Record<string, unknown>).displayMode], [null, null, null]);
});

test("last_seen, when Zigbee2MQTT sends it, is passed on as lastSeenAt: ISO or epoch ms (#5a)", () => {
  const run = runner();
  run(0, devices([climate("heat")]));
  const seen = (payload: Record<string, unknown>, minutes: number) => (run(minutes, report(payload)).readings[0] as Record<string, unknown>).lastSeenAt;
  assert.equal(seen({running_state_heat: "heat", last_seen: "2026-12-20T11:59:00+00:00"}, 1), "2026-12-20T11:59:00.000Z");
  assert.equal(seen({running_state_heat: "idle", last_seen: Date.parse("2026-12-20T12:01:30Z")}, 2), "2026-12-20T12:01:30.000Z");
  assert.equal(seen({running_state_heat: "heat", last_seen: "not a time"}, 3), null);
});

test("the weekly schedule, as Zigbee2MQTT reports it: kept per day, and a neutral schedule reading sent when what it says changes, on a tick too (7.8)", (t) => {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
  const run = runner();
  run(0, devices([climate("heat")]));
  // at(n) is 12:00 UTC + n minutes on Sunday 20 Dec 2026.
  const schedule = {days: ["Sunday"], transitions: [{heating_setpoint: 21, time: 390}, {heating_setpoint: 16, time: 1320}, {heating_setpoint: 19, time: 1020}]};
  let result = run(1, report({weekly_schedule_heat: schedule}));
  const said = (readings: typeof result.readings) => readings.filter((reading) => reading.kind === "schedule");
  assert.deepEqual(said(result.readings), [{kind: "schedule", channel: "heat", currentSetpointC: 21, nextSetpointC: 19, nextChangeAt: "2026-12-20T17:00:00.000Z", currentOff: false, nextOff: false,
    week: null, observedAt: at(1).toISOString()}]);
  // The same again: nothing new to say.
  assert.deepEqual(said(run(2, report({weekly_schedule_heat: schedule})).readings), []);
  // Its own timer at 17:00: 19 °C now.
  result = run(300, {kind: "tick"});
  assert.deepEqual(said(result.readings).map(({currentSetpointC, nextSetpointC}) => [currentSetpointC, nextSetpointC]), [[19, 16]]);
  // Not a schedule: none.
  assert.equal(parseWeeklySchedule({days: ["someday"], transitions: [{heating_setpoint: 21, time: 390}]}), null);
  assert.equal(parseWeeklySchedule({days: ["monday"], transitions: [{heating_setpoint: 21, time: 1440}]}), null);
  assert.equal(parseWeeklySchedule("monday"), null);
});

test("a receiver's 1 °C is its off: readings and its schedule say target off with no setpoint; a real setpoint is passed as is (#393)", (t) => {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
  const run = runner();
  run(0, devices([climate("heat")]));
  const observed = (result: ReturnType<ReturnType<typeof runner>>) => result.readings.filter((reading) => reading.kind === "observed")
    .map((reading) => [(reading as {setpointC: unknown}).setpointC, (reading as {targetOff: unknown}).targetOff]);
  assert.deepEqual(observed(run(1, report({system_mode_heat: "heat", temperature_setpoint_hold_heat: false, occupied_heating_setpoint_heat: 1}))), [[null, true]]);
  assert.deepEqual(observed(run(2, report({occupied_heating_setpoint_heat: 20.5}))), [[20.5, false]]);
  // The lowest it can be set to is a setpoint, not off.
  assert.deepEqual(observed(run(3, report({occupied_heating_setpoint_heat: 5}))), [[5, false]]);
  // A schedule with an off period (1 °C): off, its setpoint null; when it changes still said. At 12:04 on Sunday, before 17:00.
  const schedule = {days: ["Sunday"], transitions: [{heating_setpoint: 1, time: 0}, {heating_setpoint: 20, time: 1020}, {heating_setpoint: 1, time: 1320}]};
  const said = run(4, report({weekly_schedule_heat: schedule})).readings.filter((reading) => reading.kind === "schedule");
  assert.deepEqual(said.map(({currentSetpointC, currentOff, nextSetpointC, nextOff, nextChangeAt}) => ({currentSetpointC, currentOff, nextSetpointC, nextOff, nextChangeAt})),
    [{currentSetpointC: null, currentOff: true, nextSetpointC: 20, nextOff: false, nextChangeAt: "2026-12-20T17:00:00.000Z"}]);
});

test("the whole week, read-only: Monday first, every day from 00:00 carried over, off not 1 °C; none until every day is read; hot water on or off", (t) => {
  const before = process.env.TZ;
  process.env.TZ = "Europe/London";
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
  const run = runner();
  run(0, devices([climate("heat")]));
  const weekSaid = (result: ReturnType<ReturnType<typeof runner>>, channel = "heat") =>
    result.readings.filter((reading) => reading.kind === "schedule" && reading.channel === channel).map((reading) => (reading as {week: unknown}).week).at(-1);
  // Weekdays: off (1 °C) at midnight, 20 at 06:30, off at 22:30. Saturday: 21 from 08:00 to 23:00. Sunday, as Zigbee2MQTT
  // sends it, out of order: 19 at 17:00, off at 23:00.
  const weekdays = {days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], transitions: [
    {heating_setpoint: 1, time: 0}, {heating_setpoint: 20, time: 390}, {heating_setpoint: 1, time: 1350}]};
  assert.equal(weekSaid(run(1, report({weekly_schedule_heat: weekdays}))), null, "not every day read yet: none");
  run(2, report({weekly_schedule_heat: {days: ["Saturday"], transitions: [{heating_setpoint: 21, time: 480}, {heating_setpoint: 1, time: 1380}]}}));
  const result = run(3, report({weekly_schedule_heat: {days: ["Sunday"], transitions: [{heating_setpoint: 1, time: 1380}, {heating_setpoint: 19, time: 1020}]}}));
  const week = weekSaid(result) as {source: string; readAt: string; days: Array<{day: string; steps: unknown[]}>};
  assert.equal(week.source, "receiver");
  assert.equal(week.readAt, at(3).toISOString());
  assert.deepEqual(week.days.map(({day}) => day), ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]);
  const off = {setpointC: null, off: true};
  // Monday's own change at 00:00: no carried step before it.
  assert.deepEqual(week.days[0]!.steps, [{from: "00:00", ...off}, {from: "06:30", setpointC: 20, off: false}, {from: "22:30", ...off}]);
  // Saturday starts with Friday's off, carried over.
  assert.deepEqual(week.days[5]!.steps, [{from: "00:00", ...off}, {from: "08:00", setpointC: 21, off: false}, {from: "23:00", ...off}]);
  // Sunday starts with Saturday's off; its changes in order.
  assert.deepEqual(week.days[6]!.steps, [{from: "00:00", ...off}, {from: "17:00", setpointC: 19, off: false}, {from: "23:00", ...off}]);
  assert.ok(week.days.every(({steps}) => (steps as Array<{setpointC: unknown}>).every(({setpointC}) => setpointC !== 1)), "never the receiver's 1 °C");
  assert.deepEqual(restoreWeek(week), week, "the contract's shape");
  // A day with no changes of its own is what the day before ended on, all day.
  const carried = weekOf("heat", {monday: [{setpointC: 20, minute: 360}], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [{setpointC: 1, minute: 1320}]},
    "2026-12-24T12:00:00.000Z");
  assert.deepEqual(carried!.days.map(({steps}) => steps), [[{from: "00:00", ...off}, {from: "06:00", setpointC: 20, off: false}],
    [{from: "00:00", setpointC: 20, off: false}], [{from: "00:00", setpointC: 20, off: false}], [{from: "00:00", setpointC: 20, off: false}],
    [{from: "00:00", setpointC: 20, off: false}], [{from: "00:00", setpointC: 20, off: false}], [{from: "00:00", setpointC: 20, off: false}, {from: "22:00", ...off}]]);
  // Hot water: on or off, with no setpoint.
  const water = weekOf("water", Object.fromEntries(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) =>
    [day, [{setpointC: 22, minute: 360}, {setpointC: 1, minute: 480}]])), "2026-12-24T12:00:00.000Z");
  assert.deepEqual(water!.days[1]!.steps, [{from: "00:00", ...off}, {from: "06:00", setpointC: null, off: false}, {from: "08:00", ...off}]);
  // Not read: none.
  assert.equal(weekOf("heat", {}, null), null);
});
