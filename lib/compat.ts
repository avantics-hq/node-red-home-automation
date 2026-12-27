"use strict";

// Every compatibility rule the package keeps for flows, settings and saved
// state from before the current major version, in one place. The code for
// each carries a "compat: <id>" comment over the block that implements it
// (test/compat-register.test.ts holds the two together), so a major
// version's removals are mechanical: find the id, remove its blocks.
//
// removedIn: the major version that removes it (8.0 removed the shims 7.x
// kept). null: a lasting rule, such
// as a setting a flow saved before it existed reading as its default, which
// isn't a shim and stays.

export interface CompatRule {
  id: string;
  // What it keeps working.
  what: string;
  // Since when the old way is gone or deprecated.
  since: string;
  removedIn: "11.0" | null;
}

export const COMPAT: readonly CompatRule[] = [
  {id: "area-named-entities", since: "3.0", removedIn: null,
    what: "A room or theatre state contract with no ID scheme set (saved before node IDs) keeps its area-named Home Assistant entities: not set reads as area. It stays."},
  {id: "lasting-defaults", since: "—", removedIn: null,
    what: "A setting a flow saved before it existed reads as its default (the time window's kinds and mode, an appliance's input, a scene's power end, a press's confirm, a contract's Publish). Not a shim: it stays."},
  {id: "cover-comfort-unit-labels", since: "7.8", removedIn: null,
    what: "The cover comfort policy's room- and outdoor-temperature inputs, which took any msg.unit as °C before 7.8, keep taking the labels \"°C\" and \"°F\" as celsius and fahrenheit; the readings contract itself uses only the codes. It stays."},
  {id: "heating-room-sensor", since: "10.0", removedIn: "11.0",
    what: "A reading from another device node still wired into the heating node, which took a room temperature that way before 10.0, is said (a warning once per deploy and a note on its status) rather than taken as a heating message; the room sensor's last reading and its warm-up, kept in the node's context, are dropped as it starts."},
  {id: "lasting-history", since: "—", removedIn: null,
    what: "Comments that explain today's shapes by what came before (the zigbee2mqtt light's commands, the circadian policy's messages, how deprecations are said). No code to remove."}
];
