"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {BroadlinkIr} from "../lib/broadlink-ir";
import {broadlinkTransports} from "../lib/broadlink-udp";
import {irCode, protocolError} from "../lib/broadlink-protocol";
import {safeReason} from "../lib/transports/http-json";
import {invalidConfig, objectField, type InputMessage} from "./adapter";

interface BroadlinkIrNodeConfig extends NodeDef {
  host?: string;
  powerCode?: string;
  model?: string;
  timeoutMs?: number | string;
  learnSeconds?: number | string;
  // A projector that takes a second press to switch off: how long after the
  // first. Empty: one press.
  confirmMs?: number | string;
}

function setting(value: unknown, fallback: number, name: string, minimum: number): number {
  const number = value === undefined || value === null || value === "" ? fallback : Number(value);
  if (!Number.isFinite(number) || number < minimum) throw new Error(`${name} must be at least ${minimum}`);
  return number;
}

// compat: display-own-devices
// The projector's power, as the display controller sends it: set_power on
// or standby (on its device output), or a power_toggle press from a flow (the display
// controller's own toggles were removed in 7.0), as display_command or the device contract's msg.display command (which
// wins when both are there). This node owns the projector's buttons: on, or
// a toggle, is one press; standby is a press, and a confirm press after
// Confirm press after when the projector needs one.
function projectorPower(msg: InputMessage): {generation: number; standby: boolean} | null {
  const display = objectField<Record<string, unknown>>(msg, "display");
  const legacy = objectField<Record<string, unknown>>(msg, "display_command");
  const command = display?.kind === "command" ? display : legacy;
  if (!command || command.device !== "projector") return null;
  const generation = Number(command.generation) || 0;
  if (command.operation === "power_toggle") return {generation, standby: false};
  if (command.operation === "set_power" && (command.power === "on" || command.power === "standby")) {
    return {generation, standby: command.power === "standby"};
  }
  return null;
}

const registerBroadlinkIr: NodeInitializer = (RED) => {
  function HomeBroadlinkIr(this: Node, config: BroadlinkIrNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let device: BroadlinkIr;
    let powerCodes: Buffer[];
    let nextCode = 0;
    let learnMs: number;
    let confirmMs: number | null;
    try {
      // The user's own device's: no default.
      const target = String(config.host ?? "").trim();
      const match = /^([a-zA-Z0-9.-]+)(?::([0-9]+))?$/.exec(target);
      if (!match) throw new Error("the blaster's host is required, as a host or host:port");
      // The one model supported for now; not set means it.
      if (config.model !== undefined && config.model !== null && config.model !== "" && config.model !== "rm4-mini") {
        throw new Error("only the RM4 mini is supported for now");
      }
      // One code, or a toggle pair (two, comma-separated, as Home
      // Assistant's codes file can hold), sent in turn.
      powerCodes = String(config.powerCode ?? "").split(",").map((code) => code.trim()).filter(Boolean).map(irCode);
      if (powerCodes.length > 2) throw new Error("the power code is one code, or a pair of two");
      learnMs = setting(config.learnSeconds, 30, "the learning time", 5) * 1000;
      confirmMs = config.confirmMs === undefined || config.confirmMs === null || config.confirmMs === ""
        ? null : setting(config.confirmMs, 0, "the confirm press delay", 100);
      const timeoutMs = setting(config.timeoutMs, 5000, "the timeout", 250);
      device = new BroadlinkIr(broadlinkTransports.create(match[1]!, Number(match[2] ?? 80), timeoutMs));
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    let closed = false;
    // One exchange with the device at a time.
    let queue: Promise<unknown> = Promise.resolve();
    const serially = <T>(work: () => Promise<T>) => {
      const next = queue.then(work, work);
      queue = next.catch(() => undefined);
      return next;
    };
    const show = (fill: "green" | "red" | "grey" | "blue", shape: "dot" | "ring", text: string) => {
      if (!closed) node.status({fill, shape, text});
    };
    const unreachable = (error: unknown) => {
      const reason = safeReason(error);
      show("red", "ring", reason === "auth_refused" ? "refused: unlock it in the Broadlink app" : `unreachable: ${reason}`);
      return reason;
    };

    show("grey", "ring", "connecting");
    serially(() => device.connect()).then(() => show("green", "dot", "ready"), unreachable);

    node.on("input", (msg, send, done) => {
      const input = msg as InputMessage;
      const toggle = projectorPower(input);
      const learn = objectField<{learn?: unknown}>(input, "broadlink")?.learn === true;
      if (toggle) {
        serially(async () => {
          if (!powerCodes.length) throw protocolError("no_power_code", "no power code is set");
          const press = async () => {
            await device.send(powerCodes[nextCode % powerCodes.length]!);
            nextCode += 1;
          };
          await press();
          if (toggle.standby && confirmMs !== null) {
            await new Promise((resolve) => setTimeout(resolve, confirmMs!));
            if (!closed) await press();
          }
        }).then(() => {
          show("green", "dot", "sent");
          if (!closed) send([{payload: true, display: {kind: "command_result", generation: toggle.generation, ok: true}}]);
        }, (error: unknown) => {
          const reason = unreachable(error);
          if (!closed) send([{payload: false, display: {kind: "command_result", generation: toggle.generation, ok: false, reason}}]);
        }).then(() => done());
      } else if (learn) {
        show("blue", "dot", "learning: press the remote's button");
        serially(() => device.learn(learnMs, 1000, (ms) => new Promise((resolve) => setTimeout(resolve, ms)))).then((code) => {
          if (!code) {
            show("grey", "ring", "learning timed out");
            if (!closed) send([{payload: undefined, broadlink: {kind: "command_result", operation: "learn", ok: false, reason: "timeout"}}]);
          } else {
            const base64 = code.toString("base64");
            show("green", "dot", "captured");
            if (!closed) send([{payload: base64, broadlink: {kind: "observed", code: base64}}]);
          }
        }, (error: unknown) => {
          const reason = unreachable(error);
          if (!closed) send([{payload: undefined, broadlink: {kind: "command_result", operation: "learn", ok: false, reason}}]);
        }).then(() => done());
      } else {
        done();
      }
    });

    node.on("close", (_removed: boolean, close: () => void) => {
      closed = true;
      close();
    });
  }

  RED.nodes.registerType("home-device-broadlink-ir", HomeBroadlinkIr);
};

export = registerBroadlinkIr;
