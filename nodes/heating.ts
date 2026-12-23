"use strict";

// The heating node: a zigbee2mqtt heating node's heat channel (its first
// output), its Target and controls.

import {MODE_FIELDS} from "../lib/heating-reporting";
import {channelNode} from "./heating-channel";

export = channelNode({
  type: "home-house-heating",
  watchTemperature: true,
  channel: "heat",
  name: "heating",
  label: "Heating",
  fields: ["temperatureC", "setpointC", "targetOff", "mode", "running", ...MODE_FIELDS],
  // Its target, and where it comes from, follow on the status (lib/heating-target.ts).
  status: (reading) => [reading.running ? "on" : reading.running === false ? "off" : "",
    typeof reading.temperatureC === "number" ? `${reading.temperatureC}°C` : ""].filter(Boolean).join(" ")
});
