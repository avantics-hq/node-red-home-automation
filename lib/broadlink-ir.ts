"use strict";

// One Broadlink IR blaster, over its local protocol (broadlink-protocol.ts):
// found by its host, authorised with the published default key, then sent a
// code or put in learning mode. The network is behind a transport (one
// packet out, its answer back), so the node uses UDP and the tests a device
// in memory.

import {
  authPayload,
  capturedData,
  COMMAND_AUTH,
  COMMAND_DATA,
  commandPacket,
  dataPayload,
  DEFAULT_KEY,
  helloPacket,
  parseAuth,
  parseHello,
  parseResponse,
  protocolError,
  unauthorised,
  type Session
} from "./broadlink-protocol";

export interface BroadlinkTransport {
  // Sends one packet to the device and resolves with its answer, or rejects
  // (code "timeout") when none comes in time.
  exchange(packet: Buffer): Promise<Buffer>;
}

const LEARN = 0x03;
const CHECK = 0x04;
const SEND = 0x02;

export class BroadlinkIr {
  private session: Session | null = null;
  private count = Math.floor(Math.random() * 0xffff);

  // An RM4 mini, the one model supported for now (RM4 framing).
  constructor(
    private readonly transport: BroadlinkTransport,
    private readonly now: () => Date = () => new Date()
  ) {}

  get connected(): boolean {
    return this.session !== null;
  }

  // Discovery, sent to the host alone, then authorisation. The local IP and
  // port in the discovery packet are left 0: the device answers the packet's
  // source.
  async connect(): Promise<void> {
    this.session = null;
    const identity = parseHello(await this.transport.exchange(helloPacket(this.now(), [0, 0, 0, 0], 0)));
    const answer = parseResponse(await this.transport.exchange(this.packet(unauthorised(identity), COMMAND_AUTH, authPayload())), DEFAULT_KEY);
    // A device locked in the Broadlink app refuses local control here.
    if (answer.error !== 0) throw protocolError("auth_refused", `the device refused authorisation (error ${answer.error})`);
    this.session = parseAuth(answer.payload, identity);
  }

  // Sends a code. On a failure (no answer, an error), it authorises again
  // once and retries: a device that restarted has forgotten the session.
  async send(code: Buffer): Promise<void> {
    try {
      await this.data(SEND, code, true);
    } catch {
      await this.connect();
      await this.data(SEND, code, true);
    }
  }

  // Learning mode, then the captured code once the remote's button is
  // pressed, or null when nothing came within `timeoutMs`.
  async learn(timeoutMs: number, pollMs: number, sleep: (ms: number) => Promise<void>): Promise<Buffer | null> {
    if (!this.session) await this.connect();
    await this.data(LEARN, Buffer.alloc(0), true);
    const until = this.now().getTime() + timeoutMs;
    while (this.now().getTime() < until) {
      await sleep(pollMs);
      // Error non-zero: nothing captured yet.
      const answer = await this.data(CHECK, Buffer.alloc(0), false);
      if (answer.error === 0) {
        const code = capturedData(answer.payload);
        if (code.length) return code;
      }
    }
    return null;
  }

  private packet(session: Session, command: number, payload: Buffer): Buffer {
    this.count = (this.count + 1) & 0xffff;
    return commandPacket(session, command, this.count, payload);
  }

  private async data(operation: number, data: Buffer, mustSucceed: boolean) {
    if (!this.session) await this.connect();
    const session = this.session!;
    const answer = parseResponse(await this.transport.exchange(this.packet(session, COMMAND_DATA, dataPayload(operation, data))), session.key);
    if (mustSucceed && answer.error !== 0) throw protocolError("device_error", `the device answered error ${answer.error}`);
    return answer;
  }
}
