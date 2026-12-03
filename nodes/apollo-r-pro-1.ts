"use strict";

import {esphomeSensorNode} from "./esphome-sensor";

// Its entities are in ESPHOME_MODELS["apollo-r-pro-1"] (lib/esphome-sensor.ts).
export = esphomeSensorNode("home-device-apollo-r-pro-1", "apollo-r-pro-1", "home-apollo-r-pro-1");
