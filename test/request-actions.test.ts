"use strict";

// Each request action's message, sent to its controller's node: taken and
// answered under the requestId it was built with (or, for a controller that
// doesn't answer, acted on), with its choices read from that node's settings
// as the editor will read them.

import assert from "node:assert/strict";
import test from "node:test";
import registerTheatreActivity from "../nodes/theatre-activity-controller";
import registerTheatreStateContract from "../nodes/theatre-state-contract";
import registerCover from "../nodes/cover-controller";
import registerCoverGroup from "../nodes/cover-group";
import registerRoom from "../nodes/room-controller";
import registerCircadian from "../nodes/circadian-policy";
import registerScene from "../nodes/scene";
import {requestActions} from "../lib/request-actions";
import type {ActionArgument, ActionArgs, RequestAction} from "../lib/request-actions/action";
import {close, mqttOut, receive, runtime, withBroker} from "./helpers/node-runtime";

type Message = Record<string, unknown>;
type Envelope = Array<Message[] | Message | null>;

function action(type: string, id: string): RequestAction {
  const found = requestActions.find((controller) => controller.type === type)?.actions.find((entry) => entry.id === id);
  assert.ok(found, `${type} ${id}`);
  return found;
}

// An argument's choices from a node's settings, as the editor reads them.
function choices(argument: ActionArgument | undefined, config: Message): string[] {
  assert.ok(argument?.choicesFrom, "its choices come from the node");
  const value = JSON.parse(String(config[argument.choicesFrom.setting])) as unknown;
  if (argument.choicesFrom.read === "keys") return Object.keys(value as object);
  if (argument.choicesFrom.read === "ids") return (value as Array<{id: string}>).map(({id}) => id);
  return value as string[];
}

const argument = (entry: RequestAction, name: string) => entry.arguments.find((candidate) => candidate.name === name);

// What a node sent on one output, across its sends.
function output(sent: unknown[], index: number): Message[] {
  return (sent as Envelope[]).flatMap((envelope) => {
    const port = envelope[index];
    return port === null || port === undefined ? [] : Array.isArray(port) ? port : [port];
  });
}

function answersTo(sent: unknown[], index: number, requestId: string): Array<{outcome: string; reason: string | null}> {
  return output(sent, index).map(({answer}) => answer as {requestId: string; outcome: string; reason: string | null} | undefined)
    .filter((answer) => answer?.requestId === requestId).map((answer) => ({outcome: answer!.outcome, reason: answer!.reason}));
}

test("theatre: an activity request goes through the state contract, and the activity controller answers it under its ID", async (t) => {
  const settings = {area: "room", displayName: "Room", baseTopic: "home/room/theatre", discoveryPrefix: "homeassistant", activities: "[\"off\",\"tv\"]"};
  const {config, broker} = withBroker(settings);
  const contract = new (runtime(registerTheatreStateContract).Constructor)(config);
  const controller = new (runtime(registerTheatreActivity).Constructor)({area: "room", freshnessMs: 30000, activityProfiles: JSON.stringify({
    off: {display: {mode: "off"}, avr: {power: "off"}, source: {action: "deactivate", readiness: "optional"}, lighting: {profile: "off"}, backlighting: {power: "off"}},
    tv: {display: {mode: "tv"}, avr: {power: "on", source: "shield"}, source: {action: "activate", sourceId: "streamer", readiness: "required"}, lighting: {profile: "tv"}, backlighting: {power: "on"}}
  })});
  t.after(() => close(contract));
  t.after(() => close(controller));
  broker.connect();
  const activity = action("home-theatre-state-contract", "activity");
  assert.deepEqual(choices(argument(activity, "activity"), settings), ["off", "tv"]);

  const intents = output(await receive(contract, activity.build({activity: "tv"}, "bedtime-1.1")), 0);
  assert.equal(intents.length, 1, "passed on to the activity controller");
  const sent = await receive(controller, intents[0]!);
  assert.deepEqual(answersTo(sent, 1, "bedtime-1.1"), [{outcome: "accepted", reason: null}]);
  assert.ok(output(sent, 0).length > 0, "it commands the theatre's targets");

  // One it doesn't have is rejected by the contract, under its ID, on Last request.
  const unknown = await receive(contract, activity.build({activity: "film"}, "bedtime-1.2"));
  assert.equal(output(unknown, 0).length, 0, "not passed on");
  const lastRequest = mqttOut(broker).filter(({topic}) => topic === "home/room/theatre/last-request").at(-1)?.payload as Message | undefined;
  assert.deepEqual([lastRequest?.requestId, lastRequest?.outcome, lastRequest?.reason], ["bedtime-1.2", "rejected", "unknown-activity"]);
});

