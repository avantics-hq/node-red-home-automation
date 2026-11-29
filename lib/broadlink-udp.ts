"use strict";

// The Broadlink blaster's network side: one UDP exchange with the device on
// its port 80, a client socket per packet, closed after its answer. No
// listening server. The tests replace create with a device in memory.

import {createSocket} from "node:dgram";
import type {BroadlinkTransport} from "./broadlink-ir";
import {protocolError} from "./broadlink-protocol";

export const broadlinkTransports = {
  create(host: string, port: number, timeoutMs: number): BroadlinkTransport {
    return {
      exchange: (packet) => new Promise<Buffer>((resolve, reject) => {
        const socket = createSocket("udp4");
        const timer = setTimeout(() => finish(protocolError("timeout", "no answer from the device")), timeoutMs);
        let finished = false;
        function finish(error: Error | null, answer?: Buffer) {
          // Once: a late answer after the timeout, or an error after an
          // answer, changes nothing.
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          socket.close();
          if (error) reject(error);
          else resolve(answer!);
        }
        socket.on("error", (error) => finish(error));
        socket.on("message", (answer) => finish(null, answer));
        socket.send(packet, port, host, (error) => { if (error) finish(error); });
      })
    };
  }
};

