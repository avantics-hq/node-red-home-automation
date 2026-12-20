"use strict";

// The hot water node: a zigbee2mqtt heating node's water channel (its second
// output), read-only.

import {MODE_FIELDS, modeStatus} from "../lib/heating-reporting";
import {channelNode} from "./heating-channel";

export = channelNode({
  type: "home-house-hot-water",
  channel: "water",
  name: "hot-water",
  label: "Hot water",
  // Not the temperature: the receiver's is its own nominal value, not the cylinder's.
  fields: ["mode", "running", ...MODE_FIELDS],
  cylinder: true,
  status: (reading) => [reading.running ? "on" : reading.running === false ? "off" : "", modeStatus(reading)].filter(Boolean).join(" ")
});