test("cover: open, close, stop, a position and a preset are each answered under the request's ID; a person's hold refuses one sent respecting it", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: Date.parse("2026-12-27T21:00:00Z")});
  const settings = {id: "actions-cover", presets: "{\"partial\":60}"};
  const node = new (runtime(registerCover).Constructor)(settings);
  t.after(() => close(node));
  const command = (sent: unknown[]) => output(sent, 0).map(({cover_command: entry}) => entry as {operation: string; position?: number})[0];
  const observed = (position: number) => {
    t.mock.timers.tick(1000);
    return receive(node, {cover: {kind: "observed", position, motion: "stopped", observedAt: new Date().toISOString()}});
  };

  const preset = action("home-cover-controller", "preset");
  const [partial] = choices(argument(preset, "preset"), settings);
  const sent = await receive(node, preset.build({preset: partial}, "run-1.1"));
  assert.deepEqual([command(sent)?.operation, command(sent)?.position], ["set_position", 60]);
  assert.deepEqual(answersTo(sent, 1, "run-1.1"), [{outcome: "accepted", reason: null}]);
  assert.deepEqual(answersTo(await observed(60), 1, "run-1.1"), [{outcome: "done", reason: null}]);

  const asked: Array<[string, ActionArgs, string | undefined]> = [
    ["open", {}, "set_position"], ["stop", {}, "stop"], ["close", {}, "set_position"], ["position", {position: 30}, "set_position"]
  ];
  for (const [index, [id, args, operation]] of asked.entries()) {
    const requestId = `run-1.${index + 2}`;
    const answered = await receive(node, action("home-cover-controller", id).build(args, requestId));
    assert.equal(command(answered)?.operation, operation, id);
    assert.equal(answersTo(answered, 1, requestId).length, 1, `${id} is answered under its ID`);
    assert.notEqual(answersTo(answered, 1, requestId)[0]?.outcome, "rejected", id);
  }

  // A person moves it: a position sent respecting that is refused, with why.
  await observed(30);
  await observed(80);
  const held = await receive(node, action("home-cover-controller", "position").build({position: 20, respectManual: true}, "run-2.1"));
  assert.equal(output(held, 0).length, 0, "nothing sent to the cover");
  assert.deepEqual(answersTo(held, 1, "run-2.1"), [{outcome: "rejected", reason: "manual-hold"}]);
});

test("cover group: it answers under the request's ID, and sends each request on to every member under an ID of its own", async (t) => {
  const group = new (runtime(registerCoverGroup).Constructor)({members: "[\"left\",\"right\"]"});
  const member = new (runtime(registerCover).Constructor)({id: "actions-left"});
  t.after(() => close(group));
  t.after(() => close(member));
  const requests: Array<[string, ActionArgs, unknown]> = [["open", {}, "open"], ["close", {}, "close"], ["stop", {}, "stop"], ["position", {position: 45, respectManual: true}, 45]];
  for (const [index, [id, args, payload]] of requests.entries()) {
    const entry = action("home-cover-group", id);
    assert.equal(entry.answers, true);
    const requestId = `run-3.${index + 1}`;
    const sent = await receive<Envelope>(group, entry.build(args, requestId));
    assert.deepEqual(answersTo(sent, 0, requestId), [{outcome: "accepted", reason: null}], id);
    const toMembers = (sent[0] ?? []).slice(1).map((port) => (port as Message[] | null)?.[0]);
    assert.deepEqual(toMembers.map((message) => [message?.topic, message?.payload, message?.coverRequestId]),
      [["left", payload, `${requestId}:left`], ["right", payload, `${requestId}:right`]], id);
    assert.equal(toMembers[0]?.respectManual, args.respectManual);
    // A member takes it as its own request, answering its own ID.
    const taken = await receive(member, toMembers[0]!);
    assert.equal(answersTo(taken, 1, `${requestId}:left`).length, 1, id);
  }
});

