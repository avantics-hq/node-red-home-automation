"use strict";

// The hot water node: a zigbee2mqtt heating node's water channel (its second
// output), read-only.

import {channelNode} from "./heating-channel";

export = channelNode({
  type: "home-house-hot-water",
  channel: "water",
  name: "hot-water",
  label: "Hot water",
  fields: ["mode", "running"],
  status: (reading) => [reading.running ? "on" : reading.running === false ? "off" : "",
    typeof reading.mode === "string" ? `(${reading.mode})` : ""].filter(Boolean).join(" ")
});
