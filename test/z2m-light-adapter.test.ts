"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import type {LightCommandMessage} from "../lib/light-contract";
import {
  normaliseZ2mLightConfig,
  parseZ2mTargetTopics,
  transitionZ2mLight,
  z2mLightPayload,
  type Z2mLightState
} from "../lib/z2m-light-adapter";
import {publishRoom} from "../lib/room-publishing";

const config = normaliseZ2mLightConfig({target: "ceiling", baseTopic: "z2m", friendlyName: "test-light"});
const group = {...config, group: true};
const at = (seconds: number) => new Date(Date.parse("2026-11-27T12:00:00Z") + seconds * 1000);
const command = (fields: Partial<LightCommandMessage>): {light: LightCommandMessage} =>
  ({light: {kind: "command", target: "ceiling", state: "ON", source: "motion", id: "c1", ...fields}});

test("commands become Zigbee2MQTT's /set payloads, field for field and in the order the room built them before 6.0", () => {
  // Styled: brightness, colour temperature, then the transition.
  assert.equal(JSON.stringify(z2mLightPayload(command({brightnessPct: 25, colorTempKelvin: 2500, transitionSeconds: 1}).light)),
    '{"state":"ON","brightness":64,"color_temp":400,"transition":1}');
  assert.equal(JSON.stringify(z2mLightPayload(command({state: "OFF", brightnessPct: 50}).light)), '{"state":"OFF"}');
  // The contract's colour, as Zigbee2MQTT's hue and saturation (L3).
  assert.equal(JSON.stringify(z2mLightPayload(command({colour: {hue: 210, saturation: 80}, brightnessPct: 40, transitionSeconds: 3}).light)),
    '{"state":"ON","brightness":102,"color":{"hue":210,"saturation":80},"transition":3}');
  assert.equal(JSON.stringify(z2mLightPayload(command({}).light)), '{"state":"ON"}');
  // 0 % is the dimmest, not off; rounding as before (a mired of exactly n.5 rounds up).
  assert.equal(z2mLightPayload(command({brightnessPct: 0}).light).brightness, 1);
  assert.equal(z2mLightPayload(command({colorTempKelvin: 2000}).light).color_temp, 500);

  const sent = transitionZ2mLight(undefined, command({brightnessPct: 25}), config, at(0));
  assert.deepEqual(sent.publications, [{topic: "z2m/test-light/set", payload: {state: "ON", brightness: 64}, retain: false}]);
  // What became of it (6.8): published.
  assert.deepEqual(sent.readings, [{kind: "command_result", target: "ceiling", id: "c1", ok: true}]);
  // Another light's command: nothing at all.
  const other = transitionZ2mLight(sent.state, {light: {...command({}).light, target: "lamp"}}, config, at(1));
  assert.deepEqual([other.publications, other.readings, other.ignored], [[], [], true]);
});

test("reports become readings: neutral values, the fields it reports, and whether it shows the last command", () => {
  let state = transitionZ2mLight(undefined, command({brightnessPct: 25, colorTempKelvin: 2500, transitionSeconds: 1}), config, at(0)).state;
  const report = (payload: unknown, seconds: number) => transitionZ2mLight(state, {topic: "z2m/test-light", payload: JSON.stringify(payload)}, config, at(seconds));
  let result = report({state: "ON", brightness: 64, color_temp: 400, linkquality: 80}, 1);
  assert.deepEqual(result.readings, [{kind: "observed", target: "ceiling", on: true, brightnessPct: 64 * 100 / 254, colorTempKelvin: 2500,
    fields: ["brightness", "colorTemp"], showsLast: true, observedAt: at(1).toISOString(), id: "c1"}], "it shows command c1, and names it (6.8)");
  state = result.state;
  result = report({state: "ON", brightness: 120, color_temp: 400}, 2);
  assert.equal((result.readings[0] as {showsLast: boolean}).showsLast, false, "someone else's level");
  // An on/off-only light reports no values at all.
  const plain = transitionZ2mLight(undefined, {topic: "z2m/test-light", payload: {state: "OFF"}}, config, at(3));
  assert.deepEqual(plain.readings, [{kind: "observed", target: "ceiling", on: false, fields: [], showsLast: false, observedAt: at(3).toISOString()}]);
  assert.deepEqual(transitionZ2mLight(undefined, {topic: "z2m/test-light", payload: {linkquality: 3}}, config, at(3)).readings, [], "no state");
});

