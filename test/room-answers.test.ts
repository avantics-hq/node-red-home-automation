"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import type {LightCommandMessage} from "../lib/light-contract";
import type {RequestAnswer} from "../lib/request-core";
import {ROOM_CONFIRM_MS, roomRequestWakeAt, transitionRoom, type RoomConfig, type RoomMessage, type RoomState} from "../lib/room-controller";

const at = (seconds: number) => Date.parse("2026-11-27T20:00:00Z") + seconds * 1000;
const lounge: RoomConfig = {area: "lounge", displayName: "", initialTransitionSeconds: 1, targets: [{id: "main"}, {id: "lamp"}]};

// A room whose lights answer as an adapter does: each report shows the
// room's last command to it (showsLast, with its id) unless told otherwise.
function room() {
  let state: RoomState | undefined;
  const answers: Array<[string, string, string | null]> = [];
  const commands: LightCommandMessage[] = [];
  let last: ReturnType<typeof transitionRoom> | undefined;
  function send(msg: RoomMessage, seconds: number) {
    last = transitionRoom(state, msg, lounge, at(seconds));
    state = last.state;
    answers.push(...last.answers.map(({requestId, outcome, reason}: RequestAnswer) => [requestId, outcome, reason] as [string, string, string | null]));
    for (const command of last.commands) if (command.kind === "command") commands.push(command);
    return last;
  }
  // The light reports: by default, what the room last sent it.
  function report(target: string, seconds: number, reading: {on?: boolean; brightnessPct?: number; showsLast?: boolean} = {}) {
    const sent = [...commands].reverse().find((command) => command.target === target);
    const on = reading.on ?? sent?.state === "ON";
    const showsLast = reading.showsLast ?? (sent !== undefined && on === (sent.state === "ON"));
    return send({light: {kind: "observed", target, on, fields: ["brightness"], showsLast, observedAt: new Date(at(seconds)).toISOString(),
      ...(reading.brightnessPct !== undefined ? {brightnessPct: reading.brightnessPct} : {}),
      ...(showsLast && sent ? {id: sent.id} : {})}}, seconds);
  }
  // Both lights off, as they first report.
  report("main", 0, {on: false, showsLast: false});
  report("lamp", 0, {on: false, showsLast: false});
  return {send, report, answers, commands, state: () => state!, last: () => last!};
}
const intent = (fields: Record<string, unknown>): RoomMessage => ({lighting: {kind: "intent", source: "flow", ...fields}});

test("a room answers a request once every light it commanded reports the power asked; without an ID, nothing is answered", () => {
  const lights = room();
  lights.send(intent({targets: ["main", "lamp"], state: "ON", requestId: "evening-1"}), 1);
  assert.deepEqual(lights.answers, [["evening-1", "accepted", null]]);
  assert.equal(roomRequestWakeAt(lights.state()), at(1) + ROOM_CONFIRM_MS, "its deadline");
  lights.report("main", 2);
  assert.equal(lights.answers.length, 1, "one light still to report");
  lights.report("lamp", 2);
  assert.deepEqual(lights.answers.at(-1), ["evening-1", "done", null]);
  assert.deepEqual(lights.state().requests, []);
  assert.equal(roomRequestWakeAt(lights.state()), null);
  // The answer's shape: no generation for a room.
  lights.send(intent({targets: ["main"], state: "OFF", requestId: "evening-2"}), 3);
  assert.deepEqual(lights.last().answers[0], {requestId: "evening-2", outcome: "accepted", reason: null, generation: null, at: new Date(at(3)).toISOString()});

  const quiet = room();
  quiet.send(intent({targets: ["main"], state: "ON"}), 1);
  quiet.report("main", 2);
  assert.deepEqual(quiet.answers, [], "without a requestId, as before");
  assert.equal(quiet.commands.length, 1);
});

