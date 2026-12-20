"use strict";

// The heating node: a zigbee2mqtt heating node's heat channel (its first
// output), read-only.

import {channelNode} from "./heating-channel";

export = channelNode({
  type: "home-house-heating",
  channel: "heat",
  name: "heating",
  label: "Heating",
  fields: ["temperatureC", "setpointC", "mode", "running"],
  status: (reading) => [reading.running ? "on" : reading.running === false ? "off" : "",
    typeof reading.temperatureC === "number" ? `${reading.temperatureC}°C` : "",
    typeof reading.setpointC === "number" ? `→ ${reading.setpointC}°C` : "",
    typeof reading.mode === "string" ? `(${reading.mode})` : ""].filter(Boolean).join(" ")
});
