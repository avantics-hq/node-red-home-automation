"use strict";

// A device's own local HTTP JSON API, as the device nodes and the display
// controller's built-in connections call it: hosts checked, a JSON object
// answer or a coded error, and a short reason safe to show.

export interface CodedError extends Error {
  code?: string;
}

export function host(value: unknown, name: string): string {
  const text = String(value || "").trim();
  if (!/^[a-zA-Z0-9.-]+(?::[0-9]+)?$/.test(text)) {
    throw new Error(`${name} must be a host or host:port`);
  }
  return text;
}

export function safeReason(error: unknown): string {
  if (!error || typeof error !== "object") return "transport-error";
  const candidate = error as {name?: unknown; code?: unknown};
  if (candidate.name === "TimeoutError" || candidate.name === "AbortError") return "timeout";
  if (typeof candidate.code === "string" && /^[a-z0-9_-]+$/i.test(candidate.code)) {
    return candidate.code.toLowerCase();
  }
  return "transport-error";
}

export function codedError(message: string, code: string): CodedError {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
}

export async function responseJson<T extends object>(response: Response, allowNull: true): Promise<T | null>;
export async function responseJson<T extends object>(response: Response, allowNull?: false): Promise<T>;
export async function responseJson<T extends object>(response: Response, allowNull = false): Promise<T | null> {
  if (!response.ok) throw codedError("HTTP request failed", `http_${response.status}`);
  let body: T & {error?: unknown};
  try {
    const decoded: unknown = await response.json();
    if (decoded === null && allowNull) return null;
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
      throw new Error("response is not an object");
    }
    body = decoded as T & {error?: unknown};
  } catch {
    throw codedError("Invalid JSON response", "invalid_json");
  }
  if (body.error) throw codedError("Device RPC failed", "rpc_error");
  return body;
}
