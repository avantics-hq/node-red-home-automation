"use strict";

// resources/renamed.js, the editor side of 7.0's renames, against a
// stand-in for Node-RED's editor: Replace changes a node's type in place,
// drops the first output's wires and moves the later ports down where the
// new type dropped that output, as one history event Node-RED's own undo
// reverts (an edit with outputMap, the removed links and the old outputs),
// and leaves nodes on a locked flow. The real editor runs it too (see the
// pull request).
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import test from "node:test";
import {runInNewContext} from "node:vm";

interface Node {id: string; type: string; z: string; outputs?: number; _def?: unknown; changed?: boolean; dirty?: boolean; __outputs?: number}
interface Link {source: Node; sourcePort: number | string; target: Node}

function editor(nodes: Node[], links: Link[], locked: string[] = []) {
  const types = new Map<string, Record<string, unknown>>();
  const history: Array<Record<string, unknown>> = [];
  const notices: string[] = [];
  const RED = {
    nodes: {
      getType: (type: string) => types.get(type),
      registerType: (type: string, definition: Record<string, unknown>) => { types.set(type, definition); },
      filterNodes: () => nodes,
      node: (id: string) => nodes.find((node) => node.id === id),
      workspace: (id: string) => (id.startsWith("tab") ? {id, locked: locked.includes(id)} : undefined),
      subflow: () => undefined,
      dirty: (value?: boolean) => value ?? false
    },
    editor: {
      // As the editor's wire move: each link from the node on a mapped port
      // goes ("-1") or moves; returns those that went.
      updateNodeProperties(node: Node, outputMap: Record<string, number | string>) {
        const removed = links.filter((link) => link.source === node && outputMap[String(link.sourcePort)] === "-1");
        for (const link of links) {
          if (link.source === node && Object.hasOwn(outputMap, String(link.sourcePort)) && outputMap[String(link.sourcePort)] !== "-1") {
            link.sourcePort = outputMap[String(link.sourcePort)]!;
          }
        }
        for (const link of removed) links.splice(links.indexOf(link), 1);
        delete node.__outputs;
        return removed;
      },
      validateNode() {}
    },
    events: {emit() {}, on() {}, off() {}},
    history: {push: (event: Record<string, unknown>) => { history.push(event); }},
    view: {redraw() {}},
    notify: (text: string) => { notices.push(text); },
    actions: {add() {}}
  };
  const stub = () => ({length: 0, last: () => stub(), attr: () => stub(), html: () => stub(), insertAfter: () => stub()});
  const $ = Object.assign(stub, {extend: (...parts: object[]) => Object.assign({}, ...parts.slice(1))});
  const window: Record<string, unknown> = {};
  runInNewContext(readFileSync(resolve(__dirname, "../../resources/renamed.js"), "utf8"), {RED, $, window});
  const HomeRenamed = window.HomeRenamed as {register(old: string, now: string, options?: unknown): void; replace(nodes: Node[]): {replaced: number; locked: number}};
  return {RED, types, history, notices, HomeRenamed};
}

// A value made in the editor's context, as plain data here, so strict
// comparison doesn't trip on the other context's prototypes.
const plain = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

// The six renamed types whose new type dropped its first output, with their
// outputs before 7.0.
const DROPPED: Array<[string, string, number]> = [
  ["home-room-lighting-controller", "home-lighting-room-controller", 3], ["home-z2m-light", "home-device-z2m-light", 2],
  ["home-z2m-cover", "home-device-z2m-cover", 2], ["home-shelly-cover", "home-device-shelly-cover", 2],
  ["home-shelly-switch", "home-device-shelly-switch", 3], ["home-display-mode-controller", "home-theatre-display-controller", 3]
];

