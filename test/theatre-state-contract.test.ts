"use strict";

import assert from "node:assert/strict";
import test from "node:test";
import {
  normaliseStateContractConfig,
  theatreRetainedTopics,
  theatreStartingPublications,
  theatreStoppingPublications,
  transitionTheatreStateContract,
  type TheatreStateContractConfig,
  type TheatreStateContractState,
  type TheatreStateSnapshot
} from "../lib/theatre-state-contract";
import {normaliseActivityProfiles, transitionTheatre, type ActivityProfiles, type TheatreState} from "../lib/theatre-activity-controller";

const config: TheatreStateContractConfig = {
  area: "lounge",
  displayName: "Lounge",
  baseTopic: "home/lounge/theatre",
  discoveryPrefix: "homeassistant",
  activities: ["off", "tv_streamer", "projector_streamer"],
  slo: {
    windowSize: 20,
    minimumSamples: 5,
    latencyBudgetMs: 60000,
    successObjectivePct: 95
  }
};
const at = (seconds: number): Date =>
  new Date(Date.parse("2026-11-21T17:00:00Z") + seconds * 1000);

function jsonObject(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value);
  assert.ok(parsed && typeof parsed === "object" && !Array.isArray(parsed));
  return parsed as Record<string, unknown>;
}

function snapshot(overrides: Partial<TheatreStateSnapshot> = {}): TheatreStateSnapshot {
  return {
    kind: "state",
    area: "lounge",
    requestId: "request-1",
    generation: 1,
    desiredActivity: "tv_streamer",
    requestedAt: at(0).toISOString(),
    currentActivity: "unknown",
    phase: "transitioning",
    availability: "unknown",
    transitionStartedAt: at(0).toISOString(),
    transitionCompletedAt: null,
    targets: {
      display: {status: "ready", observedAt: at(1).toISOString()},
      avr: {status: "confirming", observedAt: at(1).toISOString()},
      source: null,
      lighting: null,
      backlighting: null
    },
    failure: null,
    degraded: [],
    ...overrides
  };
}

function request(
  state: Partial<TheatreStateContractState> | undefined,
  payload: unknown,
  retain = false,
  seconds = 0
) {
  return transitionTheatreStateContract(state, {
    topic: "home/lounge/theatre/request",
    payload,
    retain
  }, config, at(seconds));
}

test("state-contract configuration owns topics and activity names", () => {
  // Discovery is on unless switched off.
  assert.deepEqual(normaliseStateContractConfig(config), {...config, discovery: true});
  assert.throws(
    () => normaliseStateContractConfig({...config, baseTopic: "home/+/theatre"}),
    /concrete MQTT topic/
  );
  assert.throws(
    () => normaliseStateContractConfig({...config, activities: ["off", "off"]}),
    /unique/
  );
});

test("startup publishes retained Home Assistant discovery for requests and truth", () => {
  const result = transitionTheatreStateContract(undefined, {
    theatreStateContract: {kind: "startup"}
  }, config, at(0));

  assert.equal(result.publications.length, 15);
  assert.equal(result.publications.every(({retain}) => retain), true);
  assert.deepEqual(result.publications.at(-1), {topic: "home/lounge/theatre/availability", payload: "online", retain: true}, "online, after discovery");
  const select = result.publications.find(({topic}) => topic ===
    "homeassistant/select/lounge_theatre_activity/config");
  assert.ok(select);
  const selectConfig = jsonObject(select.payload);
  assert.equal(selectConfig.command_topic, "home/lounge/theatre/request");
  assert.equal(selectConfig.state_topic, "home/lounge/theatre/desired");
  assert.deepEqual(selectConfig.options, config.activities);
  assert.match(String(selectConfig.command_template), /requestId/);
  assert.ok(result.publications.some(({topic}) => topic ===
    "homeassistant/sensor/lounge_theatre_backlighting_health/config"));
  assert.ok(result.publications.some(({topic}) => topic ===
    "homeassistant/sensor/lounge_theatre_transition_metrics/config"));
  assert.ok(result.publications.some(({topic}) => topic ===
    "homeassistant/sensor/lounge_theatre_slo_status/config"));
  assert.ok(result.publications.some(({topic}) => topic ===
    "homeassistant/binary_sensor/lounge_theatre_slo_breach/config"));
});

