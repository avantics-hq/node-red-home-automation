"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {BroadlinkIr} from "../lib/broadlink-ir";
import {
  authPayload,
  capturedData,
  checksum,
  commandPacket,
  dataPayload,
  decrypt,
  DEFAULT_KEY,
  encrypt,
  helloPacket,
  irCode,
  parseHello,
  unauthorised
} from "../lib/broadlink-protocol";
import {fakeBroadlink, irCodeOf} from "./helpers/fake-broadlink";

// Written from the protocol description's tables (lib/broadlink-protocol.ts).

const noWait = async () => undefined;

test("the checksum starts at 0xbeaf and adds each byte, wrapping after 0xffff", () => {
  assert.equal(checksum(Buffer.alloc(0)), 0xbeaf);
  assert.equal(checksum(Buffer.from([1, 2, 3])), 0xbeaf + 6);
  assert.equal(checksum(Buffer.alloc(0x200, 0xff)), (0xbeaf + 0x200 * 0xff) & 0xffff);
});

test("AES-128-CBC with the published key and IV round-trips, padded with zeros to whole blocks", () => {
  const sealed = encrypt(DEFAULT_KEY, Buffer.from("hello"));
  assert.equal(sealed.length, 16);
  assert.deepEqual(decrypt(DEFAULT_KEY, sealed), Buffer.concat([Buffer.from("hello"), Buffer.alloc(11)]));
});

test("discovery is 48 bytes laid out as the description's table", () => {
  const packet = helloPacket(new Date(2026, 10, 28, 21, 7, 42), [192, 0, 2, 1], 0x1234);
  assert.equal(packet.length, 0x30);
  assert.equal(packet.readUInt16LE(0x0c), 2026);
  assert.deepEqual([...packet.subarray(0x0e, 0x14)], [42, 7, 21, 6, 28, 11], "seconds, minutes, hours, Saturday = 6, day, month");
  assert.deepEqual([...packet.subarray(0x18, 0x1c)], [192, 0, 2, 1]);
  assert.equal(packet.readUInt16LE(0x1c), 0x1234);
  assert.equal(packet[0x26], 0x06);
  const blank = Buffer.from(packet);
  blank.writeUInt16LE(0, 0x20);
  assert.equal(packet.readUInt16LE(0x20), checksum(blank));
  // A Sunday is 7, the week starting Monday = 1.
  assert.equal(helloPacket(new Date(2026, 10, 29), [0, 0, 0, 0], 0)[0x11], 7);
  const answer = Buffer.alloc(0x40);
  answer.writeUInt16LE(0x6026, 0x34);
  Buffer.from("a1b2c3d4e5f6", "hex").copy(answer, 0x3a);
  assert.deepEqual(parseHello(answer), {deviceType: 0x6026, mac: Buffer.from("a1b2c3d4e5f6", "hex")});
});

test("a command packet: the magic, type, command, count, MAC and ID at their offsets, and both checksums", () => {
  const identity = {deviceType: 0x6026, mac: Buffer.from("a1b2c3d4e5f6", "hex")};
  const payload = authPayload();
  const packet = commandPacket(unauthorised(identity), 0x0065, 7, payload);
  assert.deepEqual([...packet.subarray(0, 8)], [0x5a, 0xa5, 0xaa, 0x55, 0x5a, 0xa5, 0xaa, 0x55]);
  assert.equal(packet.readUInt16LE(0x24), 0x6026);
  assert.equal(packet.readUInt16LE(0x26), 0x0065);
  assert.equal(packet.readUInt16LE(0x28), 7);
  assert.equal(packet.subarray(0x2a, 0x30).toString("hex"), "a1b2c3d4e5f6");
  assert.equal(packet.subarray(0x30, 0x34).toString("hex"), "00000000", "no ID before authorisation");
  assert.equal(packet.readUInt16LE(0x34), checksum(payload), "the unencrypted payload's");
  const blank = Buffer.from(packet);
  blank.writeUInt16LE(0, 0x20);
  assert.equal(packet.readUInt16LE(0x20), checksum(blank), "the whole packet's, its own bytes zero");
  assert.deepEqual(decrypt(DEFAULT_KEY, packet.subarray(0x38)), payload);
});

