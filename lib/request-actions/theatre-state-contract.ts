"use strict";

// The home theatre, through its state contract: an activity request
// (msg.theatre), answered by the activity controller behind it.

import type {ControllerActions} from "./action";

const theatre: ControllerActions = {
  type: "home-theatre-state-contract",
  label: "home theatre",
  actions: [{
    id: "activity",
    label: "start an activity",
    answers: true,
    arguments: [
      {name: "activity", label: "Activity", type: "choice", required: true, choicesFrom: {setting: "activities", read: "list"}}
    ],
    build: (args, requestId) => ({theatre: {kind: "request", requestId, activity: args.activity}})
  }]
};

export default theatre;
