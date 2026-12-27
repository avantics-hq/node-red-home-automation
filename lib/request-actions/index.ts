"use strict";

// Every controller's request actions, one file each: a new controller adds
// its file and its line here. requestActionData is what the editor loads
// (resources/request-actions.json, written by the build): the same, without
// the builders.

import type {ActionArgument, ControllerActions} from "./action";
import theatre from "./theatre-state-contract";
import cover from "./cover-controller";
import coverGroup from "./cover-group";
import room from "./room-controller";
import circadian from "./circadian-policy";
import scene from "./scene";

export const requestActions: readonly ControllerActions[] = [theatre, cover, coverGroup, room, circadian, scene];

export interface ControllerActionData {
  label: string;
  actions: Array<{id: string; label: string; answers: boolean; arguments: readonly ActionArgument[]}>;
}

// By node type.
export function requestActionData(): Record<string, ControllerActionData> {
  return Object.fromEntries(requestActions.map(({type, label, actions}) => [type, {
    label,
    actions: actions.map(({id, label, answers, arguments: args}) => ({id, label, answers, arguments: args}))
  }]));
}
