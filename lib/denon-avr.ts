"use strict";

// A Denon (or Marantz) receiver as a device: the receiver contract's neutral
// commands (msg.avr_command) become Denon's text protocol, and its status
// lines become neutral readings (msg.avr), for an AVR controller in its
// neutral mode. The source codes and the volume scale are this node's: the
// controller knows sources by name and volume in dB. The protocol itself is
// denon-protocol.ts; the connection is the node's (a TCP client).

import {
  formatVolumeCommand,
  parseAvrLine,
  parseSourceCodes,
  POWER_ON,
  POWER_STANDBY,
  QUERY_COMMAND,
  selectSource,
  ZONE_ON
} from "./denon-protocol";

export interface DenonAvrConfig {
  host: string;
  port: number;
  // Source names, as the AVR controller knows them, to Denon source codes.
  sources: Record<string, string>;
}

export interface NeutralAvrCommand {
  operation?: unknown;
  power?: unknown;
  mainZone?: unknown;
  source?: unknown;
  volumeDb?: unknown;
}

export interface NeutralAvrReading {
  kind: "observed";
  power?: "on" | "standby";
  mainZone?: "on" | "off";
  // A source name, or null for a code with no name here.
  source?: string | null;
  volumeDb?: number | null;
  observedAt: string;
}

export function normaliseDenonAvrConfig(config: {host?: unknown; port?: unknown; sources?: unknown}): DenonAvrConfig {
  // The user's own receiver's: no default host.
  const host = String(config.host ?? "").trim();
  if (!/^[a-zA-Z0-9.-]+$/.test(host)) throw new Error("the receiver's host is required");
  const port = config.port === undefined || config.port === null || config.port === "" ? 23 : Number(config.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("the port must be 1 to 65535");
  let sources: unknown = config.sources;
  if (typeof sources === "string") {
    try {
      sources = JSON.parse(sources || "{}");
    } catch {
      throw new Error("Sources JSON is not valid JSON");
    }
  }
  return {host, port, sources: parseSourceCodes(sources)};
}

// The receiver's text for a neutral command, or an error naming what's wrong
// (an unknown source, a volume off its scale).
export function denonCommand(command: NeutralAvrCommand, config: DenonAvrConfig): string {
  switch (command.operation) {
  case "query":
    return QUERY_COMMAND;
  case "power":
    if (command.power === "on") return POWER_ON;
    if (command.power === "standby") return POWER_STANDBY;
    throw new Error("power must be on or standby");
  case "main_zone":
    if (command.mainZone === "on") return ZONE_ON;
    throw new Error("main_zone must be on");
  case "source": {
    const name = typeof command.source === "string" ? command.source : "";
    const code = config.sources[name];
    if (!code) throw new Error(`no Denon source code for "${name}": add it to Sources JSON`);
    return selectSource(code);
  }
  case "volume":
    if (typeof command.volumeDb !== "number") throw new Error("volume needs volumeDb");
    return formatVolumeCommand(command.volumeDb);
  default:
    throw new Error(`unknown receiver command ${String(command.operation)}`);
  }
}

// A status line as a neutral reading; null for a line that isn't one.
export function denonReading(line: string, config: DenonAvrConfig, now: Date): NeutralAvrReading | null {
  const parsed = parseAvrLine(line, config.sources);
  if (!parsed) return null;
  const observedAt = now.toISOString();
  if (parsed.field === "power") return {kind: "observed", power: parsed.value, observedAt};
  if (parsed.field === "mainZone") return {kind: "observed", mainZone: parsed.value, observedAt};
  if (parsed.field === "source") return {kind: "observed", source: parsed.value, observedAt};
  return {kind: "observed", volumeDb: parsed.value, observedAt};
}
