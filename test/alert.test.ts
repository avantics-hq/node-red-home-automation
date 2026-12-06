"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {alertText, cleared, raised, severityOf, severitySetting} from "../lib/alert";

test("the alert helpers: a Severity setting, a lenient incoming severity, the message cap, raised and cleared records", () => {
  assert.deepEqual([severitySetting(undefined, "info"), severitySetting("", "urgent"), severitySetting("warning", "info")], ["info", "urgent", "warning"]);
  assert.throws(() => severitySetting("loud", "info"), /Severity must be info, warning or urgent/);
  assert.deepEqual([severityOf("urgent"), severityOf("loud"), severityOf(undefined)], ["urgent", "warning", "warning"]);
  assert.equal(alertText("short"), "short");
  assert.equal(alertText("x".repeat(300)).length, 250);
  const subject = {id: "leak:x", severity: "urgent" as const, title: "Sink leak", area: null, source: "leak"};
  assert.deepEqual(raised(subject, "Water detected", "2026-12-06T12:00:00.000Z"),
    {kind: "raised", id: "leak:x", severity: "urgent", title: "Sink leak", area: null, source: "leak", message: "Water detected", since: "2026-12-06T12:00:00.000Z"});
  assert.deepEqual(cleared(subject, "Dry", "2026-12-06T12:00:00.000Z").kind, "cleared");
});