test("only the room's restyles are skipped when the light already shows them, answered with the last report's time and no echo entry", () => {
  let state = transitionZ2mLight(undefined, {topic: "z2m/test-light", payload: {state: "ON", brightness: 64, color_temp: 400}}, config, at(0)).state;
  const restyle = transitionZ2mLight(state, command({brightnessPct: 25, colorTempKelvin: 2500, transitionSeconds: 60, restyle: true, id: "r1"}), config, at(30));
  assert.deepEqual(restyle.publications, []);
  assert.deepEqual(restyle.readings, [{kind: "skipped", target: "ceiling", id: "r1", observedAt: at(0).toISOString()}]);
  assert.deepEqual(restyle.state.expected, [], "nothing to wait for");
  // The same values not as a restyle (an intent, or a restyle after someone else's bare ON): always sent.
  const intent = transitionZ2mLight(state, command({brightnessPct: 25, colorTempKelvin: 2500, transitionSeconds: 1, id: "i1"}), config, at(30));
  assert.equal(intent.publications.length, 1);
  // A restyle to a different level, or of a light that is off, is sent.
  assert.equal(transitionZ2mLight(state, command({brightnessPct: 30, colorTempKelvin: 2500, transitionSeconds: 60, restyle: true}), config, at(30)).publications.length, 1);
  state = transitionZ2mLight(state, {topic: "z2m/test-light", payload: {state: "OFF", brightness: 64, color_temp: 400}}, config, at(31)).state;
  assert.equal(transitionZ2mLight(state, command({brightnessPct: 25, colorTempKelvin: 2500, transitionSeconds: 60, restyle: true}), config, at(32)).publications.length, 1);
});

test("its own echo is its own; a bare ON or OFF changed on the way is its own; anything else is someone else's", () => {
  const sent = transitionZ2mLight(undefined, command({brightnessPct: 25, transitionSeconds: 1, id: "c7"}), config, at(0));
  const seen = (state: Z2mLightState, payload: unknown, seconds: number, extra: Record<string, unknown> = {}) =>
    transitionZ2mLight(state, {topic: "z2m/test-light/set", payload: JSON.stringify(payload), ...extra}, config, at(seconds));
  // Exact, then the same again (a duplicate delivery): ours both times.
  let result = seen(sent.state, {transition: 1, brightness: 64, state: "ON"}, 0.1);
  assert.deepEqual(result.readings, []);
  assert.deepEqual(seen(result.state, {state: "ON", brightness: 64, transition: 1}, 0.2).readings, []);
  // Cut to a bare ON on the way: ours, changed.
  result = seen(sent.state, {state: "ON"}, 0.1);
  assert.deepEqual(result.readings, [{kind: "echo-changed", target: "ceiling", id: "c7", state: "ON"}]);
  // Any ON while its own ON hasn't come back counts as its own, changed, as the room's rule always was.
  assert.equal(seen(sent.state, {state: "ON", brightness: 10}, 0.1).readings[0]?.kind, "echo-changed");
  // Someone else's: once its own has come back, with values or bare; a different power; or after the window.
  const echoed = seen(sent.state, {state: "ON", brightness: 64, transition: 1}, 0.1).state;
  assert.deepEqual(seen(echoed, {state: "ON", brightness: 10}, 0.2).readings,
    [{kind: "external", target: "ceiling", state: "ON", setsValues: true, observedAt: at(0.2).toISOString()}]);
  assert.deepEqual(seen(sent.state, {state: "OFF"}, 0.1).readings[0], {kind: "external", target: "ceiling", state: "OFF", setsValues: false, observedAt: at(0.1).toISOString()});
  assert.equal(seen(sent.state, {state: "ON"}, 6).readings[0]?.kind, "external", "after the 5-second window");
  assert.deepEqual(seen(sent.state, {state: "ON", brightness: 10}, 0.1, {retain: true}).readings, [], "retained: ignored");
});