test("non-retained requests allocate generations and exact duplicates are idempotent", () => {
  let result = request(undefined, {
    requestId: "ha-request-1",
    activity: "tv_streamer"
  });
  assert.equal(result.requests[0]?.theatre.generation, 1);
  assert.equal(result.requests[0]?.theatre.requestedAt, at(0).toISOString());
  assert.equal(result.publications.length, 4);
  const requestTopics = Object.fromEntries(
    result.publications.map(({topic, payload}) => [topic, payload])
  );
  assert.equal(requestTopics["home/lounge/theatre/phase"], "requested");
  assert.equal(requestTopics["home/lounge/theatre/failure"], "null");
  assert.equal(requestTopics["home/lounge/theatre/readiness"], "unknown");
  assert.equal(
    jsonObject(requestTopics["home/lounge/theatre/desired"]!).requestId,
    "ha-request-1"
  );

  result = request(result.state, {
    requestId: "ha-request-1",
    activity: "tv_streamer"
  }, false, 1);
  assert.equal(result.requests[0]?.theatre.generation, 1);
  assert.equal(result.traces.at(-1)?.outcome, "duplicate");
  // Its topics already say so: nothing is published again.
  assert.equal(result.publications.length, 0);

  // The same requestId for another activity: rejected, on Last request, and said.
  const reused = request(result.state, {
    requestId: "ha-request-1",
    activity: "off"
  }, false, 2);
  assert.equal(reused.requests.length, 0);
  assert.deepEqual(JSON.parse(reused.publications.find(({topic}) => topic === "home/lounge/theatre/last-request")!.payload),
    {requestId: "ha-request-1", outcome: "rejected", reason: "request-conflict", generation: null, at: at(2).toISOString(), activity: "off"});
  assert.ok(reused.traces.some((entry) => entry.notice && entry.reason === "request-conflict"));

  result = request(result.state, {
    requestId: "ha-request-2",
    activity: "off",
    requestedAt: at(3).toISOString()
  }, false, 3);
  assert.equal(result.requests[0]?.theatre.generation, 2);
});

test("retained requests are inert and unknown activities fail closed", () => {
  const retained = request(undefined, {
    requestId: "stale-retained",
    activity: "off"
  }, true);
  assert.equal(retained.requests.length, 0);
  assert.equal(retained.state.generation, 0);
  assert.equal(retained.traces.at(-1)?.reason, "retained-request");

  const unknown = request(undefined, {
    requestId: "bad-activity",
    activity: "movie"
  });
  assert.equal(unknown.requests.length, 0);
  assert.equal(JSON.parse(unknown.publications[0]!.payload).reason, "unknown-activity");
  assert.ok(unknown.traces.some((entry) => entry.notice && entry.reason === "unknown-activity"));
});

