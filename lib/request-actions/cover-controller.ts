"use strict";

// A cover: open, close, stop, a position or one of its presets, in
// msg.payload, with the caller's ID in msg.coverRequestId.

import {switchedOn, type ActionArgument, type ControllerActions, type RequestAction} from "./action";

// An automatic target is refused while a person's move holds the cover.
const RESPECT_MANUAL: ActionArgument = {name: "respectManual", label: "Not while a person holds it", type: "boolean", required: false};

const POSITION: ActionArgument = {name: "position", label: "Position (0 closed, 100 open)", type: "number", required: true, min: 0, max: 100};

const PRESET: ActionArgument = {name: "preset", label: "Preset", type: "choice", required: true, choicesFrom: {setting: "presets", read: "keys"}};

// A cover's requests, for a cover or a cover group: one that answers takes
// the caller's ID.
export function coverActions(answers: boolean, presets: boolean): RequestAction[] {
  const action = (id: string, label: string, args: readonly ActionArgument[], payload: (args: Record<string, unknown>) => unknown,
    positions = false): RequestAction => ({
    id,
    label,
    answers,
    arguments: args,
    // A cover that only opens and closes has no positions (a group has no
    // such setting of its own).
    ...(positions ? {notWhen: {setting: "coverType", equals: "open-close"}} : {}),
    build: (given, requestId) => ({
      payload: payload(given),
      ...(answers ? {coverRequestId: requestId} : {}),
      ...(args.includes(RESPECT_MANUAL) ? switchedOn(given, ["respectManual"]) : {})
    })
  });
  return [
    action("open", "open", [RESPECT_MANUAL], () => "open"),
    action("close", "close", [RESPECT_MANUAL], () => "close"),
    action("stop", "stop", [], () => "stop"),
    action("position", "move to a position", [POSITION, RESPECT_MANUAL], (args) => args.position, true),
    ...presets ? [action("preset", "move to a preset", [PRESET, RESPECT_MANUAL], (args) => args.preset, true)] : []
  ];
}

const cover: ControllerActions = {
  type: "home-cover-controller",
  label: "cover",
  actions: coverActions(true, true)
};

export default cover;
