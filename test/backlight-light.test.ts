"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {backlightCommandId, backlightIdGeneration, backlightingEventFor, lightCommandFor} from "../lib/backlight-light";

test("the backlighting controller's commands as the light contract's, with its generation in the id (6.8)", () => {
  assert.deepEqual(lightCommandFor({operation: "set_power", requestId: "tv-1", generation: 4, power: "on", attempt: 2}, "backlight"),
    {kind: "command", target: "backlight", state: "ON", source: "backlighting", id: "backlighting:4:2"});
  assert.deepEqual(lightCommandFor({operation: "observe", requestId: null, generation: 0, power: null, attempt: 0}, "backlight"),
    {kind: "observe", target: "backlight", refresh: true});
  assert.equal(backlightCommandId({generation: 7, attempt: 1}), "backlighting:7:1");
  assert.deepEqual([backlightIdGeneration("backlighting:7:1"), backlightIdGeneration("c12"), backlightIdGeneration(undefined)], [7, null, null]);
});

test("a light's readings as the controller's events: the answered generation kept, so an old one is still stale (6.8)", () => {
  const observed = (id?: string) => ({kind: "observed" as const, target: "backlight", on: true, fields: [], showsLast: true, observedAt: "2026-11-30T21:00:00.000Z", ...(id ? {id} : {})});
  // Answering generation 3: generation 3, even with generation 5 in hand.
  assert.deepEqual(backlightingEventFor(observed("backlighting:3:1"), "backlight", 5),
    {kind: "observed", generation: 3, power: "on", observedAt: "2026-11-30T21:00:00.000Z"});
  // Answering nothing of its own (a change made elsewhere): the generation in hand.
  assert.equal((backlightingEventFor(observed(), "backlight", 5) as {generation: number}).generation, 5);
  assert.deepEqual(backlightingEventFor({kind: "command_result", target: "backlight", id: "backlighting:5:1", ok: false, reason: "unavailable"}, "backlight", 5),
    {kind: "command_result", generation: 5, ok: false, reason: "unavailable"});
  // Another light, another commander's result, availability: nothing.
  assert.equal(backlightingEventFor(observed("backlighting:5:1"), "lamp", 5), null);
  assert.equal(backlightingEventFor({kind: "command_result", target: "backlight", id: "room-1", ok: true}, "backlight", 5), null);
  assert.equal(backlightingEventFor({kind: "availability", target: "backlight", online: false}, "backlight", 5), null);
});
