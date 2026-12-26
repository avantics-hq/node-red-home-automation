"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {OPTIONAL_TARGETS, REQUIRED_TARGETS, TARGETS, matchesExpected, normaliseActivityProfiles, publishedActivities} from "../lib/theatre-profiles";
import {createTheatreState, theatreSnapshot} from "../lib/theatre-state";

const profiles = normaliseActivityProfiles({
  tv: {display: {mode: "tv"}, avr: {power: "on"}, source: {action: "activate", sourceId: "streamer", readiness: "required"},
    lighting: {profile: "tv"}, backlighting: {power: "on"}}
});

test("profiles cover every target, and matching compares only what a profile expects", () => {
  assert.deepEqual([...TARGETS].sort(), [...REQUIRED_TARGETS, ...OPTIONAL_TARGETS, "source"].sort());
  assert.equal(matchesExpected({power: "on"}, {power: "on", source: "shield"}), true);
  assert.equal(matchesExpected({power: "on"}, {power: "standby"}), false);
  assert.equal(matchesExpected({mode: {screen: "down"}}, {mode: {screen: "down", lamp: "on"}}), true);
  assert.throws(() => normaliseActivityProfiles({tv: {display: {mode: "tv"}}}), /must define avr/);
});

test("restored state keeps only what the configured profiles allow, and the snapshot carries it", () => {
  const state = createTheatreState({
    desired: {requestId: "r1", generation: 3, activity: "tv", requestedAt: "2026-11-23T18:00:00.000Z"},
    currentActivity: "movie", generation: 3, phase: "ready", availability: "available"
  }, profiles);
  assert.equal(state.desired?.activity, "tv");
  assert.equal(state.currentActivity, "unknown", "an unknown activity is not restored");
  const snapshot = theatreSnapshot(state, "lounge", profiles);
  assert.equal(snapshot.kind, "state");
  assert.equal(snapshot.requestId, "r1");
  assert.equal(snapshot.desiredActivity, "tv");
  assert.deepEqual(Object.keys(snapshot.targets).sort(), [...TARGETS].sort());
  assert.equal(snapshot.metrics.requests, 0);
  assert.deepEqual(snapshot.activities, {tv: {display: "tv", source: "streamer", avrSource: null}});
});

test("each activity is published as its profile says: its display's mode, the source it activates, its AVR's source; null where none", () => {
  const configured = normaliseActivityProfiles({
    off: {display: {mode: "off"}, avr: {power: "standby"}, source: {action: "deactivate", readiness: "optional"},
      lighting: {profile: "off"}, backlighting: {power: "off"}},
    tv_shield: {display: {mode: "tv"}, avr: {power: "on", source: "shield"}, source: {action: "activate", sourceId: "shield", readiness: "required"},
      lighting: {profile: "tv"}, backlighting: {power: "on"}},
    projector_ps5: {display: {mode: "projector"}, avr: {power: "on", source: "playstation"},
      source: {action: "activate", sourceId: "ps5", readiness: "optional"}, lighting: {profile: "movie"}, backlighting: {power: "on"}},
    // A display with no mode, and a deactivate that names a source: neither is a display mode or a source the activity uses.
    radio: {display: {power: "off"}, avr: {power: "on", source: "tuner"}, source: {action: "deactivate", sourceId: "ps5", readiness: "optional"},
      lighting: {profile: "off"}, backlighting: {power: "off"}}
  });
  assert.deepEqual(publishedActivities(configured), {
    off: {display: "off", source: null, avrSource: null},
    tv_shield: {display: "tv", source: "shield", avrSource: "shield"},
    projector_ps5: {display: "projector", source: "ps5", avrSource: "playstation"},
    radio: {display: null, source: null, avrSource: "tuner"}
  });
});