test("failed by its deadline: unavailable when a light is offline, else not-confirmed; a person's change first: manual_override", () => {
  const silent = room();
  silent.send(intent({targets: ["main"], state: "ON", requestId: "r1"}), 1);
  silent.send({lighting: {kind: "tick"}}, 1 + ROOM_CONFIRM_MS / 1000);
  assert.deepEqual(silent.answers.at(-1), ["r1", "failed", "not-confirmed"]);
  // A late report after the deadline changes nothing more.
  silent.report("main", 30);
  assert.equal(silent.answers.length, 2);

  const offline = room();
  offline.send({light: {kind: "availability", target: "lamp", online: false}}, 1);
  offline.send(intent({targets: ["main", "lamp"], state: "ON", requestId: "r2"}), 1);
  offline.report("main", 2);
  offline.send({lighting: {kind: "tick"}}, 10);
  assert.deepEqual(offline.answers.at(-1), ["r2", "failed", "unavailable"]);

  // Someone else's command on the light, or a change it didn't cause, before it confirms.
  for (const change of [
    {light: {kind: "external", target: "main", state: "OFF", setsValues: false, observedAt: new Date(at(2)).toISOString()}},
    {lighting: {kind: "intent", targets: ["main"], state: "OFF", source: "wall", person: true}}
  ] as RoomMessage[]) {
    const changed = room();
    changed.send(intent({targets: ["main"], state: "ON", requestId: "r3"}), 1);
    changed.send(change, 2);
    assert.deepEqual(changed.answers.at(-1), ["r3", "failed", "manual_override"], JSON.stringify(change));
  }
  // A later command for the other power from anyone else: superseded.
  const overtaken = room();
  overtaken.send(intent({targets: ["main"], state: "ON", requestId: "r4"}), 1);
  overtaken.send(intent({targets: ["main"], state: "OFF", source: "motion"}), 2);
  assert.deepEqual(overtaken.answers.at(-1), ["r4", "superseded", null]);
});

test("rejected with why: held by another owner, not in this room, an unknown state, an ID it can't use; another room's isn't answered", () => {
  const lights = room();
  lights.send(intent({targets: ["main", "lamp"], state: "OFF", owner: "scene:Film"}), 1);
  const before = lights.commands.length;
  lights.send(intent({targets: ["main", "lamp"], state: "ON", source: "motion", requestId: "m1"}), 2);
  assert.deepEqual(lights.answers.at(-1), ["m1", "rejected", "held-by"]);
  lights.send(intent({targets: ["porch"], state: "ON", requestId: "m2"}), 2);
  assert.deepEqual(lights.answers.at(-1), ["m2", "rejected", "not-in-room"]);
  lights.send(intent({targets: ["main"], state: "DIM", requestId: "m3"}), 2);
  assert.deepEqual(lights.answers.at(-1), ["m3", "rejected", "unknown-state"]);
  for (const requestId of ["bad id", 7]) {
    const refused = lights.send(intent({targets: ["main"], state: "ON", owner: "scene:Film", requestId}), 2);
    const said = refused.traces.filter((entry) => (entry as {notice?: unknown}).notice);
    assert.deepEqual(said.map(({reason}) => reason), ["invalid-request-id"], "said: a warning and a status note");
    assert.ok(refused.traces.every(({reason}) => reason === "invalid-request-id"), "nothing else done");
  }
  assert.deepEqual(lights.answers.at(-1), ["bad id", "rejected", "invalid-request-id"], "a number can't be answered");
  assert.equal(lights.commands.length, before, "none acted on");
  const other = lights.send(intent({area: "Study", targets: ["main"], state: "ON", requestId: "m4"}), 2);
  assert.deepEqual([other.answers, other.traces.map(({reason}) => reason)], [[], ["other-area"]]);
});

