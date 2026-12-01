"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {
  TOGGLE_COOLDOWN,
  TOGGLE_SHUTDOWN_CONFIRM,
  TOGGLE_START,
  cooldownPending,
  holdForWarmup,
  togglePowerSatisfied
} from "../lib/toggle-power";

const timing = {pollMs: 250, queryTimeoutMs: 1000, warmupMs: 1500, minimumWarmupMs: 1000, shutdownConfirmMs: 2000, cooldownMs: 1500};

test("a projector power sequence: each step's end, the warm-up hold, and the cool-down", () => {
  assert.deepEqual(["on", "standby", "transitioning"].map((power) => togglePowerSatisfied(TOGGLE_START, power as never)), [true, false, false]);
  assert.equal(togglePowerSatisfied(TOGGLE_COOLDOWN, "standby"), true);
  assert.equal(togglePowerSatisfied("tv_on", "on"), undefined, "not a toggle-power step");
  // On before the minimum warm-up: look again then, not yet done.
  const start = {operation: TOGGLE_START, readyAt: 1000, deadlineAt: 1500};
  assert.deepEqual([holdForWarmup(start, "on", 400), holdForWarmup(start, "on", 1000), holdForWarmup(start, "standby", 400)], [1000, null, null]);
  // Shutdown: the cool-down, until it reads standby. A toggle step saved before 7.0 still ends on standby.
  assert.deepEqual(cooldownPending("projector", "set_power", 3000, timing).deadlineAt, 4500);
  assert.equal(togglePowerSatisfied(TOGGLE_SHUTDOWN_CONFIRM, "standby"), true);
});
