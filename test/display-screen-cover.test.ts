"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import type {DisplayCommand} from "../lib/display-mode-controller";
import {screenCoverCommand, screenFromCover} from "../lib/display-screen-cover";

const command = (operation: string, extra: Record<string, unknown> = {}): DisplayCommand =>
  ({device: "screen", operation, requestId: "req-1", generation: 7, attempt: 1, ...extra});

test("the screen's commands become cover commands: observe, set_position to the viewing position, or its own open and close", () => {
  const common = {requestId: "req-1", generation: 7, attempt: 1};
  assert.deepEqual(screenCoverCommand(command("query_position")), {operation: "observe", ...common});
  assert.deepEqual(screenCoverCommand(command("open", {position: 82})), {operation: "set_position", position: 82, ...common});
  assert.deepEqual(screenCoverCommand(command("open")), {operation: "open", ...common});
  // Close always runs to the end, even with a viewing position set.
  assert.deepEqual(screenCoverCommand(command("close")), {operation: "close", ...common});
  assert.equal(screenCoverCommand(command("dance")), null);
});

test("a cover's readings become the screen's: its position, and open, closed, moving or stopped", () => {
  const observedAt = "2026-11-28T20:00:00.000Z";
  const read = (position: number, motion?: string) =>
    (screenFromCover({kind: "observed", position, ...(motion ? {motion} : {}), observedAt}, null) as {display: Record<string, unknown>}).display;
  assert.deepEqual(read(100, "stopped"), {kind: "observed", device: "screen", position: 100, state: "open", source: "device", observedAt});
  assert.deepEqual([read(0).state, read(82, "stopped").state, read(40, "opening").state, read(60, "closing").state],
    ["closed", "stopped", "opening", "closing"]);
});

test("a cover's failure fails the screen's last command; a success or availability says nothing", () => {
  assert.deepEqual(screenFromCover({kind: "command_result", generation: 7, ok: false, reason: "not-calibrated"}, {operation: "open"}),
    {display: {kind: "transport_failed", device: "screen", operation: "open", generation: 7, reason: "not-calibrated"}});
  assert.deepEqual(screenFromCover({kind: "command_result", generation: 7, ok: false}, null),
    {display: {kind: "transport_failed", device: "screen", operation: "query_position", generation: 7, reason: "cover-failed"}});
  assert.equal(screenFromCover({kind: "command_result", generation: 7, ok: true}, {operation: "open"}), null);
  assert.equal(screenFromCover({kind: "availability", online: false}, null), null);
  assert.equal(screenFromCover("nonsense", null), null);
});
