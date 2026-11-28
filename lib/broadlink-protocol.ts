"use strict";

// The Broadlink local network protocol, for an IR blaster: our own codec,
// written from the public protocol description ("Broadlink RM2 network
// protocol", the protocol.md document published with the python-broadlink
// project; the description only, no library code). What it says, and what we
// use:
//
// - Encryption: AES in CBC mode. The initial key is 09 76 28 34 3f e9 9e 23
//   76 5c 15 13 ac cf 8b 02; the IV is 56 2e 17 99 6d 09 3d 28 dd b3 ba 69
//   5a 2e 6f 58.
// - Checksum: "Construct the packet and set checksum bytes to zero. Add each
//   byte to the starting value of 0xbeaf, wrapping after 0xffff."
// - Discovery, a 48 byte packet: 0x08-0x0b the offset from GMT (LE 32 bit),
//   0x0c-0x0d the year (LE 16), 0x0e seconds, 0x0f minutes, 0x10 hours, 0x11
//   day of the week (Monday = 1), 0x12 day of the month, 0x13 month,
//   0x18-0x1b local IP address, 0x1c-0x1d source port (LE 16), 0x20-0x21 the
//   checksum (LE 16), 0x26 = 06; the rest 00. The response holds the device
//   type at 0x34-0x35 (LE 16) and the device's MAC address at 0x3a-0x3f.
// - A command packet: a 56 byte header, then the encrypted payload. 0x00-0x07
//   5a a5 aa 55 5a a5 aa 55; 0x20-0x21 the checksum of the full packet (LE
//   16); 0x24-0x25 the device type (LE 16); 0x26-0x27 the command code (LE
//   16); 0x28-0x29 the packet count (LE 16); 0x2a-0x2f a MAC address;
//   0x30-0x33 the device ID from authorisation (00 before); 0x34-0x35 the
//   checksum of the unencrypted payload (LE 16); the rest 00. The payload
//   checksum is set first, then the payload is encrypted and appended, then
//   the full-packet checksum is taken over everything.
// - Authorisation: command 0x0065 with an 80 byte payload: 0x04-0x12 a
//   15-digit value for this client, 0x13 = 01, 0x2d = 01, 0x30-0x7f a
//   NUL-terminated name. The response's payload, from 0x38, decrypted with the
//   default key, holds the device ID at 0x00-0x03 and the device's key at
//   0x04-0x13; all further packets use them.
// - With command 0x006a: payload 03 then zeros enters learning mode; 04 then
//   zeros reads back what was learnt. "Byte 0x22 of the response contains a
//   little-endian 16 bit error code. If this is 0, a code has been obtained."
//   The captured data is at 0x04 onwards of the decrypted payload.
// - Sending data, command 0x006a: 0x00 = 02, 0x01-0x03 = 00, then the code:
//   0x26 for IR, a repeat count, the data's length (LE 16), and pulse lengths
//   in 2^-15 s units, paired ON, OFF.
//
// What the description doesn't settle, and is assumed here until a live test
// on a real device confirms it:
// - The MAC at 0x2a-0x2f, which the description calls "Local": we send the
//   device's own, from its discovery response.
// - Discovery is described as a broadcast; we send it to the configured host
//   alone, and read the device type and MAC from its answer.
// - RM4-class devices (an RM4 mini): the description is RM2-era and
//   doesn't cover them. From observed library behaviour (how python-broadlink
//   handles an RM4 mini, read to understand it; nothing taken from its code):
//   a data payload is preceded by a little-endian 16 bit count of what
//   follows (the 4 byte operation and the data), and a decrypted answer
//   starts with the same count, its data running from 0x06 to that count
//   plus 2. To be confirmed by a live test. Only the RM4 mini is supported
//   for now, so only this framing is written; the description's own (no
//   prefix) isn't.

import {createCipheriv, createDecipheriv} from "node:crypto";

export const DEFAULT_KEY = Buffer.from("097628343fe99e23765c1513accf8b02", "hex");
export const IV = Buffer.from("562e17996d093d28ddb3ba695a2e6f58", "hex");
export const COMMAND_AUTH = 0x0065;
export const COMMAND_DATA = 0x006a;
const MAGIC = Buffer.from([0x5a, 0xa5, 0xaa, 0x55, 0x5a, 0xa5, 0xaa, 0x55]);
const HEADER = 0x38;

export function checksum(data: Uint8Array): number {
  let sum = 0xbeaf;
  for (const byte of data) sum = (sum + byte) & 0xffff;
  return sum;
}

// AES-128-CBC over a payload padded with zeros to a whole number of blocks
// (zeros don't change the checksum).
function padded(payload: Buffer): Buffer {
  const length = Math.ceil(Math.max(payload.length, 1) / 16) * 16;
  return Buffer.concat([payload, Buffer.alloc(length - payload.length)]);
}

export function encrypt(key: Buffer, payload: Buffer): Buffer {
  const cipher = createCipheriv("aes-128-cbc", key, IV).setAutoPadding(false);
  return Buffer.concat([cipher.update(padded(payload)), cipher.final()]);
}

