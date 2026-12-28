"use strict";

// The request node's editor, run against a stand-in RED: the controllers it
// finds along its output wire (through switches and link pairs, never past a
// path it can't follow), and what it marks: no controller, more than one
// kind, an action one of them can't take, and a setting or choice not every
// one of them can take.

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";
import {requestActionData} from "../lib/request-actions";

type Node = Record<string, unknown> & {id: string; type: string};
type Validate = (this: Node, value: unknown) => true | string | string[];
interface Definition {
  defaults: Record<string, {value: unknown; validate?: Validate}>;
  label: (this: Node) => string;
}

// Nodes on the canvas and the wires between them: [source, target].
function editor(nodes: Node[], links: Array<[string, string]>) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let definition: Definition | undefined;
  const RED = {
    nodes: {
      registerType: (_type: string, value: Definition) => { definition = value; },
      eachNode: (each: (node: Node) => void) => nodes.forEach(each),
      node: (id: string) => byId.get(id) ?? null,
      filterLinks: ({source}: {source: Node}) => links.filter(([from]) => from === source.id).map(([, to]) => ({source, sourcePort: 0, target: byId.get(to)}))
    },
    editor: {validateNode: () => true},
    view: {redraw: () => undefined},
    utils: {getNodeLabel: (node: Node) => String(node.name || node.type)}
  };
  // The editor loads the request actions once, as Node-RED serves them.
  const $ = Object.assign(() => ({length: 0}), {getJSON: () => ({then: (loaded: (data: unknown) => void) => loaded(requestActionData())})});
  const html = readFileSync(resolve(__dirname, "../nodes/request.html"), "utf8");
  new Function("RED", "$", /<script type="text\/javascript">([\s\S]*?)<\/script>/.exec(html)![1]!)(RED, $);
  assert.ok(definition);
  return definition;
}

// What the editor marks on a node, by setting.
function marks(definition: Definition, node: Node): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  for (const key of ["controller", "action", "args"]) {
    const validate = definition.defaults[key]!.validate!;
    // Node-RED 5.0.10 shows a check's message only from one taking (value, opt).
    assert.equal(validate.length, 2, key);
    const result = validate.call(node, node[key]);
    if (result !== true) found[key] = typeof result === "string" ? [result] : result;
  }
  return found;
}

const lounge = {id: "lounge", type: "home-lighting-room-controller", name: "Lounge room", targets: "[{\"id\":\"main\"},{\"id\":\"lamp\"}]"};
const bedroom = {id: "bedroom", type: "home-lighting-room-controller", name: "Bedroom", targets: "[{\"id\":\"main\"},{\"id\":\"bedside\"}]"};
const blind = {id: "blind", type: "home-cover-controller", name: "Blind", coverType: "open-close", presets: "{\"partial\":60}"};
const shutter = {id: "shutter", type: "home-cover-controller", name: "Shutter", coverType: "position", presets: "{\"partial\":60,\"night\":0}"};
const lightsOff = (args: Record<string, unknown> = {state: "OFF", manual: true}): Node =>
  ({id: "request", type: "home-request", name: "", controller: "home-lighting-room-controller", action: "intent", args});

test("it reaches its controllers directly, through a switch, and across a link out and link in, and asks every one of them", () => {
  const request = lightsOff();
  const definition = editor([request, lounge, bedroom, {id: "late", type: "switch", name: "only late"},
    {id: "out", type: "link out", mode: "link", links: ["in"]}, {id: "in", type: "link in"}],
  [["request", "lounge"], ["request", "late"], ["late", "out"], ["in", "bedroom"]]);
  assert.deepEqual(marks(definition, request), {});
});

