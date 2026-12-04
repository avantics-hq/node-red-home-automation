"use strict";

import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import test from "node:test";
import {transitionAvr, type AvrConfig} from "../lib/avr-controller";
import {denonCommand, denonReading, normaliseDenonAvrConfig} from "../lib/denon-avr";
import {denonConnection, type LineSocket} from "../lib/denon-connection";

const receiver = normaliseDenonAvrConfig({host: "avr.invalid", sources: JSON.stringify({shield: "SAT/CBL", playstation: "GAME"})});
const at = (seconds: number) => new Date(Date.parse("2026-11-29T10:00:00Z") + seconds * 1000);

test("denon avr: the receiver contract's neutral commands become Denon text, source codes and volume scale its own", () => {
  assert.equal(denonCommand({operation: "query"}, receiver), "PW?\rZM?\rSI?\rMV?\r");
  assert.equal(denonCommand({operation: "power", power: "on"}, receiver), "PWON\r");
  assert.equal(denonCommand({operation: "power", power: "standby"}, receiver), "PWSTANDBY\r");
  assert.equal(denonCommand({operation: "main_zone", mainZone: "on"}, receiver), "ZMON\r");
  assert.equal(denonCommand({operation: "source", source: "playstation"}, receiver), "SIGAME\r");
  assert.equal(denonCommand({operation: "volume", volumeDb: -45}, receiver), "MV35\r");
  assert.equal(denonCommand({operation: "volume", volumeDb: -44.5}, receiver), "MV355\r");
  assert.throws(() => denonCommand({operation: "source", source: "radio"}, receiver), /no Denon source code for "radio": add it to Sources JSON/);
  assert.throws(() => denonCommand({operation: "volume", volumeDb: 30}, receiver), /between -80 and 18 dB/);
  assert.throws(() => denonCommand({operation: "dance"}, receiver), /unknown receiver command/);
});

test("denon avr: status lines become neutral readings: source by name, volume in dB", () => {
  assert.deepEqual(denonReading("PWON", receiver, at(1)), {kind: "observed", power: "on", observedAt: at(1).toISOString()});
  assert.deepEqual(denonReading("PWSTANDBY", receiver, at(1))?.power, "standby");
  assert.deepEqual(denonReading("ZMOFF", receiver, at(1))?.mainZone, "off");
  assert.deepEqual(denonReading("SISAT/CBL", receiver, at(1))?.source, "shield");
  assert.equal(denonReading("SITUNER", receiver, at(1))?.source, null, "a code with no name here");
  assert.equal(denonReading("MV355", receiver, at(1))?.volumeDb, -44.5);
  assert.equal(denonReading("MVMAX 98", receiver, at(1)), null);
});

test("denon avr: settings: a host required, port 23 by default, unique codes", () => {
  assert.throws(() => normaliseDenonAvrConfig({host: "", sources: "{}"}), /host is required/);
  assert.equal(normaliseDenonAvrConfig({host: "avr.invalid", sources: "{}"}).port, 23);
  assert.throws(() => normaliseDenonAvrConfig({host: "avr.invalid", port: 0, sources: "{}"}), /port/);
  assert.throws(() => normaliseDenonAvrConfig({host: "avr.invalid", sources: "{\"a\":\"X\",\"b\":\"X\"}"}), /unique/);
});

// A socket in memory, as the receiver's telnet port.
class FakeSocket extends EventEmitter {
  written: string[] = [];
  destroyed = false;
  write(text: string) { this.written.push(text); }
  end() { this.destroyed = true; }
  destroy() { this.destroyed = true; }
}

test("denon avr connection: lines split on carriage returns across chunks; nothing sent while down; reconnects after a drop", async () => {
  const sockets: FakeSocket[] = [];
  const lines: string[] = [];
  const states: Array<[boolean, string | undefined]> = [];
  const connection = denonConnection("avr.invalid", 23, {line: (line) => lines.push(line), state: (up, reason) => states.push([up, reason])}, 10,
    () => { const socket = new FakeSocket(); sockets.push(socket); return socket as unknown as LineSocket; });
  assert.equal(connection.send("PW?\r"), false, "not connected yet");
  sockets[0]!.emit("connect");
  assert.equal(connection.send("PW?\r"), true);
  assert.deepEqual(sockets[0]!.written, ["PW?\r"]);
  sockets[0]!.emit("data", Buffer.from("PWON\rSI"));
  sockets[0]!.emit("data", "SAT/CBL\rMV35\r");
  assert.deepEqual(lines, ["PWON", "SISAT/CBL", "MV35"]);
  sockets[0]!.emit("close");
  assert.equal(connection.connected, false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(sockets.length, 2, "a new connection after the drop");
  sockets[1]!.emit("connect");
  assert.deepEqual(states, [[true, undefined], [false, "closed"], [true, undefined]]);
  connection.close();
  assert.equal(sockets[1]!.destroyed, true);
});

test("the AVR controller: commands carry no Denon text, sources by name, and neutral readings drive it", () => {
  const neutral: AvrConfig = {area: "", sources: {shield: "shield", playstation: "playstation"},
    retryMs: 1000, maxAttempts: 3, minVolumeDb: -80, maxVolumeDb: -20};
  const reading = (fields: Record<string, unknown>) => ({avr: {kind: "observed" as const, observedAt: at(0).toISOString(), ...fields}});
  let result = transitionAvr(undefined, reading({power: "standby", mainZone: "off", source: "shield", volumeDb: -50}), neutral, at(0));
  result = transitionAvr(result.state, {avr: {kind: "intent", requestId: "r-1", generation: 1, power: "on", source: "playstation"}}, neutral, at(1));
  assert.deepEqual([result.commands[0]!.avrCommand.operation, result.commands[0]!.avrCommand.power], ["power", "on"]);
  assert.equal("payload" in result.commands[0]!, false, "no Denon text");
  result = transitionAvr(result.state, reading({power: "on"}), neutral, at(2));
  assert.deepEqual(result.commands.map(({avrCommand}) => [avrCommand.operation, avrCommand.mainZone]), [["main_zone", "on"]]);
  result = transitionAvr(result.state, reading({mainZone: "on"}), neutral, at(3));
  assert.deepEqual(result.commands.map(({avrCommand}) => [avrCommand.operation, avrCommand.source]), [["source", "playstation"]]);
  result = transitionAvr(result.state, reading({source: "playstation"}), neutral, at(4));
  assert.equal(result.state.phase, "ready");
  // A volume, in dB.
  result = transitionAvr(result.state, {avr: {kind: "volume", requestId: "v-1", mode: "absolute", valueDb: -45}}, neutral, at(5));
  assert.deepEqual(result.commands.map(({avrCommand}) => [avrCommand.operation, avrCommand.volumeDb]), [["volume", -45]]);
});
