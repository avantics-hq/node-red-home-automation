"use strict";

// A routine: a named list of requests to controllers, each sent once every
// time it runs, on its target's output, under the run's ID and its place in
// the list. It keeps nothing between runs, waits for nothing and holds
// nothing: each controller carries out, answers and holds its own requests.

import {requestActions} from "./request-actions";
import type {ActionArgs, RequestAction} from "./request-actions/action";
import {jsonSetting} from "./settings";
import {REQUEST_ID, areaId} from "./topic-names";

// One output per target. A request names its target by the target's id, so
// reordering or removing outputs never moves it to another.
export interface RoutineTarget {
  id: string;
  name: string;
  // The controller's node type, as lib/request-actions names it.
  type: string;
}

export interface RoutineRequest {
  target: string;
  action: string;
  args?: Record<string, unknown>;
}

export interface RoutineConfig {
  name: string;
  targets: RoutineTarget[];
  // In list order, each with its target's output (from 0).
  requests: Array<{port: number; action: RequestAction; args: ActionArgs}>;
}

function list(value: unknown, label: string): unknown[] {
  const parsed = typeof value === "string" ? jsonSetting(value, label, []) : value ?? [];
  if (!Array.isArray(parsed)) throw new Error(`${label} must be a list`);
  return parsed;
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function normaliseRoutineConfig(config: {name?: unknown; targets?: unknown; requests?: unknown}): RoutineConfig {
  const name = typeof config.name === "string" ? config.name.trim() : "";
  if (!areaId(name)) throw new Error("name is required, with a letter or digit");
  const targets = list(config.targets, "targets").map((target, index) => {
    if (!isObject(target) || typeof target.id !== "string" || !target.id) throw new Error(`target ${index + 1} has no id`);
    const label = typeof target.name === "string" && target.name.trim() ? target.name.trim() : `output ${index + 1}`;
    if (!requestActions.some(({type}) => type === target.type)) {
      throw new Error(`target ${label}: ${JSON.stringify(target.type)} isn't a controller a routine sends to`);
    }
    return {id: target.id, name: label, type: String(target.type)};
  });
  if (!targets.length) throw new Error("it needs a target: one output per controller");
  if (new Set(targets.map(({id}) => id)).size !== targets.length) throw new Error("targets must have different ids");
  const requests = list(config.requests, "requests").map((request, index) => {
    const which = `request ${index + 1}`;
    if (!isObject(request)) throw new Error(`${which} isn't a request`);
    const port = targets.findIndex(({id}) => id === request.target);
    if (port < 0) throw new Error(`${which}'s target isn't one of its targets`);
    const target = targets[port]!;
    const controller = requestActions.find(({type}) => type === target.type)!;
    const action = controller.actions.find(({id}) => id === request.action);
    if (!action) throw new Error(`${which}: a ${controller.label} has no action ${JSON.stringify(request.action)}`);
    const args = request.args === undefined ? {} : request.args;
    if (!isObject(args)) throw new Error(`${which}'s arguments must be an object`);
    for (const argument of action.arguments) {
      if (argument.required && (args[argument.name] === undefined || args[argument.name] === "")) {
        throw new Error(`${which} (${target.name}, ${action.label}) needs ${argument.label}`);
      }
    }
    return {port, action, args};
  });
  if (!requests.length) throw new Error("it needs a request");
  return {name, targets, requests};
}

// Whose ID a run carries: a caller's (msg.routine.requestId) when it gives
// one, which must leave room for each request's place; otherwise one made
// here, named after the routine. Null: the caller's can't be used.
export function routineRunId(config: RoutineConfig, given: unknown, made: (prefix: string) => string): string | null {
  if (given === undefined) return made(areaId(config.name).slice(0, 40));
  return typeof given === "string" && REQUEST_ID.test(`${given}.${config.requests.length}`) ? given : null;
}

// Each request's message and output, in list order: requestId
// "<run id>.<place>", from 1.
export function routineMessages(config: RoutineConfig, runId: string): Array<{port: number; msg: Record<string, unknown>}> {
  return config.requests.map(({port, action, args}, index) => ({port, msg: action.build(args, `${runId}.${index + 1}`)}));
}
