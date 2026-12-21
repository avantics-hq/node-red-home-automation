"use strict";

// Every compatibility rule the package keeps for flows, settings and saved
// state from before the current major version, in one place. The code for
// each carries a "compat: <id>" comment over the block that implements it
// (test/compat-register.test.ts holds the two together), so a major
// version's removals are mechanical: find the id, remove its blocks.
//
// removedIn: the major version that removes it. null: a lasting rule, such
// as a setting a flow saved before it existed reading as its default, which
// isn't a shim and stays.

export interface CompatRule {
  id: string;
  // What it keeps working.
  what: string;
  // Since when the old way is gone or deprecated.
  since: string;
  removedIn: "8.0" | null;
}

export const COMPAT: readonly CompatRule[] = [
  {id: "renamed-types", since: "7.0", removedIn: "8.0",
    what: "The 22 node types renamed in 7.0 (home-<name> to home-device-, home-lighting- and home-theatre-<name>) still register under their old names, warn once and offer Replace."},
  {id: "publish-through-output", since: "7.0", removedIn: "8.0",
    what: "A node that published through its output before 7.0 is marked (publishesThroughOutput) so its dialog says what to delete once a Broker is chosen."},
  {id: "publish-old-settings", since: "6.2", removedIn: "8.0",
    what: "A node saved before the Publish choice reads its two old settings, publishState and discovery, as the choice they meant."},
  {id: "area-named-entities", since: "3.0", removedIn: "8.0",
    what: "A room or theatre state contract saved before node IDs (idScheme not set) keeps its area-named Home Assistant entities."},
  {id: "room-pre-6", since: "6.0", removedIn: "8.0",
    what: "A room saved before 6.0 (Zigbee2MQTT topics in its targets, circadian settings) is an invalid configuration until migrated, with the editor's migration help, and the circadian topics it published are cleared."},
  {id: "light-units-6", since: "6.0", removedIn: "8.0",
    what: "Light values in Zigbee2MQTT's own units (brightness 1-254, color_temp in mireds), removed in 6.0, are left out of commands with a warning."},
  {id: "light-fields-7", since: "7.0", removedIn: "8.0",
    what: "Light fields the light contract doesn't name (effects, transition), deprecated in 6.x, are left out with a warning."},
  {id: "avr-receiver-units", since: "6.0", removedIn: "8.0",
    what: "The receiver's own 0-98 volume (bounds and requests), removed in 6.0, is refused visibly; volumes saved in those units before 5.0 are read in dB."},
  {id: "avr-denon-text", since: "7.0", removedIn: "8.0",
    what: "Receiver commands and readings as Denon text, removed in 7.0, are refused visibly; a node saved on them sends nothing until switched."},
  {id: "display-own-devices", since: "7.0", removedIn: "8.0",
    what: "The display controller's own TV, screen and meter hosts and its projector toggles, removed in 7.0, are ignored and said; the broadlink ir node still takes display_command."},
  {id: "backlighting-device-messages", since: "7.0", removedIn: "8.0",
    what: "The backlighting device messages (Drives backlighting, msg.backlightingCommand), removed in 7.0, are refused visibly by the controller and the wled node."},
  {id: "motion-removed-inputs", since: "7.0", removedIn: "8.0",
    what: "The motion policy's global-enabled and a device's own light report, removed in 7.0, are refused visibly; a false global-enabled left in context is ignored."},
  {id: "device-report-inputs", since: "7.0", removedIn: "8.0",
    what: "A device's own report as occupancy fusion's payload or the switch policy's action, removed in 7.0, is refused visibly."},
  {id: "device-broker-6-2", since: "7.0", removedIn: "8.0",
    what: "A device node saved before 6.2, when it used MQTT in and out nodes, loads as publishing through its output until a Broker is chosen."},
  {id: "enable-input-words", since: "6.0", removedIn: "8.0",
    what: "Enable inputs such as \"on\" or \"ON\", accepted before 6.0, are refused and said."},
  {id: "saved-state", since: "5.0", removedIn: "8.0",
    what: "Saved state from older versions (holds before 6.1, control states, the switch policy's and the activity lighting's older fields, readings not yet timed, retries) is read into today's shape."},
  {id: "lasting-defaults", since: "—", removedIn: null,
    what: "A setting a flow saved before it existed reads as its default (the time window's kinds and mode, an appliance's input, a scene's power end, a press's confirm, a contract's Publish). Not a shim: it stays."},
  {id: "cover-comfort-unit-labels", since: "7.8", removedIn: null,
    what: "The cover comfort policy's room- and outdoor-temperature inputs, which took any msg.unit as °C before 7.8, keep taking the labels \"°C\" and \"°F\" as celsius and fahrenheit; the readings contract itself uses only the codes. It stays."},
  {id: "lasting-history", since: "—", removedIn: null,
    what: "Comments that explain today's shapes by what came before (the zigbee2mqtt light's commands, the circadian policy's messages, how deprecations are said). No code to remove."}
];
