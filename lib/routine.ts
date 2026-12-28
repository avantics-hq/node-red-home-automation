"use strict";

// A routine: a named start, such as Good night. Each message, or its Run
// button, is a run: it names the run and passes the message on with
// msg.routine = {name, runId}, so each request node after it names its
// request after the run. A run started by another routine's run (its
// msg.routine still on the message) is nested in it, and keeps the chain
// back to the first run. It keeps nothing between runs, waits for nothing,
// and knows nothing of the requests that follow it: they are on the canvas.

import {NAME_PART_MAX, REQUEST_ID_MAX} from "./request";
import {REQUEST_ID, areaId} from "./topic-names";

export interface RoutineConfig {
  name: string;
}

export function normaliseRoutineConfig(config: {name?: unknown}): RoutineConfig {
  const name = typeof config.name === "string" ? config.name.trim() : "";
  if (!areaId(name)) throw new Error("name is required, with a letter or digit");
  return {name};
}

// The longest first run's ID, and the length a nested run's ID keeps to by
// leaving out the oldest runs between the first and its own: either leaves
// room for a request's 40-character name and its send's number (up to six
// characters) within a request ID's 128.
export const RUN_ID_MAX = REQUEST_ID_MAX - NAME_PART_MAX - 2 - 6;

// Where a nested run sits: the run that started it, the first run of the
// chain, and how deep it is (the first run is 1).
export interface RunChain {
  parentRunId: string;
  rootRunId: string;
  depth: number;
}

// The run on the message that came in, from an earlier routine: null if
// there is none; "invalid" if it can't start a nested run.
export function parentRun(routine: {runId?: unknown; rootRunId?: unknown; depth?: unknown} | undefined): (RunChain & {path: string[]}) | "invalid" | null {
  if (!routine || routine.runId === undefined) return null;
  const parent = routine.runId;
  if (typeof parent !== "string" || !REQUEST_ID.test(parent)) return "invalid";
  // A first run's msg.routine has no chain: it is its own root, at depth 1.
  const root = typeof routine.rootRunId === "string" && parent.startsWith(routine.rootRunId + ":") ? routine.rootRunId : parent;
  if (root.length > RUN_ID_MAX) return "invalid";
  const depth = root === parent ? 1 : Number.isInteger(routine.depth) && (routine.depth as number) > 1 ? routine.depth as number : 2;
  return {parentRunId: parent, rootRunId: root, depth, path: root === parent ? [] : parent.slice(root.length + 1).split(":")};
}

// A nested run's ID: "<first run's ID>:<run>:…:<its own run>", each run
// after the first a number in base 36 no other nested run since Node-RED
// started has. Its parent's ID is its own without the last part. If it
// would pass RUN_ID_MAX, the oldest runs after the first are left out: the
// first and its own always stay.
export function nestedRunId(parent: RunChain & {path: string[]}, run: number): string {
  const path = [...parent.path, run.toString(36)];
  while (path.length > 1 && parent.rootRunId.length + path.join(":").length + 1 > RUN_ID_MAX) path.shift();
  return [parent.rootRunId, ...path].join(":");
}

// Whose ID a first run carries: a caller's (msg.routine.requestId) when it
// gives one, which must leave room for each request's name after it;
// otherwise one made here, named after the routine. Null: the caller's
// can't be used.
export function routineRunId(config: RoutineConfig, given: unknown, made: (prefix: string) => string): string | null {
  if (given === undefined) return made(areaId(config.name).slice(0, 40));
  return typeof given === "string" && given.length <= RUN_ID_MAX && REQUEST_ID.test(given) ? given : null;
}