test("done at once when nothing needed sending; partial when the room's rules left lights out; held beneath a newer owner", () => {
  const lights = room();
  lights.send({light: {kind: "external", target: "lamp", state: "ON", setsValues: true, observedAt: new Date(at(1)).toISOString()}}, 1);
  // preserveManual leaves the lamp, a person's; main is set.
  lights.send(intent({targets: ["main", "lamp"], state: "ON", owner: "activity", preserveManual: true, requestId: "film-1"}), 2);
  assert.deepEqual(lights.commands.map(({target}) => target), ["main"]);
  const partial = lights.last().traces.find(({event, outcome}) => event === "request" && outcome === "partial");
  assert.deepEqual(partial?.details.skipped, ["lamp"]);
  lights.report("main", 3);
  assert.deepEqual(lights.answers.at(-1), ["film-1", "done", "partial"]);
  // updateOnOnly with every light off: nothing to send, done at once.
  const off = room();
  off.send(intent({targets: ["main"], state: "ON", updateOnOnly: true, requestId: "u1"}), 1);
  assert.deepEqual([off.answers, off.commands], [[["u1", "done", "partial"]], []]);
  // Beneath a newer owner: kept for when it lets go, done.
  lights.send(intent({targets: ["main"], state: "OFF", owner: "scene:Night", requestId: "n1"}), 4);
  lights.report("main", 4);
  lights.send(intent({targets: ["main"], state: "ON", owner: "activity", values: {brightnessPct: 40}, requestId: "film-2"}), 5);
  assert.deepEqual(lights.answers.at(-1), ["film-2", "done", "held"]);
});

test("a release is done once the lights it handed back confirm, or at once when it held nothing", () => {
  const lights = room();
  lights.send(intent({targets: ["main"], state: "ON", owner: "scene:Film"}), 1);
  lights.report("main", 1);
  lights.send({lighting: {kind: "release", owner: "scene:Film", targets: ["main"], requestId: "rel-1"}}, 2);
  assert.deepEqual(lights.answers.at(-1), ["rel-1", "accepted", null]);
  lights.report("main", 2);
  assert.deepEqual(lights.answers.at(-1), ["rel-1", "done", null]);
  lights.send({lighting: {kind: "release", owner: "scene:Film", targets: ["main"], requestId: "rel-2"}}, 3);
  assert.deepEqual(lights.answers.at(-1), ["rel-2", "done", null], "held nothing");
});

test("an owner asking again: a light still showing its spec gets no command, one a person changed is taken back, one on its way is waited on", () => {
  const lights = room();
  const scene = intent({targets: ["main", "lamp"], state: "ON", owner: "scene:Bath", values: {brightnessPct: 30}});
  lights.send({...scene, lighting: {...scene.lighting, requestId: "bath-1"}}, 1);
  // A repeat before the lights report: nothing sent again; it waits on the first's commands, joined.
  lights.send({...scene, lighting: {...scene.lighting, requestId: "bath-2"}}, 1);
  assert.equal(lights.commands.length, 2);
  assert.deepEqual(lights.answers, [["bath-1", "accepted", null], ["bath-2", "accepted", null]]);
  lights.report("main", 2);
  lights.report("lamp", 2);
  assert.deepEqual(lights.answers.slice(2), [["bath-1", "done", null], ["bath-2", "done", null]]);

  // Both still show it: no command, done at once.
  lights.send({...scene, lighting: {...scene.lighting, requestId: "bath-3"}}, 3);
  assert.deepEqual([lights.commands.length, lights.answers.at(-1)], [2, ["bath-3", "done", null]]);
  // A person dims the lamp (its report no longer shows the room's command): only the lamp is set again.
  lights.report("lamp", 4, {on: true, brightnessPct: 80, showsLast: false});
  lights.send({...scene, lighting: {...scene.lighting, requestId: "bath-4"}}, 5);
  assert.deepEqual(lights.commands.slice(2).map(({target, state, brightnessPct}) => [target, state, brightnessPct]), [["lamp", "ON", 30]]);
  lights.report("lamp", 5);
  assert.deepEqual(lights.answers.at(-1), ["bath-4", "done", null]);
  // A different spec from the same owner is sent.
  lights.send(intent({targets: ["main"], state: "ON", owner: "scene:Bath", values: {brightnessPct: 50}}), 6);
  assert.deepEqual(lights.commands.at(-1)?.brightnessPct, 50);
  // A non-owner intent acts as before, every time.
  const flow = room();
  flow.send(intent({targets: ["main"], state: "ON"}), 1);
  flow.report("main", 1);
  flow.send(intent({targets: ["main"], state: "ON", requestId: "f1"}), 2);
  assert.equal(flow.commands.length, 2);
});