test("controller snapshots publish retained desired, current, phase, failure and target health", () => {
  const result = transitionTheatreStateContract(undefined, {
    theatre: snapshot()
  }, config, at(2));

  assert.equal(result.publications.length, 15);
  assert.equal(result.publications.every(({retain}) => retain), true);
  const byTopic = Object.fromEntries(result.publications.map(({topic, payload}) => [topic, payload]));
  assert.deepEqual(JSON.parse(byTopic["home/lounge/theatre/desired"]!), {
    requestId: "request-1",
    generation: 1,
    activity: "tv_streamer",
    requestedAt: at(0).toISOString()
  });
  assert.equal(byTopic["home/lounge/theatre/current"], "unknown");
  assert.equal(byTopic["home/lounge/theatre/phase"], "transitioning");
  assert.equal(byTopic["home/lounge/theatre/failure"], "null");
  assert.equal(byTopic["home/lounge/theatre/readiness"], "unknown");
  assert.equal(jsonObject(byTopic["home/lounge/theatre/health/display"]!).status, "ready");
  assert.equal(jsonObject(byTopic["home/lounge/theatre/health/source"]!).status, "unknown");
  assert.equal(jsonObject(byTopic["home/lounge/theatre/metrics"]!).lastTransitionMs, null);
  assert.equal(jsonObject(byTopic["home/lounge/theatre/slo"]!).status, "learning");
  assert.equal(byTopic["home/lounge/theatre/slo/breach"], "OFF");

  for (const exposedPhase of ["waiting_for_source", "ready", "failed"]) {
    const phaseResult = transitionTheatreStateContract(undefined, {
      theatre: snapshot({phase: exposedPhase})
    }, config, at(2));
    const phasePublication = phaseResult.publications.find(
      ({topic}) => topic === "home/lounge/theatre/phase"
    );
    assert.equal(phasePublication?.payload, exposedPhase);
  }

  assert.throws(() => transitionTheatreStateContract(undefined, {
    theatre: {...snapshot(), targets: null}
  }, config, at(2)), /targets must be an object/);
});

test("each activity's display and source, from the controller's profiles, are the activity select's attributes; a redeploy with other profiles publishes them again", () => {
  const profiles = (tvSource: string) => normaliseActivityProfiles({
    off: {display: {mode: "off"}, avr: {power: "standby"}, source: {action: "deactivate", readiness: "optional"},
      lighting: {profile: "off"}, backlighting: {power: "off"}},
    tv_streamer: {display: {mode: "tv"}, avr: {power: "on", source: tvSource}, source: {action: "activate", sourceId: "streamer", readiness: "required"},
      lighting: {profile: "tv"}, backlighting: {power: "on"}}
  });
  // The controller starts with its profiles; its snapshot reaches the contract.
  const started = (activityProfiles: ActivityProfiles, saved?: TheatreState) =>
    transitionTheatre(saved, {theatre: {kind: "startup"}}, {area: "lounge", activityProfiles}, at(0));
  const first = started(profiles("shield"));
  const contract = transitionTheatreStateContract(undefined, {theatre: first.events[0]!.theatre as TheatreStateSnapshot}, config, at(1));
  const attributes = contract.publications.find(({topic}) => topic === "home/lounge/theatre/profiles");
  assert.equal(attributes?.retain, true);
  assert.deepEqual(JSON.parse(attributes!.payload), {activities: {
    off: {display: "off", source: null, avrSource: null},
    tv_streamer: {display: "tv", source: "streamer", avrSource: "shield"}
  }});
  // The select reads them as its attributes.
  const startup = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, config, at(0)).publications;
  const select = startup.find(({topic}) => topic.includes("/select/") && topic.endsWith("_theatre_activity/config"));
  assert.equal(select && JSON.parse(select.payload).json_attributes_topic, "home/lounge/theatre/profiles");
  // The same profiles again: nothing new to publish for them.
  const again = transitionTheatreStateContract(contract.state, {theatre: started(profiles("shield"), first.state).events[0]!.theatre as TheatreStateSnapshot},
    config, at(2));
  assert.equal(again.publications.some(({topic}) => topic === "home/lounge/theatre/profiles"), false);
  // Redeployed with the TV on another AVR source: published again.
  const redeployed = transitionTheatreStateContract(again.state,
    {theatre: started(profiles("playstation"), first.state).events[0]!.theatre as TheatreStateSnapshot}, config, at(3));
  const changed = redeployed.publications.find(({topic}) => topic === "home/lounge/theatre/profiles");
  assert.deepEqual(JSON.parse(changed!.payload).activities.tv_streamer, {display: "tv", source: "streamer", avrSource: "playstation"});
  // A snapshot a flow built, without them: not known.
  const flowBuilt = transitionTheatreStateContract(undefined, {theatre: snapshot()}, config, at(2));
  assert.equal(flowBuilt.publications.find(({topic}) => topic === "home/lounge/theatre/profiles")?.payload, JSON.stringify({activities: null}));
});

