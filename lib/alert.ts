"use strict";

// msg.alert, as every alert policy raises and clears it and the alert hub
// takes it: its shape, its severity setting, and the raised and cleared
// records, so each policy builds them the same way.

export type AlertSeverity = "info" | "warning" | "urgent";
export const SEVERITIES: readonly AlertSeverity[] = ["info", "warning", "urgent"];

export interface Alert {
  kind: "raised" | "cleared";
  id: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  area: string | null;
  // When it was raised (ISO), on its clear too.
  since: string;
  // The policy that raised it, such as device-health.
  source: string;
}

// What stays the same between an alert's raise and its clear.
export interface AlertSubject {
  id: string;
  severity: AlertSeverity;
  title: string;
  area: string | null;
  source: string;
}

// A node's Severity setting: one of the three, or `fallback` when not set.
export function severitySetting(value: unknown, fallback: AlertSeverity): AlertSeverity {
  if (value === undefined || value === null || value === "") return fallback;
  if (!(SEVERITIES as readonly unknown[]).includes(value)) throw new Error("Severity must be info, warning or urgent");
  return value as AlertSeverity;
}

// An incoming alert's severity, read leniently: warning when it has none.
export function severityOf(value: unknown): AlertSeverity {
  return (SEVERITIES as readonly unknown[]).includes(value) ? value as AlertSeverity : "warning";
}

// Home Assistant keeps a state up to 255 characters; phones cut long ones.
export const ALERT_MESSAGE_MAX = 250;

export function alertText(message: string): string {
  return message.length > ALERT_MESSAGE_MAX ? message.slice(0, ALERT_MESSAGE_MAX - 1) + "…" : message;
}

export function raised(subject: AlertSubject, message: string, since: string): Alert {
  return {kind: "raised", ...subject, message: alertText(message), since};
}

export function cleared(subject: AlertSubject, message: string, since: string): Alert {
  return {kind: "cleared", ...subject, message: alertText(message), since};
}
