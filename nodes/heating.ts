"use strict";

// The heating node: a zigbee2mqtt heating node's heat channel (its first
// output), read-only.

import {MODE_FIELDS, modeStatus} from "../lib/heating-reporting";
import {channelNode} from "./heating-channel";

export = channelNode({
  type: "home-house-heating",
  watchTemperature: true,
  channel: "heat",
  name: "heating",
  label: "Heating",
  fields: ["temperatureC", "setpointC", "targetOff", "mode", "running", ...MODE_FIELDS],
  // Its target: a setpoint, or off; off on auto is the schedule's off period.
  status: (reading) => [reading.running ? "on" : reading.running === false ? "off" : "",
    typeof reading.temperatureC === "number" ? `${reading.temperatureC}°C` : "",
    typeof reading.setpointC === "number" ? `→ ${reading.setpointC}°C` : "",
    modeStatus(reading),
    reading.targetOff === true && reading.displayMode === "auto" ? "· off by schedule" : ""].filter(Boolean).join(" ")
});
