"use strict";

// A request node: one request to one kind of controller, set on the message
// that arrives, as Node-RED's change node sets its fields, and sent on. Its
// output's wire is the address: the editor finds the controllers along it,
// and the node itself keeps nothing and waits for nothing.

import {requestActions} from "./request-actions";
import type {ActionArgs, ControllerActions, RequestAction} from "./request-actions/action";
import {jsonSetting} from "./settings";
import {REQUEST_ID, areaId} from "./topic-names";

export interface RequestConfig {
  controller: ControllerActions;
  action: RequestAction;
  args: ActionArgs;
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function normaliseRequestConfig(config: {controller?: unknown; action?: unknown; args?: unknown}): RequestConfig {
  const controller = requestActions.find(({type}) => type === config.controller);
  if (!controller) throw new Error(`${JSON.stringify(config.controller ?? "")} isn't a controller a request goes to`);
  const action = controller.actions.find(({id}) => id === config.action);
  if (!action) throw new Error(`a ${controller.label} has no action ${JSON.stringify(config.action ?? "")}`);
  const args = typeof config.args === "string" ? jsonSetting(config.args, "args", {}) : config.args ?? {};
  if (!isObject(args)) throw new Error("its settings must be an object");
  for (const argument of action.arguments) {
    if (argument.required && (args[argument.name] === undefined || args[argument.name] === "")) {
      throw new Error(`${action.label} needs ${argument.label}`);
    }
  }
  return {controller, action, args};
}

// The longest name part of a request's ID, and the longest a request's ID
// may be.
export const NAME_PART_MAX = 40;
export const REQUEST_ID_MAX = 128;

// What names this node's requests within a run: its name as in topics, or
// failing that its node ID.
export function requestNamePart(name: unknown, nodeId: string): string {
  return (typeof name === "string" ? areaId(name) : "").slice(0, NAME_PART_MAX).replace(/[_-]+$/, "") || areaId(nodeId).slice(0, NAME_PART_MAX) || "request";
}

// A request's ID: "<run ID>.<name part>.<send>", the run's being a
// routine's (msg.routine.runId) or, without one, the message's own
// (msg._msgid), which every copy of a message keeps. The send is a number,
// in base 36, that no other request sent since Node-RED started has, so two
// requests in one run never share an ID: two nodes of one name, or one node
// sending twice. The name is shortened to keep the whole within 128
// characters, and left out if there is no room for it. Null: it can't name a
// request.
export function requestIdFor(run: unknown, namePart: string, send: number): string | null {
  if (typeof run !== "string") return null;
  const number = send.toString(36);
  const name = namePart.slice(0, Math.max(0, REQUEST_ID_MAX - run.length - number.length - 2)).replace(/[_-]+$/, "");
  const id = name ? `${run}.${name}.${number}` : `${run}.${number}`;
  return REQUEST_ID.test(id) ? id : null;
}

// The request set on the message that arrived, as Node-RED's change node
// sets fields: what the caller put on it (msg._linkSource, msg.routine)
// stays. Its payload and topic go unless the request sets them, as rooms and
// covers read both.
export function setRequest(msg: Record<string, unknown>, fields: Record<string, unknown>): Record<string, unknown> {
  if (!("payload" in fields)) delete msg.payload;
  if (!("topic" in fields)) delete msg.topic;
  return Object.assign(msg, fields);
}

// What the request is, in a few words: its controller, its action, and the
// settings it needs, as its status shows before it has sent one.
export function requestSummary({controller, action, args}: RequestConfig): string {
  const needed = action.arguments.filter(({required}) => required).map(({name}) => args[name]).filter((value) => value !== undefined);
  const shown = (value: unknown) => Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? (value ? "on" : "off") : String(value);
  return [`${controller.label}: ${action.label}`, ...needed.map(shown)].join(" ");
}
