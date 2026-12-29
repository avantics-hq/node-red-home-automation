"use strict";

// The order a theatre activity's targets are sent their intents in. Most
// activities send every target its intent at once. One that puts the receiver
// to standby (an Off) stops it last: the display and the source go first, with
// the lighting and backlighting, and the receiver once the display and the
// source have each reported for the request, whether ready or not. A display
// or source still on when the receiver goes to standby can wake it again
// (HDMI-CEC). Pure: it orders, the controller sends.

import type {ActivityProfile, TheatreTarget} from "./theatre-profiles";
import type {HeldStage, TargetCommand} from "./theatre-state";

// What the receiver's standby waits for.
const BEFORE_STANDBY: readonly TheatreTarget[] = ["display", "source"];

// The intents to send now, and those held back, in the order they're due.
export function intentStages(profile: ActivityProfile, commands: TargetCommand[]): {now: TargetCommand[]; held: HeldStage[]} {
  if (profile.avr.power !== "standby") return {now: commands, held: []};
  return {
    now: commands.filter((command) => command.target !== "avr"),
    held: [{after: [...BEFORE_STANDBY], commands: commands.filter((command) => command.target === "avr")}]
  };
}

// The targets a held stage's intent hasn't been sent to yet.
export function heldTargets(held: readonly HeldStage[]): TheatreTarget[] {
  return held.flatMap((stage) => stage.commands.map((command) => command.target));
}
