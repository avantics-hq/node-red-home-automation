"use strict";

// The display's device I/O: the TV, screen and projector meter over HTTP.
// Deprecated, removed in 7.0: device nodes (such as sony bravia) on the
// controller's device output take its place, device by device.
// Kept apart from lib/'s pure reducers; it depends on the display
// reducer's types, never the reverse, and is used by the display node.
import type {DisplayDevice, DisplayMessage} from "../display-mode-controller";
import {braviaAnswer} from "../sony-bravia";
import {codedError, host, responseJson, safeReason} from "./http-json";


interface DeviceResponse {
  current_pos?: unknown;
  state?: unknown;
  apower?: unknown;
}


export interface DisplayTransportOptions {
  tvHost: string;
  tvPsk: string;
  screenHost: string;
  projectorMeterHost: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

export interface DisplayTransportCommand {
  device: DisplayDevice;
  operation: string;
  generation: number;
  power?: string;
  position?: number;
}

// The Shelly cover's states, as the display reads a screen.
const SCREEN_STATES: Record<string, string> = {
  open: "open",
  closed: "closed",
  opening: "opening",
  closing: "closing",
  stopped: "stopped"
};

export class DisplayTransport {
  readonly tvHost: string;
  readonly tvPsk: string;
  readonly screenHost: string;
  readonly projectorMeterHost: string;
  readonly timeoutMs: number;
  readonly fetch: typeof globalThis.fetch;

  constructor(options: DisplayTransportOptions) {
    // Optional: without it, a sony bravia node on the device output answers
    // the TV's commands.
    this.tvHost = String(options.tvHost || "").trim() ? host(options.tvHost, "tvHost") : "";
    this.tvPsk = String(options.tvPsk || "");
    if (this.tvHost && !this.tvPsk) throw new Error("tvPsk is required");
    // Optional: without it, a cover node on the device output moves and
    // reads the screen.
    this.screenHost = String(options.screenHost || "").trim() ? host(options.screenHost, "screenHost") : "";
    // Optional: without it, the projector's power comes from the flow.
    this.projectorMeterHost = String(options.projectorMeterHost || "").trim()
      ? host(options.projectorMeterHost, "projectorMeterHost")
      : "";
    this.timeoutMs = Math.max(250, Number(options.timeoutMs || 5000));
    this.fetch = options.fetch || globalThis.fetch;
    if (typeof this.fetch !== "function") throw new Error("fetch is unavailable");
  }

  signal(): AbortSignal {
    return AbortSignal.timeout(this.timeoutMs);
  }

  async shellyGet(deviceHost: string, component: string): Promise<DeviceResponse> {
    const response = await this.fetch(`http://${deviceHost}/rpc/${component}`, {signal: this.signal()});
    return responseJson<DeviceResponse>(response);
  }

  async shellyPost(deviceHost: string, component: string, params: Record<string, unknown>): Promise<void> {
    const response = await this.fetch(`http://${deviceHost}/rpc/${component}`, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(params),
      signal: this.signal()
    });
    await responseJson<DeviceResponse>(response, true);
  }

  async execute(command: DisplayTransportCommand, now = new Date()): Promise<DisplayMessage | null> {
    const common = {
      generation: command.generation,
      observedAt: now.toISOString()
    };
    try {
      if (command.device === "tv" && this.tvHost) {
        const answer = await braviaAnswer(command, {host: this.tvHost, psk: this.tvPsk, timeoutMs: this.timeoutMs}, this.fetch, () => now);
        return answer ?? null;
      }
      if (command.device === "screen" && command.operation === "query_position") {
        const body = await this.shellyGet(this.screenHost, "Cover.GetStatus?id=0");
        const position = typeof body.current_pos === "number" && Number.isFinite(body.current_pos) &&
          body.current_pos >= 0 && body.current_pos <= 100 ? body.current_pos : null;
        // Normalised to open, closed, opening, closing or stopped. A screen
        // that doesn't know its position (not calibrated) still says whether
        // it is fully open or closed, or neither: enough for a screen opened
        // by its own command, even one left part-way, which is then sent
        // open or closed. A position out of range is no reading at all.
        const state = SCREEN_STATES[String(body.state)] ?? "stopped";
        if (body.current_pos !== undefined && body.current_pos !== null && position === null) {
          throw codedError("Shelly cover reported no usable position", "invalid_screen_position");
        }
        return {
          display: {
            kind: "observed",
            device: "screen",
            position,
            state,
            source: "shelly-cover",
            ...common
          }
        };
      }
      // Open or close: to the position the command carries, or with none,
      // by the screen's own open and close.
      if (command.device === "screen" && (command.operation === "open" || command.operation === "close")) {
        if (typeof command.position === "number") {
          await this.shellyPost(this.screenHost, "Cover.GoToPosition", {id: 0, pos: command.position});
        } else {
          await this.shellyPost(this.screenHost, command.operation === "open" ? "Cover.Open" : "Cover.Close", {id: 0});
        }
        return null;
      }
      if (command.device === "projector" && command.operation === "query_power" && this.projectorMeterHost) {
        const body = await this.shellyGet(this.projectorMeterHost, "Switch.GetStatus?id=1");
        const watts = body.apower;
        if (typeof watts !== "number" || !Number.isFinite(watts) || watts < 0) {
          throw codedError("Shelly switch reported no usable power", "invalid_projector_power");
        }
        return {
          display: {
            kind: "observed",
            device: "projector",
            watts,
            source: "shelly-power",
            ...common
          }
        };
      }
      throw new Error("Unsupported display transport command");
    } catch (error) {
      return {
        display: {
          kind: "transport_failed",
          device: command.device,
          operation: command.operation,
          generation: command.generation,
          reason: safeReason(error)
        }
      };
    }
  }
}
