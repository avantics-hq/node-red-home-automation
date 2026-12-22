"use strict";

// An Awair Element (lib/awair-element.ts) as a device node: it polls the
// device's Local API and sends each measurement as a reading on its one
// output. Read-only: it only ever GETs.

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {TIMEOUT_MS, awairStatus, awairUrl, normaliseAwairConfig, transitionAwair, type AwairConfig, type AwairEvent, type AwairState} from "../lib/awair-element";
import {responseJson, safeReason} from "../lib/transports/http-json";
import {formatClock} from "../lib/wall-clock";
import {invalidConfig, onInput, runReducer} from "./adapter";
import {inputNotice} from "./input-notice";

interface AwairNodeConfig extends NodeDef {
  host?: string;
  pollSeconds?: string | number;
}

const clock = (iso: string) => {
  const at = new Date(iso);
  return formatClock(at.getHours() * 60 + at.getMinutes());
};

const registerAwairElement: NodeInitializer = (RED) => {
  function HomeAwairElement(this: Node, config: AwairNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let device: AwairConfig;
    try {
      device = normaliseAwairConfig(config);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const trace = {area: "", component: "awair-element"};
    const tell = inputNotice(node, trace);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let warned = false;
    node.status({fill: "grey", shape: "ring", text: "waiting for a reading"});

    function process(event: AwairEvent, reason?: string) {
      const result = runReducer(node, trace, (saved: Partial<AwairState> | undefined, now) => transitionAwair(saved, event, now));
      if (result.readings.length) node.send([result.readings.map((reading) => ({topic: device.host, ...reading}))]);
      if (result.refused) {
        tell("bad-body", `${awairUrl(device)} answered something that isn't the Awair's readings (${result.refused}): is its Local API on?`, "not the Awair's readings");
      } else {
        node.status(awairStatus(result.state, clock, reason));
        if (event.kind === "failure" && !warned) {
          warned = true;
          node.warn(`${awairUrl(device)} can't be read (${reason}); it's tried again every poll`);
        }
      }
    }

    // One poll, then the next one after it: never two at once.
    async function poll() {
      try {
        const response = await globalThis.fetch(awairUrl(device), {method: "GET", signal: AbortSignal.timeout(TIMEOUT_MS)});
        const body = await responseJson<Record<string, unknown>>(response);
        if (!closed) process({kind: "body", body});
      } catch (error) {
        const reason = typeof (error as {code?: unknown})?.code === "string" && (error as {code: string}).code === "invalid_json" ? "invalid_json" : safeReason(error);
        if (!closed) {
          if (reason === "invalid_json") process({kind: "body", body: null});
          else process({kind: "failure", reason}, reason);
        }
      }
      if (!closed) timer = setTimeout(() => void poll(), device.pollMs);
    }
    timer = setTimeout(() => void poll(), 0);

    onInput(node, () => {
      tell("input-not-used", "an awair element node takes no input: it polls the device itself", "input not used");
    });
    node.on("close", (_removed: boolean, done: () => void) => {
      closed = true;
      clearTimeout(timer);
      done();
    });
  }

  RED.nodes.registerType("home-device-awair-element", HomeAwairElement);
};

export = registerAwairElement;
