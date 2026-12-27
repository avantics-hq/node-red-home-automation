"use strict";

// A routine's report of its last run, when Report answers is on: what each
// request's controller answered, as the final answers come back to it
// through Node-RED's link return. One run's, replaced by the next; nothing
// is waited for, and a request with no answer stays "sent".

import type {AnswerOutcome} from "./request-core";
import type {RoutineConfig} from "./routine";

export type ReportOutcome = "sent" | Exclude<AnswerOutcome, "accepted">;

export interface ReportEntry {
  // Its place in the list, from 1, and its request ID ("<run id>.<n>").
  n: number;
  requestId: string;
  target: string;
  action: string;
  outcome: ReportOutcome;
  reason: string | null;
  // How many final answers came back: more than one where its output feeds
  // several controllers, which share its request ID.
  answers: number;
}

export interface RunReport {
  runId: string;
  requests: ReportEntry[];
}

// Of several controllers' answers to one request, the one shown is the
// worst: failed, then rejected, then superseded, then done.
const RANK: Record<ReportOutcome, number> = {sent: 0, done: 1, superseded: 2, rejected: 3, failed: 4};

export function startReport(config: RoutineConfig, runId: string): RunReport {
  return {
    runId,
    requests: config.requests.map(({port, action}, index) => ({
      n: index + 1,
      requestId: `${runId}.${index + 1}`,
      target: config.targets[port]!.name,
      action: action.label,
      outcome: "sent",
      reason: null,
      answers: 0
    }))
  };
}

// A final answer for one of the run's requests: taken (the worse of what it
// has and this), or not this run's.
export function takeAnswer(report: RunReport | null, requestId: string, outcome: ReportOutcome, reason: string | null): "taken" | "other-run" {
  const entry = report?.requests.find((request) => request.requestId === requestId);
  if (!entry) return "other-run";
  entry.answers += 1;
  if (RANK[outcome] >= RANK[entry.outcome]) {
    entry.outcome = outcome;
    entry.reason = reason;
  }
  return "taken";
}

// "done 14/15", then how many came to anything else: "· 1 failed · 1 sent".
export function reportSummary(report: RunReport): string {
  const count = (outcome: ReportOutcome) => report.requests.filter((request) => request.outcome === outcome).length;
  const others = (["failed", "rejected", "superseded", "sent"] as const).filter((outcome) => count(outcome) > 0)
    .map((outcome) => `${count(outcome)} ${outcome}`);
  return [`done ${count("done")}/${report.requests.length}`, ...others].join(" · ");
}
