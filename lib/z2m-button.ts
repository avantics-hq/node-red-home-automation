"use strict";

// A Zigbee2MQTT button or remote as the switch policy's input: the action a
// press publishes becomes the neutral gesture the switch policy takes,
// {source: "switch-action", payload: {action: "single" | "double" | "long"}}.
// No broker connection here: device messages arrive from the node's broker
// subscription.
//
// From Zigbee2MQTT's documentation (MQTT topics and messages, device
// availability, and each model's device page, whose "action" expose lists
// the values below):
// - a device publishes its state as JSON on <base>/<name>, with the press
//   as its "action" property; other reports (battery, link quality) come on
//   the same topic without one, or with it empty;
// - availability is {"state": "online" | "offline"} on
//   <base>/<name>/availability, retained.
// Each model's actions are listed here, fixed: an action outside its list is
// never guessed into a gesture.

import type {TraceEntry} from "./bounded-trace";
import {isObject, parsedPayload} from "./mqtt-message";

export type Gesture = "single" | "double" | "long";

// What one action is, for one button of a model.
type ActionMeaning =
  // A press, as the switch policy's gesture.
  | {gesture: Gesture}
  // The start of a press whose release is the gesture: part of it, not a
  // second one.
  | {part: true}
  // Something other than a press, such as a dial turn: never a gesture.
  | {notAPress: true};

export interface ButtonModel {
  // As Zigbee2MQTT names the model, and as the editor shows it.
  label: string;
  // The buttons a node picks one of, or null for a single button.
  buttons: string[] | null;
  // Each action the model publishes: for a model with buttons, which button
  // it belongs to (null: none, such as a dial) and what it means.
  actions: Record<string, {button: string | null; meaning: ActionMeaning}>;
}

const press = (gesture: Gesture, button: string | null = null) => ({button, meaning: {gesture}});
const part = (button: string | null) => ({button, meaning: {part: true as const}});
const notAPress = {button: null, meaning: {notAPress: true as const}};

// Zigbee2MQTT's device pages, action values.
function hueTapDial(): ButtonModel {
  const actions: ButtonModel["actions"] = {};
  for (const button of ["1", "2", "3", "4"]) {
    actions[`button_${button}_press`] = part(button);
    actions[`button_${button}_press_release`] = press("single", button);
    actions[`button_${button}_hold`] = part(button);
    actions[`button_${button}_hold_release`] = press("long", button);
  }
  for (const direction of ["left", "right"]) {
    for (const speed of ["step", "slow", "fast"]) actions[`dial_rotate_${direction}_${speed}`] = notAPress;
  }
  actions.brightness_step_up = notAPress;
  actions.brightness_step_down = notAPress;
  return {label: "Philips Hue tap dial switch (8719514440937/8719514440999)", buttons: ["1", "2", "3", "4"], actions};
}

const sonoffButton = (label: string): ButtonModel => ({
  label,
  buttons: null,
  actions: {single: press("single"), double: press("double"), long: press("long")}
});

export const BUTTON_MODELS: Record<string, ButtonModel> = {
  "snzb-01": sonoffButton("SONOFF SNZB-01"),
  "snzb-01p": sonoffButton("SONOFF SNZB-01P"),
  // Its ON and OFF buttons. A double press publishes "on" (or "off") twice,
  // with no action of its own: two presses, never paired into a double here.
  // A hold publishes brightness_move_up (or down) and brightness_stop: a
  // dimming, not a press.
  "ikea-e2201": {
    label: "IKEA E2201 (RODRET)",
    buttons: ["on", "off"],
    actions: {
      on: press("single", "on"),
      off: press("single", "off"),
      brightness_move_up: notAPress,
      brightness_move_down: notAPress,
      brightness_stop: notAPress
    }
  },
  // Its scroll wheel: a press publishes "on" and "off" in turn, a double
  // press on_double, a triple press off_double (not a gesture the switch
  // policy has), and a turn brightness_move_to_level. Zigbee2MQTT's support
  // for it is unofficial.
  "ikea-e2490": {
    label: "IKEA E2490 (BILRESA)",
    buttons: null,
    actions: {
      on: press("single"),
      off: press("single"),
      on_double: press("double"),
      off_double: notAPress,
      brightness_move_to_level: notAPress
    }
  },
  "hue-tap-dial": hueTapDial()
};

export interface Z2mButtonConfig {
  // Zigbee2MQTT's base topic: zigbee2mqtt unless changed in its settings.
  baseTopic: string;
  // The device's friendly name in Zigbee2MQTT.
  friendlyName: string;
  // A key of BUTTON_MODELS.
  model: string;
  // For a model with several buttons, the one this node is; null otherwise.
  button: string | null;
}

