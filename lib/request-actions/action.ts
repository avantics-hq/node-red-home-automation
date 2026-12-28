"use strict";

// A request action: one request a controller takes from a flow, described for
// the editor (its arguments, and where a target node's own settings give their
// choices) and built as that controller's own input message. A request node
// sends these; the controllers themselves don't use them.

// What an action needs, by name, as a step gives it. Absent: not given.
export type ActionArgs = Readonly<Record<string, unknown>>;

// Where a target node's own settings give an argument's choices: a setting
// saved as JSON, read as a list of names ("list"), an object's keys ("keys")
// or a list of objects' ids ("ids").
export interface ChoicesFromSetting {
  setting: string;
  read: "list" | "keys" | "ids";
}

export interface ActionArgument {
  name: string;
  label: string;
  // "choice": one of its choices; "choices": a list of them; "time": HH:MM.
  type: "choice" | "choices" | "number" | "boolean" | "text" | "time";
  required: boolean;
  // Its choices when they are always the same.
  choices?: readonly string[];
  // Or where they come from on the target node.
  choicesFrom?: ChoicesFromSetting;
  min?: number;
  max?: number;
}

export interface RequestAction {
  id: string;
  label: string;
  // Whether the controller answers it (msg.answer, under the requestId it
  // was built with). One that doesn't still acts on it.
  answers: boolean;
  arguments: readonly ActionArgument[];
  // Not offered for a target node whose setting has this value, such as a
  // cover that only opens and closes.
  notWhen?: {setting: string; equals: string};
  // The message the controller takes: checking the arguments is the
  // controller's, which rejects or refuses what it can't use.
  build(args: ActionArgs, requestId: string): Record<string, unknown>;
}

// One controller type's actions, by its node type.
export interface ControllerActions {
  type: string;
  label: string;
  actions: readonly RequestAction[];
}

// The arguments given, without those absent.
export function given(args: ActionArgs, names: readonly string[]): Record<string, unknown> {
  const present: Record<string, unknown> = {};
  for (const name of names) if (args[name] !== undefined) present[name] = args[name];
  return present;
}

// The switches given as true, so a false one leaves the controller's default.
export function switchedOn(args: ActionArgs, names: readonly string[]): Record<string, true> {
  const on: Record<string, true> = {};
  for (const name of names) if (args[name] === true) on[name] = true;
  return on;
}
