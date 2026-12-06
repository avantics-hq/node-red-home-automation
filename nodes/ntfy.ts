"use strict";

// The ntfy sender (lib/ntfy.ts) as a flow node: the alert hub's
// notifications in, pushed to ntfy. It has no output.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {normaliseNtfyConfig, ntfyMessage, retryable, sendNtfy, type NtfyConfig, type NtfyMessage, type NtfyNotification} from "../lib/ntfy";
import {safeReason} from "../lib/transports/http-json";
import {invalidConfig, objectField, onInput, type InputMessage} from "./adapter";
import {inputNotice} from "./input-notice";

// The one retry's wait.
const RETRY_MS = 5_000;

const registerNtfy: NodeInitializer = (RED) => {
  function HomeNtfy(this: Node, config: NodeDef & {url?: string; topic?: string}) {
    RED.nodes.createNode(this, config);
    const node = this;
    let ntfy: NtfyConfig;
    try {
      ntfy = normaliseNtfyConfig(config, (node.credentials as {token?: string} | undefined)?.token);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const tell = inputNotice(node, {area: "", component: "ntfy"});
    node.status({fill: "grey", shape: "ring", text: `ready · ${ntfy.topic}`});
    let closed = false;
    let warned = false;
    const retries = new Set<ReturnType<typeof setTimeout>>();
    node.on("close", (_removed: boolean, done: () => void) => {
      closed = true;
      for (const timer of retries) clearTimeout(timer);
      done();
    });
    const clock = () => new Date().toTimeString().slice(0, 5);

    function send(message: NtfyMessage, retry: boolean) {
      sendNtfy(ntfy, message, globalThis.fetch).then(() => {
        if (!closed) node.status({fill: "green", shape: "dot", text: `sent ${clock()} · ${message.title}`.slice(0, 80)});
      }, (error: unknown) => {
        if (closed) return;
        const reason = safeReason(error);
        if (retry && retryable(reason)) {
          // Once, after a pause: never a storm.
          node.status({fill: "yellow", shape: "ring", text: `send failed (${reason}): retrying once`});
          const timer = setTimeout(() => {
            retries.delete(timer);
            if (!closed) send(message, false);
          }, RETRY_MS);
          retries.add(timer);
          return;
        }
        node.status({fill: "red", shape: "ring", text: `send failed ${clock()}: ${reason}`});
        if (!warned) {
          warned = true;
          node.warn(`couldn't send to ntfy at ${ntfy.url}, topic ${ntfy.topic} (${reason}): "${message.title}" wasn't delivered` +
            (reason === "http_401" || reason === "http_403" ? "; check its Token" : ""));
        }
      });
    }

    onInput(node, (msg: InputMessage) => {
      const alert = objectField<NtfyNotification & {kind?: unknown}>(msg, "alert");
      if (alert?.kind !== "notify") {
        tell("not-notify", "the ntfy sender takes the alert hub's notifications (msg.alert with kind \"notify\", from its first output)", "input not understood");
        return;
      }
      send(ntfyMessage(ntfy, alert), true);
    });
  }

  RED.nodes.registerType("home-alerts-ntfy", HomeNtfy, {credentials: {token: {type: "password"}}});
};

export = registerNtfy;