test("stale controller snapshots cannot overwrite a newer requested generation", () => {
  const requested = request(undefined, {
    requestId: "new-request",
    activity: "projector_streamer"
  });
  const result = transitionTheatreStateContract(requested.state, {
    theatre: snapshot({generation: 0, requestId: null, desiredActivity: null})
  }, config, at(1));

  assert.equal(result.publications.length, 0);
  assert.equal(result.state.lastRequest?.requestId, "new-request");
  assert.equal(result.traces.at(-1)?.reason, "stale-generation");
});

// The controller's answer to a request, as it arrives on output 2.
function answered(state: Partial<TheatreStateContractState> | undefined, requestId: string, outcome: string, generation: number | null, seconds: number,
  reason: string | null = null) {
  return transitionTheatreStateContract(state, {
    theatre: {kind: "answer", area: "lounge", activity: "tv_streamer"},
    answer: {requestId, outcome, reason, generation, at: at(seconds).toISOString()}
  }, config, at(seconds));
}

const lastRequest = (result: ReturnType<typeof answered>) =>
  result.publications.filter(({topic}) => topic === "home/lounge/theatre/last-request").map(({payload}) => JSON.parse(payload) as Record<string, unknown>);

test("Last request is the newest request's answer: a superseded answer for an older one doesn't replace it", () => {
  let result = answered(undefined, "first", "accepted", 1, 0);
  assert.deepEqual(lastRequest(result), [{requestId: "first", outcome: "accepted", reason: null, generation: 1, at: at(0).toISOString(), activity: "tv_streamer"}]);
  result = answered(result.state, "repeat", "accepted", 1, 1);
  // Its request's answer, then the repeat's: the newest shown last.
  result = answered(result.state, "first", "done", 1, 2, "degraded");
  result = answered(result.state, "repeat", "done", 1, 2, "degraded");
  assert.deepEqual(lastRequest(result).map(({requestId, outcome, reason}) => [requestId, outcome, reason]), [["repeat", "done", "degraded"]]);
  result = answered(result.state, "newer", "accepted", 2, 3);
  result = answered(result.state, "repeat", "superseded", 1, 3);
  assert.deepEqual(lastRequest(result), [], "an older request's");
  assert.equal(result.state.answered, "newer");
  // Not an answer: ignored, and traced.
  const junk = transitionTheatreStateContract(result.state, {theatre: {kind: "answer"}, answer: {outcome: "maybe"}}, config, at(4));
  assert.deepEqual([junk.publications, junk.traces.at(-1)?.reason], [[], "not-an-answer"]);
});

test("a repeat publishes nothing ahead of the controller, and the snapshots that follow are still published", () => {
  let result = request(undefined, {requestId: "first", activity: "tv_streamer"});
  result = transitionTheatreStateContract(result.state, {theatre: snapshot({requestId: "first", phase: "ready"})}, config, at(1));
  result = request(result.state, {requestId: "again", activity: "tv_streamer"}, false, 2);
  assert.equal(result.requests[0]?.theatre.generation, 2, "proposed the next");
  assert.deepEqual(result.publications, [], "no phase requested");
  assert.equal(result.traces.at(-1)?.outcome, "repeat");
  // The controller answers it under the generation it already has, and keeps publishing it.
  result = answered(result.state, "again", "done", 1, 2.1);
  result = transitionTheatreStateContract(result.state, {theatre: snapshot({requestId: "first", phase: "transitioning"})}, config, at(3));
  assert.equal(result.publications.find(({topic}) => topic === "home/lounge/theatre/phase")?.payload, "transitioning");
  // The next new request is proposed past both.
  result = request(result.state, {requestId: "other", activity: "off"}, false, 4);
  assert.equal(result.requests[0]?.theatre.generation, 3);
});

