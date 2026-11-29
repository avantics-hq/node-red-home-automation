"use strict";

// A Broadlink IR blaster in memory, written from the protocol description
// (see lib/broadlink-protocol.ts): it checks both checksums, decrypts with
// the key in use, and answers discovery, authorisation, learning, checking
// and sending as the description says. No sockets.

import {checksum, decrypt, encrypt, DEFAULT_KEY} from "../../lib/broadlink-protocol";
import type {BroadlinkTransport} from "../../lib/broadlink-ir";

const MAGIC = Buffer.from([0x5a, 0xa5, 0xaa, 0x55, 0x5a, 0xa5, 0xaa, 0x55]);

// An RM4 mini: data payloads and answers carry the RM4 length prefix.
export function fakeBroadlink() {
  const device = {
    type: 0x6026,
    mac: Buffer.from("a1b2c3d4e5f6", "hex"),
    id: Buffer.from("01020304", "hex"),
    key: Buffer.from("00112233445566778899aabbccddeeff", "hex"),
    locked: false,
    silent: false,
    authorised: false,
    learning: false,
    // What the remote's button press gives once learning, after this many checks.
    captured: null as Buffer | null,
    checksUntilCaptured: 0,
    sent: [] as Buffer[],
    packets: [] as Buffer[],
    // Forgets the session, as a restart does.
    restart() {
      device.authorised = false;
    }
  };

  function answer(command: number, error: number, payload: Buffer | null, key: Buffer): Buffer {
    const header = Buffer.alloc(0x38);
    MAGIC.copy(header, 0);
    header.writeUInt16LE(error, 0x22);
    header.writeUInt16LE(device.type, 0x24);
    header.writeUInt16LE(command + 900, 0x26);
    const packet = Buffer.concat([header, payload ? encrypt(key, payload) : Buffer.alloc(0)]);
    packet.writeUInt16LE(checksum(packet), 0x20);
    return packet;
  }

  function framed(body: Buffer): Buffer {
    const prefix = Buffer.alloc(2);
    prefix.writeUInt16LE(body.length, 0);
    return Buffer.concat([prefix, body]);
  }

  function handle(packet: Buffer): Buffer {
    // Discovery: 48 bytes, 0x26 = 06.
    if (packet.length === 0x30 && packet[0x26] === 0x06) {
      const blank = Buffer.from(packet);
      blank.writeUInt16LE(0, 0x20);
      if (checksum(blank) !== packet.readUInt16LE(0x20)) throw new Error("bad discovery checksum");
      const response = Buffer.alloc(0x80);
      response.writeUInt16LE(device.type, 0x34);
      device.mac.copy(response, 0x3a);
      return response;
    }
    if (!packet.subarray(0, 8).equals(MAGIC)) throw new Error("not a command packet");
    const blank = Buffer.from(packet);
    blank.writeUInt16LE(0, 0x20);
    if (checksum(blank) !== packet.readUInt16LE(0x20)) throw new Error("bad packet checksum");
    if (packet.readUInt16LE(0x24) !== device.type || !packet.subarray(0x2a, 0x30).equals(device.mac)) throw new Error("not this device");
    const command = packet.readUInt16LE(0x26);
    const auth = command === 0x0065;
    const key = auth ? DEFAULT_KEY : device.key;
    if (!auth && (!device.authorised || !packet.subarray(0x30, 0x34).equals(device.id))) return answer(command, 0xfff9, null, key);
    const payload = decrypt(key, packet.subarray(0x38));
    if (checksum(payload) !== packet.readUInt16LE(0x34)) return answer(command, 0xfffb, null, key);
    if (auth) {
      if (device.locked || payload[0x13] !== 0x01 || payload[0x2d] !== 0x01) return answer(command, 0xfff6, null, key);
      device.authorised = true;
      return answer(command, 0, Buffer.concat([device.id, device.key]), DEFAULT_KEY);
    }
    if (command !== 0x006a) throw new Error(`unknown command ${command}`);
    const body = payload.subarray(2, 2 + payload.readUInt16LE(0));
    const operation = body[0];
    if (operation === 0x02) {
      // The code's own length is the truth: the payload is padded.
      const code = body.subarray(4);
      device.sent.push(Buffer.from(code.subarray(0, 4 + code.readUInt16LE(2))));
      return answer(command, 0, framed(Buffer.from([0x02, 0, 0, 0])), key);
    }
    if (operation === 0x03) {
      device.learning = true;
      return answer(command, 0, framed(Buffer.from([0x03, 0, 0, 0])), key);
    }
    if (operation === 0x04) {
      if (!device.learning || !device.captured || device.checksUntilCaptured-- > 0) return answer(command, 0xfff6, null, key);
      device.learning = false;
      return answer(command, 0, framed(Buffer.concat([Buffer.from([0x04, 0, 0, 0]), device.captured])), key);
    }
    throw new Error(`unknown operation ${operation}`);
  }

  const transport: BroadlinkTransport = {
    exchange: async (packet) => {
      device.packets.push(packet);
      if (device.silent) throw Object.assign(new Error("no answer"), {code: "timeout"});
      return handle(packet);
    }
  };
  return {device, transport};
}

// An IR code in Broadlink's format: 26, no repeat, the length, then pulses.
export function irCodeOf(pulses: number[]): Buffer {
  const data = Buffer.from(pulses);
  const header = Buffer.from([0x26, 0x00, 0, 0]);
  header.writeUInt16LE(data.length, 2);
  return Buffer.concat([header, data]);
}
