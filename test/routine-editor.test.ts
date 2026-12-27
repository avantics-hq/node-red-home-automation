"use strict";

// The routine's editor, run against a stand-in RED: what it marks (targets
// not wired to their kind, requests a target's controller can't take), with
// the request actions the editor loads and what each output reaches; and
// how its outputs follow its targets when they are reordered, removed or
// added, as the Node-RED 5.0.10 editor applies the port map.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";
import {requestActionData} from "../lib/request-actions";

type Node = Record<string, unknown> & {id: string; type: string};
type Validate = (this: Node, value: unknown, opt?: unknown) => true | string | string[];
interface Definition {
  defaults: Record<string, {value: unknown; validate?: Validate}>;
  outputLabels: (this: Node, index: number) => string;
  oneditsave: (this: Node) => void;
}

// Nodes on the canvas and the wires between them: [source, port, target].
function editor(nodes: Node[], links: Array<[string, number, string]>, $: unknown = () => ({length: 0})) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let definition: Definition | undefined;
  const RED = {
    nodes: {
      registerType: (_type: string, value: Definition) => { definition = value; },
      eachNode: (each: (node: Node) => void) => nodes.forEach(each),
      node: (id: string) => byId.get(id) ?? null,
      filterLinks: ({source, sourcePort}: {source: Node; sourcePort?: number}) => links
        .filter(([from, port]) => from === source.id && (sourcePort === undefined || port === sourcePort))
        .map(([, port, to]) => ({source, sourcePort: port, target: byId.get(to)}))
    },
    editor: {validateNode: () => true},
    view: {redraw: () => undefined},
    utils: {getNodeLabel: (node: Node) => String(node.name || node.type)}
  };
  // The editor loads the request actions once, as Node-RED serves them.
  const jquery = Object.assign($ as object, {getJSON: () => ({then: (loaded: (data: unknown) => void) => loaded(requestActionData())})});
  const html = readFileSync(resolve(__dirname, "../nodes/routine.html"), "utf8");
  new Function("RED", "$", /<script type="text\/javascript">([\s\S]*?)<\/script>/.exec(html)![1]!)(RED, jquery);
  assert.ok(definition);
  return definition;
}

const problems = (definition: Definition, node: Node, key: "targets" | "requests") => {
  const result = definition.defaults[key]!.validate!.call(node, node[key], {});
  return result === true ? [] : result;
};

const room = {id: "room", type: "home-lighting-room-controller", name: "Lounge room", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]"};
const cover = {id: "blind", type: "home-cover-controller", name: "Blind", coverType: "open-close", presets: "{\"partial\":60}"};
const theatre = {id: "theatre", type: "home-theatre-state-contract", name: "Theatre", activities: "[\"off\",\"tv\"]"};
const condition = {id: "only-late", type: "switch", name: "only late"};

test("a target must be wired to a controller of its kind (directly, through a switch or link nodes), and to no other kind", () => {
  const routine: Node = {id: "routine", type: "home-routine", name: "Good night", targets: [
    {id: "t1", name: "Lounge", type: "home-lighting-room-controller"},
    {id: "t2", name: "Theatre", type: "home-theatre-state-contract"},
    {id: "t3", name: "Blind", type: "home-cover-controller"},
    {id: "t4", name: "Spare", type: "home-lighting-scene"}
  ], requests: []};
  const linkOut = {id: "out", type: "link out", mode: "link", links: ["in"]};
  const linkIn = {id: "in", type: "link in"};
  const definition = editor([routine, room, theatre, cover, condition, linkOut, linkIn],
    [["routine", 0, "only-late"], ["only-late", 0, "room"], ["routine", 1, "out"], ["in", 0, "theatre"], ["routine", 2, "blind"], ["routine", 2, "room"]]);
  assert.deepEqual(problems(definition, routine, "targets"), [
    "output 3 (Blind) also reaches Lounge room, a room lighting",
    "output 4 (Spare) isn't wired to a lighting scene"
  ]);
  (routine.targets as Array<Record<string, unknown>>)[3] = {id: "t4", name: "", type: ""};
  assert.deepEqual(problems(definition, routine, "targets").slice(1), ["output 4 needs a name", "output 4: choose its controller"]);
  assert.deepEqual(problems(definition, {...routine, targets: []}, "targets"), ["add a target: one output for each controller it sends to"]);
});

