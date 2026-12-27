"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {normaliseRoutineConfig} from "../lib/routine";
import {reportSummary, startReport, takeAnswer} from "../lib/routine-report";

const config = normaliseRoutineConfig({name: "Good night", targets: [{id: "t1", name: "Lounge", type: "home-lighting-room-controller"},
  {id: "t2", name: "Film night", type: "home-lighting-scene"}], requests: [{target: "t1", action: "intent", args: {state: "OFF"}}, {target: "t2", action: "end"}]});

test("a run's report: each request sent until its answer comes; several answers to one request show the worst; another run's are refused", () => {
  const report = startReport(config, "night-1");
  assert.deepEqual(report.requests.map(({n, requestId, target, action, outcome}) => [n, requestId, target, action, outcome]),
    [[1, "night-1.1", "Lounge", "set lights", "sent"], [2, "night-1.2", "Film night", "end", "sent"]]);
  assert.equal(reportSummary(report), "done 0/2 · 2 sent");
  assert.equal(takeAnswer(report, "night-1.2", "done", null), "taken");
  assert.equal(reportSummary(report), "done 1/2 · 1 sent");
  // One output, several controllers: failed outranks done, whichever came first.
  takeAnswer(report, "night-1.1", "failed", "not-confirmed");
  takeAnswer(report, "night-1.1", "done", null);
  takeAnswer(report, "night-1.1", "superseded", null);
  assert.deepEqual([report.requests[0]!.outcome, report.requests[0]!.reason, report.requests[0]!.answers], ["failed", "not-confirmed", 3]);
  takeAnswer(report, "night-1.2", "rejected", "invalid-request-id");
  assert.equal(reportSummary(report), "done 0/2 · 1 failed · 1 rejected");
  assert.equal(takeAnswer(report, "night-0.1", "done", null), "other-run");
  assert.equal(takeAnswer(null, "night-1.1", "done", null), "other-run");
});
