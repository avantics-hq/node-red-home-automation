"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {DEFAULT_GROUP_DEADLINE_SECONDS, coverGroupMembers, coverGroupRequestId, transitionCoverGroup, type CoverGroupEvent, type CoverGroupState} from "../lib/cover-group";
import {numberSetting} from "../lib/settings";
import {fromStatusNode, guarded, invalidConfig, objectField, onInput, optionalArea, runReducer, type Send} from "./adapter";
import {inputNotice} from "./input-notice";
import {requestMessages} from "./request-messages";

interface CoverGroupConfig extends NodeDef {
  area?: string;
  members?: string;
  deadlineSeconds?: number | string;
}

const registerCoverGroup: NodeInitializer = (RED) => {
  function HomeCoverGroup(this: Node, config: CoverGroupConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let members: string[];
    let area: string;
    let deadlineSeconds: number;
    try {
      area = optionalArea(config);
      members = coverGroupMembers(config.members);
      deadlineSeconds = Math.max(1, numberSetting(config.deadlineSeconds, "answer deadline", DEFAULT_GROUP_DEADLINE_SECONDS));
    } catch (error) {
      invalidConfig(node, error);
      return;
    }

    const trace = {area, component: "cover-group"};
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Each request's own message, for its final answer.
    const messages = requestMessages();

    function process(event: CoverGroupEvent, send: Send) {
      const result = runReducer(node, trace, (saved: Partial<CoverGroupState> | undefined, now) =>
        transitionCoverGroup(saved, event, members, now, deadlineSeconds));
      // The group's result (and its answers) on output 1, then one output
      // per member, in the order of Members, each with that member's request
      // (msg.topic still names it).
      const outputs = [
        result.events.length || result.answers.length
          ? [...result.events.map((entry) => ({payload: undefined, ...entry})), ...result.answers.map(({answer, ...fields}) => messages.answer(answer, fields))]
          : null,
        ...members.map((member) => {
          const request = result.commands.filter((command) => command.topic === member);
          return request.length ? request.map((command) => ({...command})) : null;
        })
      ];
      if (outputs.some((output) => output !== null)) send(outputs);
      node.status({
        fill: result.status.total && result.status.ready === result.status.total ? "green" : "blue",
        shape: "dot",
        text: result.status.text
      });
      // At the deadline, members that never answered count as not answering.
      clearTimeout(timer);
      timer = undefined;
      const request = result.state.request;
      if (request && !request.settled) {
        timer = setTimeout(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), Math.max(0, request.deadlineAt - Date.now()));
      }
    }

    // Context survives a redeploy but timers do not: re-arm the deadline of
    // a request still open (an overdue one settles at the first tick).
    const open = (node.context().get("state") as Partial<CoverGroupState> | undefined)?.request;
    if (open && !open.settled && Number.isFinite(open.deadlineAt)) {
      timer = setTimeout(guarded(node, () => process({kind: "tick"}, node.send.bind(node))), Math.max(0, open.deadlineAt - Date.now()));
    }

    const tell = inputNotice(node, trace);
    onInput(node, (msg, send) => {
      // A Status node's message is not a request: before #245 it went to
      // every member as one with no payload, which each refused. Never sent
      // on now, and said.
      if (fromStatusNode(msg)) {
        const status = msg.status as {text?: unknown};
        tell("status-message", "a Status node's message isn't a cover request: it was ignored, not sent to the covers. " +
          "Remove the Status node wired into this cover group", "Status node message ignored", {text: String(status.text ?? "")});
        return;
      }
      const theatre = objectField<{kind?: string; requestId?: string; status?: string; classification?: string; failure?: {reason?: string}}>(msg, "theatre");
      // A member's final answer (msg.answer): it answers a request it took as
      // a repeat of the one in hand, whose target state names that one.
      const answer = objectField<{requestId?: unknown; outcome?: unknown; reason?: unknown}>(msg, "answer");
      if (theatre?.kind === "answer" && answer && typeof answer.requestId === "string" && answer.outcome !== "accepted") {
        const reason = typeof answer.reason === "string" ? answer.reason : null;
        const status = answer.outcome === "done" ? "ready"
          : answer.outcome === "failed" && reason === "manual_override" ? "manual_override"
          : answer.outcome === "rejected" && reason === "unavailable" ? "unavailable"
          : "failed";
        process({kind: "member", requestId: answer.requestId, status, reason}, send);
        return;
      }
      // A member's answer, from its cover node's second output. Anything else
      // a cover node sends (other state, its moving signal) is not a request.
      if (theatre?.kind === "target_state" && typeof theatre.requestId === "string") {
        process({kind: "member", requestId: theatre.requestId, status: String(theatre.status), classification: theatre.classification, reason: theatre.failure?.reason ?? null}, send);
        return;
      }
      if (theatre || msg.topic === "moving") {
        runReducer(node, trace, (state: Partial<CoverGroupState> | undefined) =>
          ({state, traces: [{event: "input", outcome: "ignored", reason: theatre ? "not-a-member-answer" : "moving-signal", details: {}}]}));
        return;
      }
      // The caller's ID, in the field a cover takes. One the group can't use
      // (not an ID, or too long to name each member's own) is said, and the
      // request goes out under the group's own ID, unanswered, as a cover
      // does with one it can't use.
      const requestId = coverGroupRequestId(msg.coverRequestId, members);
      if (msg.coverRequestId !== undefined && requestId === null) {
        tell("invalid-request-id", `coverRequestId ${JSON.stringify(String(msg.coverRequestId).slice(0, 64))} can't be used: a letter or digit, ` +
          "then letters, digits, \".\", \"_\", \":\" or \"-\", short enough that \"<id>:<member>\" stays within 128; " +
          "the request goes out under the group's own ID and isn't answered", "request ID not valid", {}, false);
      }
      messages.take(requestId, msg, () => process({
        kind: "request",
        payload: msg.payload,
        ...(requestId !== null ? {requestId} : {}),
        stopIfMoving: msg.stopIfMoving === true,
        respectManual: msg.respectManual === true,
        source: typeof msg.source === "string" ? msg.source : undefined
      }, send));
    });

    node.on("close", (_removed: boolean, done: () => void) => {
      clearTimeout(timer);
      done();
    });
  }

  RED.nodes.registerType("home-cover-group", HomeCoverGroup);
};

export = registerCoverGroup;
