"use strict";

// Room lighting: an intent (lights on, off or toggled, with values) or a
// release of an owner's lights, in msg.lighting.

import {given, switchedOn, type ActionArgument, type ControllerActions} from "./action";

// Absent: every light in the room.
const TARGETS: ActionArgument = {name: "targets", label: "Lights (none: all of them)", type: "choices", required: false, choicesFrom: {setting: "targets", read: "ids"}};

const OWNER: ActionArgument = {name: "owner", label: "Owner", type: "text", required: false};

// The intent's light values, given flat and sent as its values.
const VALUES: readonly ActionArgument[] = [
  {name: "brightnessPct", label: "Brightness %", type: "number", required: false, min: 0, max: 100},
  {name: "colorTempKelvin", label: "Colour temperature (K)", type: "number", required: false, min: 1},
  {name: "hue", label: "Colour hue", type: "number", required: false, min: 0, max: 360},
  {name: "saturation", label: "Colour saturation %", type: "number", required: false, min: 0, max: 100},
  {name: "transitionSeconds", label: "Transition (s)", type: "number", required: false, min: 0}
];

// The room's own rules for an intent, each off unless switched on.
const SWITCHES: readonly ActionArgument[] = [
  // A person's change (manual): it reaches lights an owner holds.
  {name: "manual", label: "As a person's change", type: "boolean", required: false},
  {name: "updateOnOnly", label: "Only lights already on", type: "boolean", required: false},
  {name: "updateOffOnly", label: "Only lights already off", type: "boolean", required: false},
  {name: "preserveManual", label: "Leave lights a person set", type: "boolean", required: false}
];

function lightValues(args: Record<string, unknown>): Record<string, unknown> | null {
  const values = given(args, ["brightnessPct", "colorTempKelvin", "transitionSeconds"]);
  if (args.hue !== undefined || args.saturation !== undefined) values.colour = {hue: args.hue, saturation: args.saturation};
  return Object.keys(values).length ? values : null;
}

const room: ControllerActions = {
  type: "home-lighting-room-controller",
  label: "room lighting",
  actions: [{
    id: "intent",
    label: "set lights",
    answers: true,
    arguments: [
      {name: "state", label: "On or off", type: "choice", required: true, choices: ["ON", "OFF", "TOGGLE"]},
      TARGETS,
      ...VALUES,
      OWNER,
      ...SWITCHES
    ],
    build: (args, requestId) => {
      const values = lightValues(args);
      return {lighting: {
        kind: "intent",
        ...given(args, ["state", "targets", "owner"]),
        ...(values ? {values} : {}),
        ...switchedOn(args, SWITCHES.map(({name}) => name)),
        requestId
      }};
    }
  }, {
    id: "release",
    label: "release an owner's lights",
    answers: true,
    arguments: [TARGETS, {...OWNER, label: "Owner (none: every owner)"}],
    build: (args, requestId) => ({lighting: {kind: "release", ...given(args, ["targets", "owner"]), requestId}})
  }]
};

export default room;
