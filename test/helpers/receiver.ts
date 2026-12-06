"use strict";

// A receiver's Denon lines as its device node reads them, and the AVR
// controller's neutral commands as that node writes them: tests speak the
// receiver's own text at the edges.

import {denonCommand, denonReading, type NeutralAvrCommand} from "../../lib/denon-avr";

// A receiver's Denon lines as its device node (denon avr) reads them, and
// the AVR controller's neutral commands as that node writes them: tests
// speak the receiver's own text at the edges.
export const RECEIVER = {host: "receiver.invalid", port: 23, sources: {shield: "SAT/CBL", playstation: "GAME"}};

export function receiverReads(lines: string): Record<string, unknown> {
  const fields = lines.split(/[\r\n]+/).filter(Boolean).map((line) => denonReading(line, RECEIVER, new Date()))
    .filter((reading) => reading !== null).map(({kind: _kind, observedAt: _at, ...rest}) => rest);
  return {avr: Object.assign({kind: "observed"}, ...fields)};
}

export const receiverText = (message: unknown) => denonCommand((message as {avr_command: NeutralAvrCommand}).avr_command, RECEIVER);