test("a request must name a target it still has, an action its controller offers there, and settings from that controller's own", () => {
  const routine: Node = {id: "routine", type: "home-routine", name: "Good night", targets: [
    {id: "t1", name: "Lounge", type: "home-lighting-room-controller"},
    {id: "t2", name: "Blind", type: "home-cover-controller"},
    {id: "t3", name: "Theatre", type: "home-theatre-state-contract"}
  ], requests: [
    {target: "t1", action: "intent", args: {state: "OFF", targets: ["main", "hall"], manual: true}},
    {target: "t2", action: "position", args: {position: 40}},
    {target: "t2", action: "close", args: {}},
    {target: "t3", action: "activity", args: {activity: "film"}},
    {target: "t9", action: "intent", args: {state: "OFF"}},
    {target: "t1", action: "intent", args: {brightnessPct: 140}},
    {target: "t3", action: "activity", args: {activity: "off"}}
  ]};
  const definition = editor([routine, room, cover, theatre], [["routine", 0, "room"], ["routine", 1, "blind"], ["routine", 2, "theatre"]]);
  assert.deepEqual(problems(definition, routine, "requests"), [
    "request 1 (Lounge): hall isn't a choice for Lights",
    "request 2 (Blind): Blind can't move to a position",
    "request 4 (Theatre): film isn't a choice for Activity",
    "request 5: its target was removed",
    "request 6 (Lounge): On or off is needed",
    "request 6 (Lounge): Brightness % must be at most 100"
  ]);
  assert.deepEqual(problems(definition, {...routine, requests: []}, "requests"), ["add a request"]);
});

// An edit dialog's Targets list, as rows after editing ({data: the row's
// item, name, type}), then what the editor does on Done with the port map:
// count the outputs and move or drop each wire.
function editTargets(saved: Array<{id: string; name: string; type: string}>, wires: Record<number, string>, rows: Array<{data: {id: string; i?: number}; name: string; type: string}>) {
  const fields: Record<string, string> = {};
  const list = (items: unknown[]) => ({each(each: (this: unknown, index: number) => void) { items.forEach((item, index) => each.call(item, index)); }, map: () => ({get: () => []})});
  const $ = (selector: unknown) => {
    if (selector === "#node-input-targets-list") return {editableList: () => list(rows)};
    if (selector === "#node-input-requests-list") return {data: () => () => ({}), editableList: () => list([])};
    if (selector === "#node-input-outputs") return {val: (value: string) => { fields.outputs = value; }};
    const row = selector as {data: unknown; name: string; type: string};
    return {data: () => row.data, find: (field: string) => ({val: () => (field.includes("name") ? row.name : row.type)})};
  };
  const node: Node = {id: "routine", type: "home-routine", name: "Good night", targets: saved, requests: []};
  editor([node], [], $).oneditsave.call(node);
  const map = JSON.parse(fields.outputs!) as Record<string, string>;
  const count = Object.entries(map).filter(([key, port]) => Number.isNaN(Number(key)) || port !== "-1").length;
  const moved: Record<number, string> = {};
  for (const [port, wired] of Object.entries(wires)) {
    const to = map[port]!;
    if (to !== "-1" && Number(to) < count) moved[Number(to)] = wired;
  }
  return {count, wires: moved, targets: (node.targets as Array<{id: string}>).map(({id}) => id)};
}

test("its outputs follow its targets: reordered, removed or added, each wire moves with its target, and the targets keep their ids", () => {
  const type = "home-lighting-room-controller";
  const saved = [{id: "t1", name: "Lounge", type}, {id: "t2", name: "Bedroom", type}, {id: "t3", name: "Hall", type}];
  const wired = {0: "lounge", 1: "bedroom", 2: "hall"};
  const row = (id: string, i?: number) => ({data: {id, ...(i === undefined ? {} : {i})}, name: id, type});
  assert.deepEqual(editTargets(saved, wired, [row("t1", 0), row("t2", 1), row("t3", 2)]), {count: 3, wires: wired, targets: ["t1", "t2", "t3"]}, "untouched");
  assert.deepEqual(editTargets(saved, wired, [row("t3", 2), row("t1", 0), row("t2", 1)]),
    {count: 3, wires: {0: "hall", 1: "lounge", 2: "bedroom"}, targets: ["t3", "t1", "t2"]}, "reordered");
  assert.deepEqual(editTargets(saved, wired, [row("t1", 0), row("t3", 2)]),
    {count: 2, wires: {0: "lounge", 1: "hall"}, targets: ["t1", "t3"]}, "the middle removed: its wire goes, Hall's moves up");
  assert.deepEqual(editTargets(saved, wired, [row("t1", 0), row("t4"), row("t2", 1), row("t3", 2)]),
    {count: 4, wires: {0: "lounge", 2: "bedroom", 3: "hall"}, targets: ["t1", "t4", "t2", "t3"]}, "one added in the middle, unwired");
});

test("each output is labelled with its target's name", () => {
  const definition = editor([], []);
  const node: Node = {id: "routine", type: "home-routine", targets: [{id: "t1", name: "Lounge"}, {id: "t2", name: ""}]};
  assert.deepEqual([0, 1].map((index) => definition.outputLabels.call(node, index)), ["Lounge", "output 2"]);
});
