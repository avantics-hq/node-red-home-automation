"use strict";

// The one publishing setting a node has, Publish in the editor: off ("Don't
// publish"), state ("MQTT state": its state and availability as retained
// MQTT topics, plain MQTT) or discovery ("MQTT state and Home Assistant
// discovery": its entities announced to Home Assistant too, which read that
// state).

import {optionalChoiceSetting} from "./settings";

export const HOME_ASSISTANT_CHOICES = ["off", "state", "discovery"] as const;
export type HomeAssistantChoice = typeof HOME_ASSISTANT_CHOICES[number];

// A node with no Publish but one of the two on/off settings Publish
// replaced switched on: an invalid configuration, said, never read as
// anything. Both off mean off, as Publish not set does.
const OLD_SETTINGS = "it has the older publishState and discovery settings in place of Publish, which aren't read: open the node, choose Publish, and deploy";

// The choice; not set, off (the editor's own default).
export function homeAssistantSetting(config: {homeAssistant?: unknown; publishState?: unknown; discovery?: unknown}): HomeAssistantChoice {
  const choice = optionalChoiceSetting(config.homeAssistant, "Home Assistant", HOME_ASSISTANT_CHOICES);
  if (choice) return choice;
  const on = (value: unknown) => value === true || value === "true";
  if (on(config.publishState) || on(config.discovery)) throw new Error(`re-save this node: ${OLD_SETTINGS}`);
  return "off";
}

// The choice as a node's publishing reads it, and whether it needs an area: unless off.
export function publishingChoice(config: {homeAssistant?: unknown; publishState?: unknown; discovery?: unknown}):
  {choice: HomeAssistantChoice; publishState: boolean; discovery: boolean; needsArea: boolean} {
  const choice = homeAssistantSetting(config);
  return {choice, publishState: choice !== "off", discovery: choice === "discovery", needsArea: choice !== "off"};
}