export function decrypt(key: Buffer, data: Buffer): Buffer {
  if (data.length % 16 !== 0) throw protocolError("bad_length", "encrypted payload isn't whole blocks");
  const decipher = createDecipheriv("aes-128-cbc", key, IV).setAutoPadding(false);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

export function protocolError(code: string, message: string): Error & {code: string} {
  return Object.assign(new Error(message), {code});
}

export function helloPacket(now: Date, localIp: [number, number, number, number], port: number): Buffer {
  const packet = Buffer.alloc(0x30);
  packet.writeInt32LE(-now.getTimezoneOffset() / 60, 0x08);
  packet.writeUInt16LE(now.getFullYear(), 0x0c);
  packet[0x0e] = now.getSeconds();
  packet[0x0f] = now.getMinutes();
  packet[0x10] = now.getHours();
  packet[0x11] = now.getDay() === 0 ? 7 : now.getDay();
  packet[0x12] = now.getDate();
  packet[0x13] = now.getMonth() + 1;
  Buffer.from(localIp).copy(packet, 0x18);
  packet.writeUInt16LE(port & 0xffff, 0x1c);
  packet[0x26] = 0x06;
  packet.writeUInt16LE(checksum(packet), 0x20);
  return packet;
}

export interface DeviceIdentity {
  deviceType: number;
  mac: Buffer;
}

export function parseHello(response: Buffer): DeviceIdentity {
  if (response.length < 0x40) throw protocolError("bad_response", "discovery answer too short");
  return {deviceType: response.readUInt16LE(0x34), mac: Buffer.from(response.subarray(0x3a, 0x40))};
}

export interface Session extends DeviceIdentity {
  deviceId: Buffer;
  key: Buffer;
}

export function commandPacket(session: Session, command: number, count: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(HEADER);
  MAGIC.copy(header, 0);
  header.writeUInt16LE(session.deviceType, 0x24);
  header.writeUInt16LE(command, 0x26);
  header.writeUInt16LE(count & 0xffff, 0x28);
  session.mac.copy(header, 0x2a);
  session.deviceId.copy(header, 0x30);
  header.writeUInt16LE(checksum(payload), 0x34);
  const packet = Buffer.concat([header, encrypt(session.key, payload)]);
  packet.writeUInt16LE(checksum(packet), 0x20);
  return packet;
}

// A command's answer: its error code (0x22), and its payload decrypted with
// the key in use.
export function parseResponse(response: Buffer, key: Buffer): {error: number; payload: Buffer} {
  if (response.length < HEADER || !response.subarray(0, 8).equals(MAGIC)) throw protocolError("bad_response", "not a Broadlink answer");
  const error = response.readUInt16LE(0x22);
  const body = response.subarray(HEADER);
  return {error, payload: error === 0 && body.length ? decrypt(key, body) : Buffer.alloc(0)};
}

// The session before authorisation: the device's identity, ID zero, and the
// published default key.
export function unauthorised(identity: DeviceIdentity): Session {
  return {...identity, deviceId: Buffer.alloc(4), key: DEFAULT_KEY};
}

export function authPayload(clientId = "000000000000001", name = "node-red"): Buffer {
  const payload = Buffer.alloc(0x50);
  Buffer.from(clientId.padStart(15, "0").slice(-15), "ascii").copy(payload, 0x04);
  payload[0x13] = 0x01;
  payload[0x2d] = 0x01;
  Buffer.from(name.slice(0, 0x4f), "ascii").copy(payload, 0x30);
  return payload;
}

export function parseAuth(payload: Buffer, identity: DeviceIdentity): Session {
  if (payload.length < 0x14) throw protocolError("bad_response", "authorisation answer too short");
  return {...identity, deviceId: Buffer.from(payload.subarray(0, 4)), key: Buffer.from(payload.subarray(4, 0x14))};
}

// A data command's payload (learn 03, check 04, send 02), with RM4-class
// framing: the length of what follows, as a little-endian 16 bit prefix.
export function dataPayload(operation: number, data: Buffer = Buffer.alloc(0)): Buffer {
  const body = Buffer.concat([Buffer.from([operation, 0, 0, 0]), data]);
  const prefix = Buffer.alloc(2);
  prefix.writeUInt16LE(body.length, 0);
  return Buffer.concat([prefix, body]);
}

// The captured data in a decrypted check answer: after the RM4 length
// prefix and the 4 byte operation field, up to the length the prefix gives.
export function capturedData(payload: Buffer): Buffer {
  const length = payload.length >= 2 ? payload.readUInt16LE(0) : 0;
  return Buffer.from(payload.subarray(6, Math.min(payload.length, 2 + length)));
}

// A code as Broadlink's IR format holds it: 26 (IR), a repeat count, the
// data's length (LE 16), then the pulses. Only IR codes are sent.
export function irCode(base64: string): Buffer {
  const code = Buffer.from(String(base64).trim(), "base64");
  if (code.length < 4 || code[0] !== 0x26) throw new Error("the power code must be a Broadlink IR code (base64, starting 0x26)");
  if (code.readUInt16LE(2) + 4 > code.length) throw new Error("the power code is shorter than its length says");
  return code;
}
