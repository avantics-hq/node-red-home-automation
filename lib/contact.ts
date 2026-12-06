"use strict";

// A contact (a door or window sensor) as the package's nodes take it, from a
// flow: msg.payload "open", "closed" or "unavailable", or true for open and
// false for closed. Not Zigbee2MQTT's own contact field, whose true means
// closed.

export type ContactReading = "open" | "closed" | "unavailable";

export function contactReading(payload: unknown): ContactReading | null {
  if (payload === true) return "open";
  if (payload === false) return "closed";
  const text = typeof payload === "string" ? payload.trim().toLowerCase() : "";
  return text === "open" || text === "closed" || text === "unavailable" ? text : null;
}
