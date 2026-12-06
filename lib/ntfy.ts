"use strict";

// Sends the alert hub's notifications to ntfy (ntfy.sh, or a self-hosted
// server), which pushes them to phones. Written here from ntfy's documented
// HTTP publishing API (docs: Publishing, "Publish as JSON"): a POST to the
// server's root URL with {topic, message, title, priority, tags}, and an
// access token as "Authorization: Bearer <token>". Priorities are 1 (min) to
// 5 (max), 3 the default; tags that match an emoji short code show as one.

import {codedError} from "./transports/http-json";

export interface NtfyConfig {
  // The server's root, without a trailing slash: https://ntfy.sh by default.
  url: string;
  topic: string;
  token: string | null;
}

export interface NtfyNotification {
  reason?: unknown;
  severity?: unknown;
  title?: unknown;
  message?: unknown;
}

export interface NtfyMessage {
  topic: string;
  title: string;
  message: string;
  priority: number;
  tags: string[];
}

export const DEFAULT_NTFY_URL = "https://ntfy.sh";

export function normaliseNtfyConfig(raw: {url?: unknown; topic?: unknown}, token: unknown): NtfyConfig {
  const text = String(raw.url ?? "").trim().replace(/\/+$/, "") || DEFAULT_NTFY_URL;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error(`the server URL must be http:// or https://, such as ${DEFAULT_NTFY_URL}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error(`the server URL must be http:// or https://, such as ${DEFAULT_NTFY_URL}`);
  if (parsed.username || parsed.password) throw new Error("put the access token in its Token, not in the URL");
  // ntfy's topic names: letters, digits, - and _, up to 64.
  const topic = String(raw.topic ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(topic)) throw new Error("the topic must be 1 to 64 letters, digits, - or _");
  const secret = typeof token === "string" && token.trim() ? token.trim() : null;
  return {url: text, topic, token: secret};
}

const PRIORITY: Record<string, number> = {info: 3, warning: 4, urgent: 5};
const TAGS: Record<string, string> = {info: "information_source", warning: "warning", urgent: "rotating_light"};

// A hub notification as ntfy's message.
export function ntfyMessage(config: NtfyConfig, notification: NtfyNotification): NtfyMessage {
  const severity = typeof notification.severity === "string" && PRIORITY[notification.severity] ? notification.severity : "warning";
  const cleared = notification.reason === "cleared";
  const title = typeof notification.title === "string" && notification.title.trim() ? notification.title.trim() : "Alert";
  const message = typeof notification.message === "string" && notification.message.trim() ? notification.message.trim() : title;
  return {
    topic: config.topic,
    title: cleared ? `Cleared: ${title}` : title,
    message,
    // A clear never needs to wake anyone.
    priority: cleared ? 2 : PRIORITY[severity]!,
    tags: [cleared ? "white_check_mark" : TAGS[severity]!, typeof notification.reason === "string" ? notification.reason : "alert"]
  };
}

// One POST; a failure is a coded error: http_<status>, timeout or transport-error.
export async function sendNtfy(config: NtfyConfig, message: NtfyMessage, fetch: typeof globalThis.fetch, timeoutMs = 10_000): Promise<void> {
  const response = await fetch(config.url, {
    method: "POST",
    headers: {"Content-Type": "application/json", ...(config.token ? {Authorization: `Bearer ${config.token}`} : {})},
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw codedError("ntfy refused the message", `http_${response.status}`);
}

// Worth one retry: the network, a timeout, or the server busy or failing;
// not a refusal (a wrong token or topic) that would only fail again.
export function retryable(reason: string): boolean {
  return reason === "timeout" || reason === "transport-error" || reason === "http_429" || /^http_5\d\d$/.test(reason);
}
