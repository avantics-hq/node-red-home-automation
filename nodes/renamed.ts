"use strict";

// compat: renamed-types
// The node types 7.0 renamed (home-device-…, home-lighting-…, home-theatre-…).
// A flow saved before 7.0 names the old type, which stays registered through
// 7.x as a working copy of the new one: it runs the same node, says once per
// deploy that it was renamed, and the editor offers to replace it in place.
// 8.0 removes the old types.
//
// Where the new type dropped a port that the old one had first (the room's
// and the device adapters' MQTT output 1, the display's projector toggles),
// the old type keeps its layout: its node.send puts that quiet first port
// back, so a saved flow's wires stay on the ports they were on. Node-RED's
// per-message send calls node.send (5.0.10 runtime/lib/nodes/Node.js
// _emitInput), so this one wrap covers both.

import type {NodeAPI} from "node-red";

type NodeConstructor = (this: never, config: never) => void;

export interface Renamed {
  // compat: renamed-types
  // The type a flow saved before 7.0 names.
  oldType: string;
  // The type it was renamed to.
  newType: string;
  // The old type had a first output the new one dropped (unused since 7.0).
  droppedFirstOutput?: boolean;
  // Credentials, as the new type registers them, so the old type keeps its
  // node's own.
  credentials?: Record<string, {type: string}>;
}

export function registerRenamed(RED: NodeAPI, renamed: Renamed, Constructor: NodeConstructor): void {
  function RenamedNode(this: {warn(message: string): void; send(msg: unknown): void}, config: never) {
    (Constructor as unknown as (this: unknown, config: never) => void).call(this, config);
    if (renamed.droppedFirstOutput) {
      const send = this.send.bind(this);
      this.send = (msg: unknown) => send(Array.isArray(msg) ? [null, ...msg] : [null, msg]);
    }
    // compat: renamed-types
    this.warn(`renamed in 7.0 to ${renamed.newType}: it still works through 7.x, and 8.0 removes the old name. Open the ` +
      "node and choose Replace this node, or Replace all");
  }
  RED.nodes.registerType(renamed.oldType, RenamedNode as never, renamed.credentials ? {credentials: renamed.credentials} as never : undefined);
}