test("it must reach a controller, of one kind, the kind it names", () => {
  assert.deepEqual(marks(editor([lightsOff(), {id: "debug", type: "debug"}], [["request", "debug"]]), lightsOff()), {controller: ["isn't wired to a room lighting"]});
  assert.deepEqual(marks(editor([lightsOff(), lounge, blind], [["request", "lounge"], ["request", "blind"]]), lightsOff()),
    {controller: ["reaches more than one kind of controller: Lounge room (room lighting), Blind (cover)"]});
  assert.deepEqual(marks(editor([lightsOff(), blind], [["request", "blind"]]), lightsOff()).controller, ["is wired to Blind, a cover, not a room lighting"]);
  assert.deepEqual(marks(editor([lightsOff(), lounge], [["request", "lounge"]]), {...lightsOff(), controller: ""}).controller, ["choose its controller"]);
  // A disabled node passes nothing on, and another request node's output is its own.
  assert.deepEqual(marks(editor([lightsOff(), {...lounge, d: true}, {id: "next", type: "home-request"}, bedroom], [["request", "lounge"], ["request", "next"], ["next", "bedroom"]]),
    lightsOff()).controller, ["isn't wired to a room lighting"]);
});

test("a path it can't follow isn't checked: a subflow, a dynamic link call, a link out that returns", () => {
  for (const [hop, extra] of [[{id: "hop", type: "subflow:abc"}, []], [{id: "hop", type: "link call", linkType: "dynamic"}, []], [{id: "hop", type: "link out", mode: "return"}, []]] as Array<[Node, Node[]]>) {
    const request = lightsOff({state: "OFF", targets: ["anything"]});
    assert.deepEqual(marks(editor([request, hop, ...extra], [["request", "hop"]]), request), {}, String(hop.type));
  }
  // A static link call is followed to its link in.
  const request = lightsOff();
  assert.deepEqual(marks(editor([request, {id: "call", type: "link call", linkType: "static", links: ["in"]}, {id: "in", type: "link in"}, blind],
    [["request", "call"], ["in", "blind"]]), request).controller, ["is wired to Blind, a cover, not a room lighting"]);
});

test("a choice must be one every controller it reaches has: a light one room lacks is marked, naming that room", () => {
  const request = lightsOff({state: "OFF", targets: ["main", "bedside"]});
  const definition = editor([request, lounge, bedroom], [["request", "lounge"], ["request", "bedroom"]]);
  assert.deepEqual(marks(definition, request), {args: ["bedside isn't a choice for Lights on Lounge room"]});
  const fixed: Node = {...request, args: {state: "DIM", brightnessPct: 140}};
  assert.deepEqual(marks(definition, fixed), {args: ["DIM isn't a choice for On or off", "Brightness % must be at most 100"]});
  assert.deepEqual(marks(definition, {...request, args: {}}), {args: ["On or off is needed"]});
});

test("an action every controller it reaches can take: a position, or a preset only one cover has, is marked", () => {
  const position: Node = {id: "request", type: "home-request", controller: "home-cover-controller", action: "position", args: {position: 40}};
  const definition = editor([position, blind, shutter], [["request", "blind"], ["request", "shutter"]]);
  assert.deepEqual(marks(definition, position), {action: ["Blind can't move to a position"]});
  const preset: Node = {...position, action: "preset", args: {preset: "night"}};
  const shutters = editor([preset, shutter, {...shutter, id: "other", name: "Other", presets: "{\"partial\":50}"}], [["request", "shutter"], ["request", "other"]]);
  assert.deepEqual(marks(shutters, preset), {args: ["night isn't a choice for Preset on Other"]});
  assert.deepEqual(marks(shutters, {...preset, action: "tilt"}), {action: ["a cover has no action tilt"]});
});

test("on the canvas it shows its name, or what it asks", () => {
  const definition = editor([], []);
  assert.equal(definition.label.call({...lightsOff(), name: "Every light off"}), "Every light off");
  assert.equal(definition.label.call(lightsOff()), "room lighting: set lights OFF");
  assert.equal(definition.label.call({id: "r", type: "home-request", controller: "home-lighting-circadian-policy", action: "sleep", args: {enabled: true}}),
    "circadian lighting: sleep on or off on");
  assert.equal(definition.label.call({id: "r", type: "home-request", controller: "", action: ""}), "request");
});
