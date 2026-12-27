"use strict";

// A cover group: a cover's requests, sent on to each member. It makes its
// own request ID, so it can't answer under the caller's: it acts, and
// doesn't answer. It has no presets of its own.

import type {ControllerActions} from "./action";
import {coverActions} from "./cover-controller";

const coverGroup: ControllerActions = {
  type: "home-cover-group",
  label: "cover group",
  actions: coverActions(false, false)
};

export default coverGroup;
