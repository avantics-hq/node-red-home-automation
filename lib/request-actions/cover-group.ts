"use strict";

// A cover group: a cover's requests, sent on to each member, with the
// caller's ID in msg.coverRequestId; it answers once its members have. It
// has no presets of its own.

import type {ControllerActions} from "./action";
import {coverActions} from "./cover-controller";

const coverGroup: ControllerActions = {
  type: "home-cover-group",
  label: "cover group",
  actions: coverActions(true, false)
};

export default coverGroup;
