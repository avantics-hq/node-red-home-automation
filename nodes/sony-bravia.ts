"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {braviaAnswer, normaliseBraviaConfig, type BraviaCommand, type BraviaConfig} from "../lib/sony-bravia";
import {registerRenamed} from "./renamed";
import {invalidConfig, objectField, type InputMessage} from "./adapter";

interface SonyBraviaNodeConfig extends NodeDef {
  host?: string;
  timeoutMs?: number | string;
}

const registerSonyBravia: NodeInitializer = (RED) => {
  function HomeSonyBravia(this: Node, config: SonyBraviaNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let tv: BraviaConfig;
    try {
      tv = normaliseBraviaConfig(config, (node.credentials as {psk?: string} | undefined)?.psk);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    let closed = false;
    node.status({fill: "grey", shape: "ring", text: "waiting for a command"});

    // The display controller's TV commands (msg.display_command) in; its
    // reading or failure (msg.display) out, to wire back into the
    // controller. Other devices' commands pass it by. Done once the TV has
    // answered.
    node.on("input", (msg, send, done) => {
      const command = objectField<BraviaCommand>(msg as InputMessage, "display_command");
      if (!command) {
        done();
        return;
      }
      braviaAnswer(command, tv, globalThis.fetch).then((answer) => {
        if (closed || !answer) return;
        const display = answer.display;
        if (display.kind === "observed") {
          node.status({fill: display.power === "on" ? "green" : "grey", shape: "dot", text: display.power});
          send([{payload: display.power, display}]);
        } else {
          node.status({fill: "red", shape: "ring", text: `unreachable: ${display.reason}`});
          send([{payload: undefined, display}]);
        }
      }).then(() => done(), (error: unknown) => done(error instanceof Error ? error : new Error(String(error))));
    });

    node.on("close", (_removed: boolean, done: () => void) => {
      closed = true;
      done();
    });
  }

  RED.nodes.registerType("home-device-sony-bravia", HomeSonyBravia, {
    credentials: {psk: {type: "password"}}
  });
  // compat: renamed-types
  // Its name before 7.0, still working through 7.x.
  registerRenamed(RED, {oldType: "home-sony-bravia", newType: "home-device-sony-bravia", credentials: {psk: {type: "password"}}}, HomeSonyBravia as never);
};

export = registerSonyBravia;