test("the authorisation payload is 80 bytes: a 15-digit client value, 01 at 0x13 and 0x2d, and a name at 0x30", () => {
  const payload = authPayload("123456789012345", "node-red");
  assert.equal(payload.length, 0x50);
  assert.equal(payload.subarray(0x04, 0x13).toString("ascii"), "123456789012345");
  assert.deepEqual([payload[0x13], payload[0x2d]], [1, 1]);
  assert.equal(payload.subarray(0x30, 0x38).toString("ascii"), "node-red");
  assert.equal(payload[0x38], 0, "NUL-terminated");
});

test("data payloads: the RM4 mini's count of what follows, then the operation and the data", () => {
  const code = irCodeOf([0x10, 0x20]);
  assert.deepEqual([...dataPayload(0x02, code)], [4 + code.length, 0, 2, 0, 0, 0, ...code]);
  assert.deepEqual([...dataPayload(0x03)], [4, 0, 3, 0, 0, 0]);
  const answer = Buffer.concat([Buffer.from([4 + code.length, 0, 4, 0, 0, 0]), code, Buffer.alloc(5)]);
  assert.deepEqual(capturedData(answer), code, "to the count, not the padding");
});

test("a power code must be a Broadlink IR code, as base64", () => {
  const code = irCodeOf([0x24, 0x92, 0x12, 0x12]);
  assert.deepEqual(irCode(code.toString("base64")), code);
  assert.throws(() => irCode(Buffer.from([0xb2, 0, 1, 0, 9]).toString("base64")), /IR code/, "RF isn't IR");
  assert.throws(() => irCode(Buffer.from([0x26, 0, 9, 0, 1]).toString("base64")), /shorter than its length/);
  assert.throws(() => irCode(""), /IR code/);
});

test("the blaster: discovery and authorisation, then a code sent with the device's own key and ID", async () => {
  const {device, transport} = fakeBroadlink();
  const blaster = new BroadlinkIr(transport);
  await blaster.connect();
  assert.equal(blaster.connected, true);
  const code = irCodeOf([0x01, 0x24, 0x92, 0x12, 0x12, 0x00, 0x0d, 0x05]);
  await blaster.send(code);
  assert.deepEqual(device.sent, [code]);
  // Each packet counts up.
  const counts = device.packets.slice(1).map((packet) => packet.readUInt16LE(0x28));
  assert.equal(counts[1], (counts[0]! + 1) & 0xffff);
});

test("the blaster authorises again once when the device has forgotten the session, as after a restart", async () => {
  const {device, transport} = fakeBroadlink();
  const blaster = new BroadlinkIr(transport);
  await blaster.connect();
  device.restart();
  const code = irCodeOf([0x10, 0x20]);
  await blaster.send(code);
  assert.deepEqual(device.sent, [code]);
  // Still refused after one new authorisation: it gives up with the reason.
  device.locked = true;
  device.restart();
  await assert.rejects(blaster.send(code), {code: "auth_refused"});
});

test("a device locked in the Broadlink app refuses authorisation; a silent one times out", async () => {
  const locked = fakeBroadlink();
  locked.device.locked = true;
  await assert.rejects(new BroadlinkIr(locked.transport).connect(), {code: "auth_refused"});
  const silent = fakeBroadlink();
  silent.device.silent = true;
  await assert.rejects(new BroadlinkIr(silent.transport).connect(), {code: "timeout"});
});

test("learning: the device goes into learning mode, and the code comes back once the remote's button is pressed", async () => {
  const {device, transport} = fakeBroadlink();
  const code = irCodeOf([0x01, 0x24, 0x92, 0x00, 0x0d, 0x05]);
  device.captured = code;
  device.checksUntilCaptured = 2;
  let now = 0;
  const blaster = new BroadlinkIr(transport, () => new Date(now));
  const learnt = await blaster.learn(10000, 1000, async (ms) => { now += ms; });
  assert.deepEqual(learnt, code);
  assert.equal(now, 3000, "two empty checks, then the code");
  // Nothing pressed in time: null.
  const idle = fakeBroadlink();
  now = 0;
  assert.equal(await new BroadlinkIr(idle.transport, () => new Date(now)).learn(5000, 1000, async (ms) => { now += ms; }), null);
  assert.equal(noWait.length, 0);
});