test("room lighting: an intent with values, a person's change and a release are each answered under the request's ID", async (t) => {
  t.mock.timers.enable({apis: ["setTimeout", "Date"], now: Date.parse("2026-12-27T21:00:00Z")});
  const settings = {id: "actions-room", area: "Lounge", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]", homeAssistant: "off"};
  const node = new (runtime(registerRoom).Constructor)(settings);
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const commands = (sent: unknown[]) => output(sent, 0).map(({light}) => light as {target: string; state: string; brightnessPct?: number; colour?: unknown; id: string});
  const confirm = (command: {target: string; state: string; id: string}) => receive(node, {light: {kind: "observed", target: command.target, on: command.state === "ON",
    fields: [], showsLast: true, id: command.id, observedAt: new Date().toISOString()}});
  const intent = action("home-lighting-room-controller", "intent");
  const [main] = choices(argument(intent, "targets"), settings);

  // A scene holds the main light at 40 %, in a colour.
  const held = await receive(node, intent.build({state: "ON", targets: [main], brightnessPct: 40, hue: 30, saturation: 80, owner: "scene:Film"}, "film-1.1"));
  assert.deepEqual(answersTo(held, 2, "film-1.1"), [{outcome: "accepted", reason: null}]);
  const [sent] = commands(held);
  assert.deepEqual([sent?.target, sent?.state, sent?.brightnessPct, sent?.colour], ["main", "ON", 40, {hue: 30, saturation: 80}]);
  assert.deepEqual(answersTo(await confirm(sent!), 2, "film-1.1"), [{outcome: "done", reason: null}]);

  // A plain off doesn't reach it; one sent as a person's does.
  const plain = await receive(node, intent.build({state: "OFF", targets: [main]}, "all-off-1.1"));
  assert.deepEqual(answersTo(plain, 2, "all-off-1.1"), [{outcome: "rejected", reason: "held-by"}]);
  const person = await receive(node, intent.build({state: "OFF", targets: [main], manual: true}, "all-off-2.1"));
  assert.deepEqual(commands(person).map(({target, state}) => [target, state]), [["main", "OFF"]]);
  assert.deepEqual(answersTo(person, 2, "all-off-2.1"), [{outcome: "accepted", reason: null}]);

  // No lights named: every light in the room; Only lights already on leaves the off ones.
  const all = await receive(node, intent.build({state: "ON"}, "all-on-1.1"));
  assert.deepEqual(commands(all).map(({target}) => target).sort(), ["lamp", "main"]);
  for (const command of commands(all)) await confirm(command);
  const dimmed = await receive(node, intent.build({state: "OFF", targets: ["lamp"]}, "lamp-off-1.1"));
  await confirm(commands(dimmed)[0]!);
  const onOnly = await receive(node, intent.build({state: "ON", brightnessPct: 10, updateOnOnly: true}, "dim-1.1"));
  assert.deepEqual(commands(onOnly).map(({target, brightnessPct}) => [target, brightnessPct]), [["main", 10]]);

  // A release with an owner, under its ID.
  await receive(node, intent.build({state: "ON", targets: ["lamp"], owner: "scene:Film"}, "film-2.1"));
  const release = action("home-lighting-room-controller", "release");
  const released = await receive(node, release.build({owner: "scene:Film"}, "film-2.2"));
  assert.equal(answersTo(released, 2, "film-2.2").length, 1);
  assert.notEqual(answersTo(released, 2, "film-2.2")[0]?.outcome, "rejected");
});

test("circadian lighting: sleep, circadian lighting and the times are answered under the request's ID, and times it can't use rejected", async (t) => {
  const node = new (runtime(registerCircadian).Constructor)({id: "actions-circadian", area: "den", homeAssistant: "off"});
  t.after(() => close(node));
  assert.deepEqual(node.errors, []);
  const asked: Array<[string, ActionArgs, string, string | null]> = [
    ["sleep", {enabled: true}, "done", null],
    ["circadian", {enabled: false}, "done", null],
    ["times", {wakeTime: "06:30", bedTime: "22:15"}, "done", null],
    ["times", {wakeTime: "25:00"}, "rejected", "invalid-times"]
  ];
  for (const [index, [id, args, outcome, reason]] of asked.entries()) {
    const requestId = `night-1.${index + 1}`;
    const sent = await receive(node, action("home-lighting-circadian-policy", id).build(args, requestId));
    assert.deepEqual(answersTo(sent, 1, requestId), [{outcome, reason}], id);
  }
  const state = node.context().get("state") as {sleeping: boolean; enabled: boolean; schedule: {wakeTime: string; bedTime: string}};
  assert.deepEqual([state.sleeping, state.enabled, state.schedule], [true, false, {wakeTime: "06:30", bedTime: "22:15"}]);
});

test("lighting scene: start and end are answered under the request's ID", async (t) => {
  const node = new (runtime(registerScene).Constructor)({id: "actions-scene", name: "Bedtime", safetyHours: 0,
    lights: "[{\"area\":\"bathroom\",\"target\":\"main\",\"state\":\"ON\",\"brightnessPct\":30}]"});
  t.after(() => close(node));
  const started = await receive(node, action("home-lighting-scene", "start").build({}, "bedtime-2.1"));
  assert.deepEqual(answersTo(started, 2, "bedtime-2.1"), [{outcome: "done", reason: null}]);
  assert.ok(output(started, 0).some(({lighting}) => (lighting as {kind?: string; owner?: string}).kind === "intent"), "its lights are asked for");
  const ended = await receive(node, action("home-lighting-scene", "end").build({}, "bedtime-2.2"));
  assert.deepEqual(answersTo(ended, 2, "bedtime-2.2"), [{outcome: "done", reason: null}]);
  assert.equal((node.statuses.at(-1) as {text: string}).text.startsWith("off"), true);
});