test("a request it published ahead is awaited until the controller answers it or publishes its generation", () => {
  let result = request(undefined, {requestId: "first", activity: "tv_streamer"});
  assert.equal(result.state.awaiting, "first");
  // A snapshot from before it: stale, as the request's own state is newer.
  result = transitionTheatreStateContract(result.state, {theatre: snapshot({generation: 0, requestId: null, desiredActivity: null})}, config, at(1));
  assert.equal(result.traces.at(-1)?.reason, "stale-generation");
  // The controller rejects it: no longer awaited, so its snapshots publish again.
  result = answered(result.state, "first", "rejected", null, 2, "unknown-activity");
  assert.equal(result.state.awaiting, null);
  result = transitionTheatreStateContract(result.state, {theatre: snapshot({generation: 0, requestId: null, desiredActivity: null, phase: "idle"})}, config, at(3));
  assert.equal(result.publications.find(({topic}) => topic === "home/lounge/theatre/phase")?.payload, "idle");
});

test("a contract area that isn't an identifier names topics and IDs by its ID", () => {
  const living = normaliseStateContractConfig({...config, topicRoot: "home", area: "Living Room", displayName: "", baseTopic: ""});
  assert.equal(living.area, "Living Room");
  assert.equal(living.displayName, "Living Room");
  assert.equal(living.baseTopic, "home/living_room/theatre");
  // The default base topic is named from the root it is given, never a kept one (C2).
  assert.equal(normaliseStateContractConfig({...config, topicRoot: "site-a", area: "Living Room", baseTopic: ""}).baseTopic, "site-a/living_room/theatre");
  assert.throws(() => normaliseStateContractConfig({...config, area: "Living Room", baseTopic: ""}), /topic root is required/);
  const topics = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, living, at(0)).publications.map(({topic}) => topic);
  assert.ok(topics.includes("homeassistant/select/living_room_theatre_activity/config"), topics.join());
  assert.ok(topics.every((topic) => !/[A-Z ]/.test(topic)), topics.join());
});

test("discovery is a setting: on publishes it, off clears it, unset means on", () => {
  const startup = (settings: Partial<TheatreStateContractConfig>) =>
    transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, {...config, ...settings}, at(0)).publications;
  const online = {topic: "home/lounge/theatre/availability", payload: "online", retain: true};
  const discovery = (publications: ReturnType<typeof startup>) => publications.filter(({topic}) => topic !== online.topic);
  assert.deepEqual(startup({}).at(-1), online, "the contract publishes its state, so its availability, either way");
  assert.deepEqual(startup({discovery: false}).at(-1), online);
  const on = discovery(startup({}));
  assert.equal(on.length, 14);
  assert.ok(on.every(({payload}) => payload.startsWith("{")));
  const off = discovery(startup({discovery: false}));
  assert.deepEqual(off.map(({topic}) => topic), on.map(({topic}) => topic), "the same discovery topics");
  assert.ok(off.every(({payload, retain}) => payload === "" && retain), "each cleared with an empty retained message");
  // With no area there are no entities to clear.
  assert.deepEqual(discovery(startup({discovery: false, area: ""})), []);
});

test("the area is needed for discovery or the default base topic, and optional otherwise", () => {
  const noArea = {...config, area: "", displayName: ""};
  assert.throws(() => normaliseStateContractConfig(noArea), /area is required/, "discovery unset means on");
  assert.throws(() => normaliseStateContractConfig({...noArea, discovery: true}), /area is required/);
  assert.throws(() => normaliseStateContractConfig({...noArea, discovery: false, baseTopic: ""}), /area is required/);
  const topicOnly = normaliseStateContractConfig({...noArea, discovery: false, baseTopic: "media/theatre"});
  assert.equal(topicOnly.area, "");
  assert.equal(topicOnly.baseTopic, "media/theatre");
});

