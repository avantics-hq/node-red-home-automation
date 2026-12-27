"use strict";

// Circadian lighting: sleep on or off, circadian lighting on or off, and the
// wake and bed times, in msg.lighting.

import {given, type ControllerActions} from "./action";

const circadian: ControllerActions = {
  type: "home-lighting-circadian-policy",
  label: "circadian lighting",
  actions: [{
    id: "sleep",
    label: "sleep on or off",
    answers: true,
    arguments: [{name: "enabled", label: "Sleep", type: "boolean", required: true}],
    build: (args, requestId) => ({lighting: {kind: "sleep", enabled: args.enabled, requestId}})
  }, {
    id: "circadian",
    label: "circadian lighting on or off",
    answers: true,
    arguments: [{name: "enabled", label: "Circadian lighting", type: "boolean", required: true}],
    build: (args, requestId) => ({lighting: {kind: "circadian", enabled: args.enabled, requestId}})
  }, {
    id: "times",
    label: "set wake and bed times",
    answers: true,
    // Either or both; one not given stays as it is.
    arguments: [
      {name: "wakeTime", label: "Wake time", type: "time", required: false},
      {name: "bedTime", label: "Bed time", type: "time", required: false}
    ],
    build: (args, requestId) => ({lighting: {kind: "schedule", ...given(args, ["wakeTime", "bedTime"]), requestId}})
  }]
};

export default circadian;
