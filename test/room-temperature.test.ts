"use strict";

// An independent room temperature for the heating node (lib/room-temperature.ts).

import assert from "node:assert/strict";
import test from "node:test";
import {roomInput, roomNow, roomRecheckAt, takeRoom, type RoomReading} from "../lib/room-temperature";

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 22, 12, minutes)).toISOString();

test("a room temperature: a temperature reading (°F converted) or its availability; other measurements quietly not this node's; other sources refused", () => {
  assert.deepEqual(roomInput({source: "temperature", payload: 21.4, unit: "celsius", observedAt: at(0)}), {kind: "value", temperatureC: 21.4, observedAt: at(0)});
  assert.deepEqual(roomInput({source: "temperature", payload: 70.52, unit: "fahrenheit"}), {kind: "value", temperatureC: 21.4, observedAt: null});
  assert.deepEqual(roomInput({source: "temperature", payload: null, available: false, observedAt: at(1)}), {kind: "availability", available: false, observedAt: at(1)});
  for (const source of ["humidity", "co2", "voc", "pm25", "air-quality-score"]) {
    assert.deepEqual(roomInput({source, payload: 1}), {kind: "other-measurement", source}, source);
  }
  assert.deepEqual(roomInput({source: "temperature", payload: 21, unit: "percent"}), {kind: "refused", reason: "wrong-unit", detail: "percent"});
  assert.deepEqual(roomInput({source: "temperature", payload: "warm"}), {kind: "refused", reason: "not-a-number", detail: '"warm"'});
  assert.deepEqual(roomInput({source: "contact", payload: "open"}), {kind: "refused", reason: "wrong-source", detail: "contact"});
  // Not a reading: msg.heating, or no source.
  assert.equal(roomInput({heating: {kind: "observed"}, source: "temperature"}), null);
  assert.equal(roomInput({payload: 21}), null);
});

test("kept: never back in time; unavailable drops the value; stale after the node's Stale after", () => {
  let room: RoomReading | null = null;
  room = takeRoom(room, {kind: "value", temperatureC: 21.4, observedAt: at(10)}, at(10)).room;
  // An older reading arriving late: changes nothing.
  const late = takeRoom(room, {kind: "value", temperatureC: 19, observedAt: at(5)}, at(11));
  assert.deepEqual([late.taken, late.room], [false, room]);
  // Without its own time: taken as of now.
  room = takeRoom(room, {kind: "value", temperatureC: 21.6, observedAt: null}, at(12)).room;
  assert.deepEqual(room, {temperatureC: 21.6, observedAt: at(12), available: true});
  // Stale after 30 minutes; 0 never.
  assert.equal(roomNow(room, Date.parse(at(41)), 30 * 60_000), 21.6);
  assert.equal(roomNow(room, Date.parse(at(42)), 30 * 60_000), null);
  assert.equal(roomNow(room, Date.parse(at(600)), 0), 21.6);
  assert.equal(roomRecheckAt(room, 30 * 60_000), Date.parse(at(42)));
  // Unavailable: no value, even after it's available again, until the next reading.
  room = takeRoom(room, {kind: "availability", available: false, observedAt: at(13)}, at(13)).room;
  assert.deepEqual([room?.temperatureC, roomNow(room, Date.parse(at(13)), 0)], [null, null]);
  room = takeRoom(room, {kind: "availability", available: true, observedAt: at(14)}, at(14)).room;
  assert.equal(roomNow(room, Date.parse(at(14)), 0), null);
});