test("the retained topic list covers everything the contract publishes", () => {
  const listed = new Set(theatreRetainedTopics(config));
  const startup = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, config, at(0));
  const requested = request(startup.state, {requestId: "request-1", activity: "tv_streamer"});
  const published = [...startup.publications, ...requested.publications, ...theatreStoppingPublications(config)].map(({topic}) => topic);
  for (const topic of published) assert.ok(listed.has(topic), topic);
  for (const target of ["display", "avr", "source", "lighting", "backlighting"]) {
    assert.ok(listed.has(`home/lounge/theatre/health/${target}`), target);
  }
  assert.ok(listed.has("home/lounge/theatre/transition"));
});

test("as the flows start, the contract announces its discovery entries, as the startup message does, then its availability", () => {
  const startup = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, config, at(0)).publications;
  assert.deepEqual(theatreStartingPublications(config), startup);
  assert.equal(theatreStartingPublications(config).at(-1)?.topic, "home/lounge/theatre/availability");
  // Discovery off: only its availability; the startup message still removes the entries.
  assert.deepEqual(theatreStartingPublications({...config, discovery: false}).map(({topic, payload}) => [topic, payload]),
    [["home/lounge/theatre/availability", "online"]]);
  const listed = theatreRetainedTopics(config);
  assert.equal(new Set(listed).size, listed.length, "each retained topic listed once");
});

test("the transition's timing and degraded targets reach Home Assistant as the Phase sensor's attributes", () => {
  const started = at(0).toISOString();
  const completed = at(9).toISOString();
  const result = transitionTheatreStateContract(undefined, {
    theatre: snapshot({
      phase: "ready",
      transitionStartedAt: started,
      transitionCompletedAt: completed,
      degraded: [{target: "source", reason: "unconfirmed"}]
    })
  }, config, at(10));
  const transition = result.publications.find(({topic}) => topic === "home/lounge/theatre/transition");
  assert.deepEqual(transition && JSON.parse(transition.payload), {
    startedAt: started,
    completedAt: completed,
    degraded: [{target: "source", reason: "unconfirmed"}]
  });
  assert.equal(transition?.retain, true);
  // A snapshot from a controller without these fields publishes empty details.
  const older = transitionTheatreStateContract(undefined, {
    theatre: {...snapshot(), transitionStartedAt: undefined, transitionCompletedAt: undefined, degraded: undefined}
  } as never, config, at(10)).publications.find(({topic}) => topic === "home/lounge/theatre/transition");
  assert.deepEqual(older && JSON.parse(older.payload), {startedAt: null, completedAt: null, degraded: []});

  const startup = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, config, at(0)).publications;
  const phase = startup.find(({topic}) => topic.includes("_theatre_phase/config"));
  assert.equal(phase && JSON.parse(phase.payload).json_attributes_topic, "home/lounge/theatre/transition");
});