test("availability is passed on, a group's too (#449); a group isn't asked to report", () => {
  const online = transitionZ2mLight(undefined, {topic: "z2m/test-light/availability", payload: '{"state":"offline"}'}, config, at(0));
  assert.deepEqual(online.readings, [{kind: "availability", target: "ceiling", online: false}]);
  assert.deepEqual(transitionZ2mLight(undefined, {topic: "z2m/test-light/availability", payload: "online"}, config, at(0)).readings,
    [{kind: "availability", target: "ceiling", online: true}]);
  assert.deepEqual(transitionZ2mLight(undefined, {light: {kind: "observe", target: "ceiling"}}, config, at(0)).publications,
    [{topic: "z2m/test-light/get", payload: {state: ""}, retain: false}]);

  // A group: the same commands; no /get; its state (Zigbee2MQTT's own) as a reading.
  const groupCommand = transitionZ2mLight(undefined, command({brightnessPct: 25}), group, at(0));
  assert.deepEqual(groupCommand.publications, [{topic: "z2m/test-light/set", payload: {state: "ON", brightness: 64}, retain: false}]);
  const observed = transitionZ2mLight(undefined, {light: {kind: "observe", target: "ceiling"}}, group, at(0));
  assert.deepEqual([observed.publications, observed.readings, observed.traces.map(({reason}) => reason)], [[], [], ["group-has-no-get"]]);
  const reported = transitionZ2mLight(groupCommand.state, {topic: "z2m/test-light", payload: {state: "ON", brightness: 64}}, group, at(0.05));
  assert.equal((reported.readings[0] as {showsLast: boolean}).showsLast, true, "Zigbee2MQTT's own group state follows the command at once");
  // Asked again at a startup, it still says nothing: Zigbee2MQTT sends the group's state as it changes.
  assert.deepEqual(transitionZ2mLight(reported.state, {light: {kind: "observe", target: "ceiling"}}, group, at(1)).readings, []);
  // An activity's refresh is answered from that report (#262), with no /get.
  const asked = transitionZ2mLight(reported.state, {light: {kind: "observe", target: "ceiling", refresh: true}}, group, at(1));
  assert.deepEqual(asked.publications, []);
  assert.deepEqual(asked.readings.map((reading) => [reading.kind, (reading as {observedAt?: string}).observedAt]), [["observed", at(1).toISOString()]]);
  // Its availability, with Zigbee2MQTT's availability on, as a light's: offline, then online.
  const groupOffline = transitionZ2mLight(reported.state, {topic: "z2m/test-light/availability", payload: '{"state":"offline"}'}, group, at(2));
  assert.deepEqual(groupOffline.readings, [{kind: "availability", target: "ceiling", online: false}]);
  assert.equal(groupOffline.state.online, false);
  const groupOnline = transitionZ2mLight(groupOffline.state, {topic: "z2m/test-light/availability", payload: "online"}, group, at(3));
  assert.deepEqual(groupOnline.readings, [{kind: "availability", target: "ceiling", online: true}]);
  // A group with availability off never reports one: its state stays unknown, never offline.
  assert.equal(reported.state.online, null);
});

test("a group's retained state, as Zigbee2MQTT's per-group retain keeps it, is read at a restart", () => {
  // Nothing saved: the node has just started, and the MQTT in node's
  // subscription brings the broker's retained state first.
  const restarted = transitionZ2mLight(undefined, {topic: "z2m/test-light", payload: {state: "ON", brightness: 64}, retain: true}, group, at(0));
  assert.deepEqual(restarted.readings.map((reading) => [reading.kind, (reading as {on?: boolean}).on]), [["observed", true]]);
  assert.equal((restarted.readings[0] as {showsLast: boolean}).showsLast, false, "no command sent yet");
});

