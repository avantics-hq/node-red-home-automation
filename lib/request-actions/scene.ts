"use strict";

// A lighting scene: start or end it, in msg.scene.

import type {ControllerActions} from "./action";

const scene: ControllerActions = {
  type: "home-lighting-scene",
  label: "lighting scene",
  actions: [{
    id: "start",
    label: "start",
    answers: true,
    arguments: [],
    build: (_args, requestId) => ({scene: {kind: "start", requestId}})
  }, {
    id: "end",
    label: "end",
    answers: true,
    arguments: [],
    build: (_args, requestId) => ({scene: {kind: "end", requestId}})
  }]
};

export default scene;