test("a node-named contract needs no area: entity IDs come from the display name, and only a typed area is suggested", () => {
  const base = {...config, nodeId: "c7", idScheme: "node" as const, area: "", displayName: "Media Room", baseTopic: "media/theatre"};
  const normalised = normaliseStateContractConfig(base);
  assert.equal(normalised.area, "");
  const startup = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, normalised, at(0)).publications;
  const select = startup.find(({topic}) => topic === "homeassistant/select/nrha_c7_theatre_activity/config");
  const payload = JSON.parse(select!.payload) as {default_entity_id: string; device: {suggested_area?: string}};
  assert.equal(payload.default_entity_id, ["select", "media_room_theatre_activity"].join("."));
  assert.equal(payload.device.suggested_area, undefined, "no area typed, so no suggested area");
  // With an area, the area names them.
  const withArea = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}},
    normaliseStateContractConfig({...base, area: "Lounge"}), at(0)).publications;
  const areaPayload = JSON.parse(withArea.find(({topic}) => topic.includes("_theatre_activity/config"))!.payload) as {default_entity_id: string; device: {suggested_area?: string}};
  assert.deepEqual([areaPayload.default_entity_id, areaPayload.device.suggested_area], [["select", "lounge_theatre_activity"].join("."), "Lounge"]);

  // Still needed for the default base topic, and for an area-named contract's entities.
  assert.throws(() => normaliseStateContractConfig({...base, baseTopic: ""}), /area is required/);
  assert.throws(() => normaliseStateContractConfig({...base, idScheme: undefined}), /area is required/);
  assert.throws(() => normaliseStateContractConfig({...base, displayName: ""}), /displayName is required/);
  // An area-named contract's entries are as before: no suggested area.
  const legacy = transitionTheatreStateContract(undefined, {theatreStateContract: {kind: "startup"}}, config, at(0)).publications;
  assert.ok(legacy.filter(({topic}) => topic.endsWith("/config")).every(({payload}) => !("suggested_area" in (JSON.parse(payload) as {device: object}).device)));
});

test("a steady activity publishes nothing again until something other than a time changes", () => {
  const ready = (seconds: number, avr = "ready", confirmedMs = 4000) => transitionTheatreStateContract(state, {theatre: snapshot({
    phase: "ready", currentActivity: "tv_streamer", availability: "available", transitionCompletedAt: at(5).toISOString(),
    targets: {
      display: {status: "ready", observedAt: at(seconds).toISOString()},
      avr: {status: avr, observedAt: at(seconds).toISOString()},
      source: null, lighting: null, backlighting: null
    },
    metrics: {requests: 1, ready: 1, failed: 0, superseded: 0, manualOverrides: 0, driftEvents: 0, recoveriesAdopted: 0,
      recoveriesUnknown: 0, lastTransitionMs: 5000, maxTransitionMs: 5000, lastOutcome: "ready",
      targets: {display: {attempts: 1, retries: 0, failures: 0, manualOverrides: 0, fallbackUses: 0, fallbackUsed: false,
        lastConfirmationMs: confirmedMs, observationAgeMs: seconds % 7, availability: "available"}}} as never
  })}, config, at(seconds));
  let state: TheatreStateContractState | undefined;
  let result = ready(10);
  state = result.state;
  const topics = result.publications.map(({topic}) => topic);
  assert.ok(topics.includes("home/lounge/theatre/health/avr") && topics.includes("home/lounge/theatre/slo"));
  // A minute of refreshes: new observation times, ages and SLO evaluation times only.
  for (let seconds = 20; seconds <= 70; seconds += 10) {
    result = ready(seconds);
    state = result.state;
    assert.deepEqual(result.publications, [], `at ${seconds} s`);
    assert.equal(result.traces.at(-1)?.outcome, "unchanged");
  }
  // A new confirmation time is a change, unlike an age: the metrics topic.
  result = ready(75, "ready", 3000);
  state = result.state;
  assert.deepEqual(result.publications.map(({topic}) => topic), ["home/lounge/theatre/metrics"]);
  // The receiver degrades: only its health changes.
  result = ready(80, "degraded", 3000);
  state = result.state;
  assert.deepEqual(result.publications.map(({topic}) => topic), ["home/lounge/theatre/health/avr"]);
  // The health topic keeps the time it changed.
  assert.equal(jsonObject(result.publications[0]!.payload).observedAt, at(80).toISOString());

  // A startup (with a broker, each connect) republishes everything with the next snapshot.
  state = transitionTheatreStateContract(state, {theatreStateContract: {kind: "startup"}}, config, at(90)).state;
  result = ready(100, "degraded", 3000);
  assert.deepEqual(result.publications.map(({topic}) => topic), topics);
});