export interface Z2mButtonState {
  // The gesture last sent, and when.
  last: Gesture | null;
  lastAt: string | null;
  online: boolean | null;
}

export interface Z2mButtonMessage {
  topic?: unknown;
  payload?: unknown;
  retain?: unknown;
}

// For the switch policy.
export type ButtonOutput =
  | {source: "switch-action"; payload: {action: Gesture}; observedAt: string}
  | {source: "switch-availability"; payload: "online" | "offline"};

// Why an action wasn't sent: said once per deploy by the node.
export const NOT_A_PRESS = "not-a-press";
export const UNKNOWN_ACTION = "unknown-action";

export function normaliseZ2mButtonConfig(config: {baseTopic?: unknown; friendlyName?: unknown; model?: unknown; button?: unknown}): Z2mButtonConfig {
  const baseTopic = String(config.baseTopic ?? "").trim().replace(/^\/+|\/+$/g, "") || "zigbee2mqtt";
  // The user's own device's: no default.
  const friendlyName = String(config.friendlyName ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!friendlyName) throw new Error("the device's friendly name is required");
  if (/[+#]/.test(baseTopic) || /[+#]/.test(friendlyName)) throw new Error("the base topic and friendly name can't contain + or #");
  const model = String(config.model ?? "").trim();
  if (!model) throw new Error("the device's model is required");
  const known = BUTTON_MODELS[model];
  if (!known) throw new Error(`unsupported model ${model}: choose one the node lists`);
  const button = String(config.button ?? "").trim();
  if (known.buttons) {
    if (!known.buttons.includes(button)) throw new Error(`${known.label} has buttons ${known.buttons.join(", ")}: choose the one this node is`);
    return {baseTopic, friendlyName, model, button};
  }
  return {baseTopic, friendlyName, model, button: null};
}

export function z2mButtonTopics(config: Z2mButtonConfig) {
  const device = `${config.baseTopic}/${config.friendlyName}`;
  return {device, availability: `${device}/availability`};
}

export function transitionZ2mButton(
  saved: Partial<Z2mButtonState> | undefined,
  msg: Z2mButtonMessage,
  config: Z2mButtonConfig,
  now: Date
) {
  const state: Z2mButtonState = {
    last: saved?.last === "single" || saved?.last === "double" || saved?.last === "long" ? saved.last : null,
    lastAt: typeof saved?.lastAt === "string" ? saved.lastAt : null,
    online: typeof saved?.online === "boolean" ? saved.online : null
  };
  const model = BUTTON_MODELS[config.model]!;
  const topics = z2mButtonTopics(config);
  const outputs: ButtonOutput[] = [];
  const traces: TraceEntry[] = [];
  const trace = (event: string, outcome: string, reason: string | null = null, details: Record<string, unknown> = {}) => {
    traces.push({event, outcome, reason, details});
  };

  if (msg.topic === topics.device) {
    const report = parsedPayload(msg.payload);
    if (!isObject(report)) throw new Error(`${topics.device} must carry the device's state object`);
    state.online = true;
    const action = typeof report.action === "string" ? report.action : "";
    if (!action) {
      // A report with no press in it (battery, link quality, or the action
      // cleared after one).
      trace("report", "read", "no-action");
    } else if (msg.retain === true) {
      // A press is never retained on purpose: an old one, not a press now.
      trace("action", "ignored", "retained", {action});
    } else {
      const entry = model.actions[action];
      if (!entry) {
        trace("action", "ignored", UNKNOWN_ACTION, {action});
      } else if ("notAPress" in entry.meaning) {
        trace("action", "ignored", NOT_A_PRESS, {action});
      } else if (config.button !== null && entry.button !== config.button) {
        // Another button's: its own node sends it.
        trace("action", "ignored", "other-button", {action, button: entry.button});
      } else if ("part" in entry.meaning) {
        // Its release sends the gesture.
        trace("action", "ignored", "press-started", {action});
      } else {
        const gesture = entry.meaning.gesture;
        state.last = gesture;
        state.lastAt = now.toISOString();
        outputs.push({source: "switch-action", payload: {action: gesture}, observedAt: now.toISOString()});
        trace("action", "sent", null, {action, gesture});
      }
    }
  } else if (msg.topic === topics.availability) {
    // {"state": "online"}, or the plain "online" of older setups.
    const received = parsedPayload(msg.payload);
    const value = isObject(received) ? received.state : received;
    if (value !== "online" && value !== "offline") throw new Error(`${topics.availability} must say online or offline`);
    state.online = value === "online";
    outputs.push({source: "switch-availability", payload: value});
    trace("availability", value);
  } else {
    trace("message", "ignored", "other-topic", {topic: typeof msg.topic === "string" ? msg.topic : null});
  }
  return {state, outputs, traces};
}