test("Replace on each type that dropped its first output: that output's wires go, the later ports move down one, as one undoable edit", () => {
  for (const [oldType, newType, outputs] of DROPPED) {
    const node: Node = {id: "n", type: oldType, z: "tab1", outputs};
    const targets = Array.from({length: outputs}, (_, port) => ({id: `to-${port}`, type: "debug", z: "tab1"}));
    const links: Link[] = targets.map((target, port) => ({source: node, sourcePort: port, target}));
    const into: Link = {source: targets[0]!, sourcePort: 0, target: node};
    links.push(into);
    const {RED, history, HomeRenamed} = editor([node, ...targets], links);
    RED.nodes.registerType(newType, {outputs: outputs - 1});
    HomeRenamed.register(oldType, newType, {dropped: {outputs, outputLabels: []}});
    assert.deepEqual(plain(HomeRenamed.replace([node])), {replaced: 1, locked: 0}, oldType);
    assert.equal(node.type, newType);
    assert.equal(node.outputs, outputs - 1);
    // Each later port's wire, one port down; the first's gone; wires in kept.
    assert.deepEqual(links.filter((link) => link.source === node).map((link) => [Number(link.sourcePort), link.target.id]),
      targets.slice(1).map((target, port) => [port, target.id]), oldType);
    assert.ok(links.includes(into), `${oldType}: wires in kept`);
    // One history event, with what Node-RED's undo needs to put it back.
    assert.equal(history.length, 1);
    const event = history[0] as {t: string; changes: Record<string, unknown>; outputMap: Record<string, unknown>; links: Link[]};
    assert.equal(event.t, "edit");
    assert.deepEqual(plain([event.changes.type, event.changes.outputs]), [oldType, outputs]);
    assert.deepEqual(plain(event.outputMap), Object.fromEntries(Array.from({length: outputs}, (_, port) => [String(port), port === 0 ? "-1" : port - 1])));
    assert.deepEqual(event.links.map((link) => link.target.id), ["to-0"]);
  }
});

test("Replace on a type that kept its ports changes only its type; Replace all is one step; a locked flow's node is left and counted", () => {
  const tv: Node = {id: "tv", type: "home-sony-bravia", z: "tab1", outputs: 1};
  const light: Node = {id: "light", type: "home-z2m-light", z: "tab1", outputs: 2};
  const lockedLight: Node = {id: "locked", type: "home-z2m-light", z: "tab2", outputs: 2};
  const room: Node = {id: "room", type: "home-room-lighting-controller", z: "tab1", outputs: 3};
  const debug: Node = {id: "debug", type: "debug", z: "tab1"};
  const links: Link[] = [{source: tv, sourcePort: 0, target: debug}, {source: room, sourcePort: 1, target: light}, {source: light, sourcePort: 1, target: room}];
  const {RED, history, notices, HomeRenamed} = editor([tv, light, lockedLight, room, debug], links, ["tab2"]);
  for (const [type, outputs] of [["home-device-sony-bravia", 1], ["home-device-z2m-light", 1], ["home-lighting-room-controller", 2]] as const) {
    RED.nodes.registerType(type, {outputs});
  }
  HomeRenamed.register("home-sony-bravia", "home-device-sony-bravia");
  HomeRenamed.register("home-z2m-light", "home-device-z2m-light", {dropped: {outputs: 2, outputLabels: []}});
  HomeRenamed.register("home-room-lighting-controller", "home-lighting-room-controller", {dropped: {outputs: 3, outputLabels: []}});
  assert.deepEqual(plain(HomeRenamed.replace([tv, light, lockedLight, room, debug])), {replaced: 3, locked: 1});
  assert.deepEqual([tv.type, tv.outputs, light.type, lockedLight.type, room.type],
    ["home-device-sony-bravia", 1, "home-device-z2m-light", "home-z2m-light", "home-lighting-room-controller"]);
  // The room's light commands (its output 2, now 1) still reach the light, and the light's readings (its output 2, now 1) the room.
  assert.deepEqual(links.map((link) => [link.source.id, Number(link.sourcePort), link.target.id]), [["tv", 0, "debug"], ["room", 0, "light"], ["light", 0, "room"]]);
  assert.equal(history.length, 1, "one undo step");
  const multi = history[0] as {t: string; events: Array<{node: Node; outputMap?: unknown}>};
  assert.equal(multi.t, "multi");
  assert.deepEqual(plain(multi.events.map(({node, outputMap}) => [node.id, outputMap !== undefined])), [["tv", false], ["light", true], ["room", true]]);
  assert.match(notices.at(-1)!, /^Replaced 3 renamed nodes; 1 on a locked flow left as it is: unlock it and replace again\. Deploy to apply\.$/);
});
