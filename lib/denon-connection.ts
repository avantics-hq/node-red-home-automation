"use strict";

// The Denon receiver's network side: a TCP client to its telnet port,
// reconnecting after a drop. A client socket only, no server. Its lines end
// in a carriage return. The receiver takes one telnet client at a time, so
// nothing else should hold that port.
//
// The socket comes from a factory, so the tests use a receiver in memory.

import {createConnection} from "node:net";

export interface LineSocket {
  write(text: string): void;
  end(): void;
  destroy(): void;
  on(event: "connect", listener: () => void): this;
  on(event: "data", listener: (data: Buffer | string) => void): this;
  on(event: "close", listener: () => void): this;
  on(event: "error", listener: (error: Error) => void): this;
}

export type SocketFactory = (host: string, port: number) => LineSocket;

export const socketFactories: {create: SocketFactory} = {
  create: (host, port) => createConnection({host, port}) as unknown as LineSocket
};

export interface DenonConnection {
  // Sends text when connected; false when it isn't, and nothing is sent.
  send(text: string): boolean;
  readonly connected: boolean;
  close(): void;
}

export function denonConnection(
  host: string,
  port: number,
  listeners: {line(line: string): void; state(connected: boolean, reason?: string): void},
  reconnectMs = 5000,
  create: SocketFactory = socketFactories.create
): DenonConnection {
  let socket: LineSocket | null = null;
  let connected = false;
  let closed = false;
  let buffer = "";
  let timer: ReturnType<typeof setTimeout> | undefined;

  function open() {
    if (closed) return;
    buffer = "";
    const current = create(host, port);
    socket = current;
    current.on("connect", () => {
      if (socket !== current) return;
      connected = true;
      listeners.state(true);
    });
    current.on("data", (data) => {
      if (socket !== current) return;
      buffer += typeof data === "string" ? data : data.toString("utf8");
      const lines = buffer.split(/[\r\n]+/);
      buffer = lines.pop() ?? "";
      for (const line of lines) if (line) listeners.line(line);
    });
    current.on("error", (error) => {
      if (socket !== current) return;
      listeners.state(false, (error as Error & {code?: string}).code ?? "error");
    });
    current.on("close", () => {
      if (socket !== current) return;
      const was = connected;
      connected = false;
      socket = null;
      if (was) listeners.state(false, "closed");
      if (!closed) timer = setTimeout(open, reconnectMs);
    });
  }

  open();
  return {
    send(text) {
      if (!connected || !socket) return false;
      socket.write(text);
      return true;
    },
    get connected() {
      return connected;
    },
    close() {
      closed = true;
      clearTimeout(timer);
      socket?.destroy();
      socket = null;
      connected = false;
    }
  };
}