test("settings, and reading a 5.x room target's topics", () => {
  assert.throws(() => normaliseZ2mLightConfig({friendlyName: "x"}), /target is required/);
  assert.throws(() => normaliseZ2mLightConfig({target: "a", friendlyName: ""}), /friendly name is required/);
  assert.throws(() => normaliseZ2mLightConfig({target: "a", friendlyName: "x/#"}), /\+ or #/);
  assert.equal(normaliseZ2mLightConfig({target: "a", friendlyName: "x"}).baseTopic, "zigbee2mqtt");
  assert.equal(normaliseZ2mLightConfig({target: "a", friendlyName: "x", group: "true"}).group, true);
  assert.deepEqual(parseZ2mTargetTopics("z2m/test/light", "z2m/test/light/set"), {baseTopic: "z2m", friendlyName: "test/light"});
  assert.equal(parseZ2mTargetTopics("home/light/state", "home/light/command"), null, "not Zigbee2MQTT's shape: set up by hand");
  assert.equal(parseZ2mTargetTopics("ceiling", "ceiling/set"), null);
});

test("a group's refresh observe is answered from its last report, stamped when asked; with none yet, or at startup, still nothing (#262)", () => {
  // The group's state, retained at a restart or seen since.
  const retained = transitionZ2mLight(undefined, {topic: "z2m/test-light", payload: {state: "ON", brightness: 127, color_temp: 370}, retain: true}, group, at(0));
  const refresh = transitionZ2mLight(retained.state, {light: {kind: "observe", target: "ceiling", refresh: true}}, group, at(300));
  assert.deepEqual(refresh.publications, [], "a group has no /get");
  assert.equal(refresh.readings.length, 1);
  const reading = refresh.readings[0] as {kind: string; on: boolean; brightnessPct: number; colorTempKelvin: number; observedAt: string};
  assert.deepEqual([reading.kind, reading.on, Math.round(reading.brightnessPct), Math.round(reading.colorTempKelvin)], ["observed", true, 50, 2703]);
  // Current as of the refresh, so activity lighting's confirmation isn't stale.
  assert.equal(reading.observedAt, at(300).toISOString());
  assert.equal(refresh.traces.at(-1)?.reason, "group-last-report");
  // Another light's observe is still not this one's.
  assert.equal(transitionZ2mLight(retained.state, {light: {kind: "observe", target: "other", refresh: true}}, group, at(300)).ignored, true);
  // The room's startup observe (no refresh): unchanged, nothing.
  assert.deepEqual(transitionZ2mLight(retained.state, {light: {kind: "observe", target: "ceiling"}}, group, at(300)).readings, []);
  // A device light's refresh is asked with /get as ever.
  assert.deepEqual(transitionZ2mLight(undefined, {light: {kind: "observe", target: "ceiling", refresh: true}}, config, at(0)).publications,
    [{topic: "z2m/test-light/get", payload: {state: ""}, retain: false}]);
  // No report yet: unchanged, nothing to answer.
  const none = transitionZ2mLight(undefined, {light: {kind: "observe", target: "ceiling", refresh: true}}, group, at(0));
  assert.deepEqual([none.readings, none.traces.map(({reason}) => reason)], [[], ["group-has-no-get"]]);
});

test("an activity's refresh reaches each light it names through the room; a group answers from its report, a device is asked (#262, #272)", () => {
  const roomConfig = {topicRoot: "home", area: "test", displayName: "Test", initialTransitionSeconds: 1, publishState: false, discovery: false,
    targets: [{id: "ceiling"}, {id: "lamp"}]};
  const lamp = normaliseZ2mLightConfig({target: "lamp", baseTopic: "z2m", friendlyName: "test-lamp"});
  // The group has reported (retained at start); the lamp is a device.
  const ceiling = transitionZ2mLight(undefined, {topic: "z2m/test-light", payload: {state: "ON", brightness: 64}, retain: true}, group, at(0)).state;
  const room = publishRoom(undefined, {lighting: {kind: "observe", targets: ["ceiling", "lamp", "hall"]}}, roomConfig, at(30));
  assert.deepEqual(room.commands, [{kind: "observe", target: "ceiling", refresh: true}, {kind: "observe", target: "lamp", refresh: true}]);
  // A light the room doesn't have: not asked, and traced for the node to say.
  assert.deepEqual(room.traces.filter(({reason}) => reason === "unknown-observe-target").map(({details}) => details.target), ["hall"]);
  const answers = room.commands.map((light) => ({
    ceiling: transitionZ2mLight(ceiling, {light}, group, at(30)),
    lamp: transitionZ2mLight(undefined, {light}, lamp, at(30))
  }[(light as {target: string}).target]!));
  assert.deepEqual(answers[0]!.readings.map((reading) => [reading.kind, (reading as {observedAt?: string}).observedAt]), [["observed", at(30).toISOString()]]);
  assert.deepEqual(answers[1]!.publications, [{topic: "z2m/test-lamp/get", payload: {state: ""}, retain: false}]);
});

test("a group answers a refresh only from a report received since this start, not one restored from before a restart (#262 G1)", () => {
  // Reported ON at 0 s, then Node-RED restarts at 3 hours with a context store: the state comes back as saved.
  const before = transitionZ2mLight(undefined, {topic: "z2m/test-light", payload: {state: "ON", brightness: 127}}, group, at(0)).state;
  const restored = JSON.parse(JSON.stringify(before));
  const restarted = {...group, startedAt: at(3 * 3600).getTime()};
  const refresh = {light: {kind: "observe", target: "ceiling", refresh: true}};
  const stale = transitionZ2mLight(restored, refresh, restarted, at(3 * 3600 + 60));
  assert.deepEqual([stale.readings, stale.traces.at(-1)?.reason], [[], "group-has-no-get"], "the lights may have changed while it was down");
  // The retained state, delivered as the node subscribes after the start, counts.
  const retained = transitionZ2mLight(restored, {topic: "z2m/test-light", payload: {state: "OFF"}, retain: true}, restarted, at(3 * 3600 + 1));
  const answered = transitionZ2mLight(retained.state, refresh, restarted, at(3 * 3600 + 60));
  assert.deepEqual(answered.readings.map((reading) => [reading.kind, (reading as {on?: boolean}).on]), [["observed", false]]);
});
