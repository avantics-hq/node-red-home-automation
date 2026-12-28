"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {refusal, type TraceEntry} from "../lib/bounded-trace";
import {normaliseRequestConfig, requestIdFor, requestNamePart, requestSummary, setRequest, type RequestConfig} from "../lib/request";
import {invalidConfig, objectField, onInput, runReducer} from "./adapter";

interface RequestNodeConfig extends NodeDef {
  // The kind of controller its output reaches, by node type.
  controller?: string;
  action?: string;
  args?: unknown;
}

const clock = (at: Date) => `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

// Every request node's sends, numbered in one count, so no two requests sent
// since Node-RED started share an ID.
let sends = 0;

const registerRequest: NodeInitializer = (RED) => {
  function HomeRequest(this: Node, config: RequestNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let request: RequestConfig;
    try {
      request = normaliseRequestConfig(config);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    const namePart = requestNamePart(config.name, node.id);
    const trace = {area: "", component: "request"};
    const traced = (traces: TraceEntry[]) => runReducer(node, trace, (state: unknown) => ({state, traces}));
    node.status({fill: "grey", shape: "ring", text: requestSummary(request)});

    // Every message sends the request once, on itself: named after the run
    // that sent it (msg.routine.runId) or, without one, after the message.
    onInput(node, (msg, send) => {
      const routine = objectField<{runId?: unknown}>(msg, "routine");
      const run = routine && routine.runId !== undefined ? routine.runId : msg._msgid;
      const requestId = requestIdFor(run, namePart, ++sends);
      if (!requestId) {
        const shown = typeof run === "string" ? run.slice(0, 64) : typeof run;
        traced([refusal("request", "invalid-request-id", {
          warning: `msg.routine.runId ${JSON.stringify(shown)} can't name this request: a letter or digit, then letters, digits, ".", "_", ":" or "-", ` +
            `with room for the send's number within 128 characters; not sent`,
          note: "run ID not valid"}, {runId: shown})]);
        return;
      }
      send(setRequest(msg, request.action.build(request.args, requestId)));
      traced([{event: "request", outcome: "sent", reason: null, details: {requestId, controller: request.controller.type, action: request.action.id}}]);
      node.status({fill: "green", shape: "dot", text: `sent ${clock(new Date())} · ${requestId}`});
    });
  }

  RED.nodes.registerType("home-request", HomeRequest);
};

export = registerRequest;
