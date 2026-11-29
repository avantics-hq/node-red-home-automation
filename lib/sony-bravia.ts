"use strict";

// A Sony Bravia TV's power over its own local REST API, which has no MQTT:
// from Sony's description of it, a JSON-RPC POST to
// http://<host>/sony/system, authenticated by the pre-shared key set on the
// TV (its X-Auth-PSK header). getPowerStatus answers
// {"result": [{"status": "active" | "standby"}]}; setPowerStatus takes
// [{"status": true | false}]. A failed call answers {"error": [code, text]}.
//
// The TV pushes nothing, so it is read when asked: the display controller
// asks on its own schedule.

import {codedError, host, responseJson, safeReason} from "./transports/http-json";

export interface BraviaConfig {
  host: string;
  psk: string;
  timeoutMs: number;
}

export type BraviaPower = "on" | "standby";

// The display controller's TV commands, as it sends them on its device
// output (msg.display_command).
export interface BraviaCommand {
  device?: unknown;
  operation?: unknown;
  generation?: unknown;
  power?: unknown;
}

export function normaliseBraviaConfig(config: {host?: unknown; timeoutMs?: unknown}, psk: unknown): BraviaConfig {
  // The user's own TV's: no defaults.
  const tvHost = host(config.host, "the TV's host");
  const key = String(psk ?? "");
  if (!key) throw new Error("the TV's pre-shared key is required");
  const timeout = config.timeoutMs === undefined || config.timeoutMs === null || config.timeoutMs === "" ? 5000 : Number(config.timeoutMs);
  if (!Number.isFinite(timeout) || timeout < 250) throw new Error("the timeout must be at least 250 ms");
  return {host: tvHost, psk: key, timeoutMs: timeout};
}

async function braviaCall(config: BraviaConfig, fetch: typeof globalThis.fetch, method: string, id: number, params: unknown[]) {
  const response = await fetch(`http://${config.host}/sony/system`, {
    method: "POST",
    headers: {"Content-Type": "application/json", "X-Auth-PSK": config.psk},
    body: JSON.stringify({method, id, params, version: "1.0"}),
    signal: AbortSignal.timeout(config.timeoutMs)
  });
  return responseJson<{result?: Array<{status?: unknown}>}>(response);
}

export async function readBraviaPower(config: BraviaConfig, fetch: typeof globalThis.fetch): Promise<BraviaPower> {
  const body = await braviaCall(config, fetch, "getPowerStatus", 50, []);
  const value = String(body.result?.[0]?.status ?? "").toLowerCase();
  if (value === "active" || value === "on") return "on";
  if (value === "standby" || value === "off") return "standby";
  throw codedError("Unknown Bravia power status", "invalid_power_status");
}

export async function setBraviaPower(config: BraviaConfig, fetch: typeof globalThis.fetch, power: BraviaPower): Promise<void> {
  await braviaCall(config, fetch, "setPowerStatus", 55, [{status: power === "on"}]);
}

// The answer to one of the display controller's commands: a reading
// (msg.display) for query_power, nothing after a set_power (the controller
// reads again to confirm), or transport_failed with a short reason. Any
// other device's command isn't for this node: undefined.
export async function braviaAnswer(command: BraviaCommand, config: BraviaConfig, fetch: typeof globalThis.fetch, now = () => new Date()) {
  if (command.device !== "tv") return undefined;
  const generation = Number(command.generation) || 0;
  const operation = String(command.operation);
  try {
    if (operation === "query_power") {
      const power = await readBraviaPower(config, fetch);
      return {display: {kind: "observed" as const, device: "tv" as const, power, source: "device", generation, observedAt: now().toISOString()}};
    }
    if (operation === "set_power" && (command.power === "on" || command.power === "standby")) {
      await setBraviaPower(config, fetch, command.power);
      return null;
    }
    throw codedError("Unsupported TV command", "unsupported_command");
  } catch (error) {
    return {display: {kind: "transport_failed" as const, device: "tv" as const, operation, generation, reason: safeReason(error)}};
  }
}
