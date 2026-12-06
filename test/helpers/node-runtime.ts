"use strict";

// A fake Node-RED runtime for node tests: it registers a node module and
// builds its nodes as Node-RED 5.0.10 does (context, status, sends, close),
// with the helpers the node test files share: receive a message, close a
// node, a node with a fake Broker, what a Broker was given to publish.

import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {resolve} from "node:path";
import test from "node:test";
import type {Node, NodeInitializer} from "node-red";
import registerHomeLocation from "../../nodes/home-location";
import {fakeBroker} from "../helpers/fake-broker";
import type {TraceRecord} from "../../lib/bounded-trace";

export interface RuntimeContext {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  global: {
    get(key: string): unknown;
    set(key: string, value: unknown): void;
  };
}

export interface RuntimeNode {
  on: EventEmitter["on"];
  emit: EventEmitter["emit"];
  sent: unknown[];
  errors: unknown[];
  statuses: unknown[];
  send(message: unknown): void;
  error(error: unknown, msg?: unknown): void;
  warnings: unknown[];
  warn(warning: unknown): void;
  status(status: unknown): void;
  context(): RuntimeContext;
  // What Node-RED does to the node's context once it has closed.
  closeContext?(): void;
}

export interface WireMessage {
  source?: string;
  payload?: unknown;
  topic?: string;
  retain?: boolean;
  lighting?: Record<string, unknown>;
  avr_command?: Record<string, unknown>;
  activityLighting?: Record<string, unknown>;
  activityLightingCommand?: Record<string, unknown>;
  backlighting?: Record<string, unknown>;
  backlightingCommand?: Record<string, unknown>;
  sourceCommand?: Record<string, unknown>;
  theatreCommand?: Record<string, unknown>;
  theatreStateContract?: Record<string, unknown>;
  theatre?: Record<string, unknown>;
}

export type SendEnvelope = Array<WireMessage[] | null>;

export type RuntimeConstructor = new (config: Record<string, unknown>) => RuntimeNode;

// For tests of what a node keeps across a redeploy or restart: those need a
// configured context store, the setup the README recommends.
export const STORE = {contextStore: true};

// Every node the tests have built, from any runtime, by ID.
export const builtNodes = new Map<string, unknown>();

export function runtime(
  register: NodeInitializer,
  credentials: Record<string, string> = {},
  // `flows`: other nodes deployed in the same flows (as their saved configs,
  // with their type), which eachNode lists too.
  // `settings`: Node-RED's settings.js, as RED.settings.
  // `type`: which of the module's types to build (a renamed node's module
  // registers its new type first, then its name before 7.0): the first by
  // default.
  {contextStore = false, flows = [], settings, type}: {contextStore?: boolean; flows?: Array<{id: string; type: string} & Record<string, unknown>>; settings?: unknown; type?: string} = {}
): {Constructor: RuntimeConstructor; events: EventEmitter; flowNodeIds: Set<string>} {
  let Constructor: RuntimeConstructor | undefined;
  const globalValues = new Map<string, unknown>([["MOTION_ENABLED_STATE", true]]);
  // Every node's context, by node ID. As in Node-RED 5.0.10, a node's context
  // is deleted when it closes (a redeploy of it, or a restart) unless a
  // context store is configured (runtime/lib/nodes/Node.js:359-370,
  // context/index.js:557-583); contextStore: true simulates one.
  const values = new Map<string, unknown>();
  // Node-RED's runtime events, such as "flows:started" after a deploy.
  const events = new EventEmitter();
  const flowNodeIds = new Set<string>();
  // Each node's saved config with its type, as Node-RED's eachNode gives it.
  const flowConfigs = new Map<string, Record<string, unknown>>();
  let typeName = "";
  const RED = {
    settings,
    events,
    nodes: {
      createNode(node: RuntimeNode, config?: {id?: string}) {
        (node as RuntimeNode & {credentials: Record<string, string>}).credentials = credentials;
        // As Node-RED does, the node takes its ID from its saved config.
        (node as RuntimeNode & {id?: string}).id = config?.id;
        flowNodeIds.add(config?.id ?? "");
        flowConfigs.set(config?.id ?? "", {type: typeName, ...config});
        if (config?.id) builtNodes.set(config.id, node);
        const emitter = new EventEmitter();
        node.on = emitter.on.bind(emitter);
        node.emit = emitter.emit.bind(emitter);
        (node as RuntimeNode & {listenerCount?: (event: string) => number}).listenerCount = emitter.listenerCount.bind(emitter);
        (node as RuntimeNode & {listeners?: (event: string) => unknown[]}).listeners = emitter.listeners.bind(emitter);
        node.sent = [];
        node.errors = [];
        node.statuses = [];
        node.send = (message: unknown) => {
          node.sent.push(message);
        };
        node.error = (error: unknown) => {
          node.errors.push(error);
        };
        node.warnings = [];
        node.warn = (warning: unknown) => {
          node.warnings.push(warning);
        };
        node.status = (status: unknown) => {
          node.statuses.push(status);
        };
        // Each node ID has its own context, as in Node-RED; nodes built
        // without one share it.
        const own = (key: string) => `${config?.id ?? ""}:${key}`;
        node.closeContext = () => {
          if (contextStore) return;
          for (const key of [...values.keys()]) if (key.startsWith(`${config?.id ?? ""}:`)) values.delete(key);
        };
        node.context = () => ({
          get: (key: string) => values.get(own(key)),
          set: (key: string, value: unknown) => {
            values.set(own(key), value);
          },
          global: {
            get: (key: string) => globalValues.get(key),
            set: (key: string, value: unknown) => {
              globalValues.set(key, value);
            }
          }
        });
      },
      // Any node built so far, by ID, as a node finds its config node.
      getNode(id: string) {
        return builtNodes.get(id) ?? null;
      },
      // The deployed flows: every node built here, until a test deletes one.
      eachNode(callback: (node: {id: string} & Record<string, unknown>) => void) {
        for (const id of flowNodeIds) callback({...flowConfigs.get(id), id});
        for (const other of flows) callback(other);
      },
      registerType(name: string, implementation: RuntimeConstructor) {
        if (Constructor && name !== type) return;
        if (type && name !== type) return;
        typeName = name;
        Constructor = implementation;
      }
    }
  };
  register(RED as unknown as Parameters<NodeInitializer>[0]);
  assert.ok(Constructor);
  return {Constructor, events, flowNodeIds};
}

export function receive<T>(
  node: RuntimeNode,
  msg: Record<string, unknown>
): Promise<T[]> {
  return new Promise<T[]>((resolve, reject) => {
    const sent: T[] = [];
    // As Node-RED's done does, an error is reported against the message.
    // As Node-RED's per-message send does, through node.send (5.0.10
    // runtime/lib/nodes/Node.js _emitInput), so a node's own send (a renamed
    // type's port layout) applies; what it sends is returned here, not kept.
    const send = (message: T) => {
      const before = node.sent.length;
      node.send(message);
      sent.push(...(node.sent.splice(before) as T[]));
    };
    node.emit("input", msg, send, (error?: Error) => {
      if (error) {
        node.error(error, msg);
        reject(error);
      } else {
        resolve(sent);
      }
    });
  });
}

// Closes the node, then deals with its context as Node-RED does.
// As Node-RED does: a node with no close handler is closed at once.
// Each close handler as Node-RED 5.0.10 runs them (runtime/lib/nodes/
// Node.js close): all at once, one taking a done callback finished when it
// calls it, one taking none finished when it returns; closed when all are.
export function closeHandlers(node: RuntimeNode, removed: boolean): Promise<void> {
  const listeners = ((node as RuntimeNode & {listeners?: (event: string) => Array<(...args: unknown[]) => void>}).listeners?.("close") ?? []);
  return Promise.all(listeners.map((listener) => listener.length > 1
    ? new Promise<void>((resolve) => listener.call(node, removed, resolve))
    : Promise.resolve(listener.call(node, removed)))).then(() => undefined);
}

export function close(node: RuntimeNode): Promise<void> {
  return closeHandlers(node, false).then(() => node.closeContext?.());
}

// 7.0: a node that talks MQTT does so only through its Broker. A fake one
// for a node's config, registered as the node finds its config nodes.
export let testBrokers = 0;

export function withBroker<C extends Record<string, unknown>>(config: C): {config: C & {broker: string}; broker: ReturnType<typeof fakeBroker>} {
  const broker = fakeBroker();
  const id = `test-broker-${++testBrokers}`;
  builtNodes.set(id, broker);
  return {config: {...config, broker: id}, broker};
}

// What a broker was given to publish since `from`, its JSON payloads parsed,
// as an MQTT in node set to parse JSON would deliver them.
export function mqttOut(broker: ReturnType<typeof fakeBroker>, from = 0): Array<{topic: string; payload: unknown; retain: boolean}> {
  return broker.published.slice(from).map(({topic, payload, retain}) => {
    let parsed: unknown = payload;
    if (/^[[{]/.test(payload)) parsed = JSON.parse(payload);
    return {topic, payload: parsed, retain};
  });
}

// A node built while its Broker is already connected starts on the next
// tick (mqtt-broker-link.ts).
export const settle = () => new Promise((resolve) => setImmediate(resolve));

// Stops a node as Node-RED does (removed: disabled or deleted), and returns
// what its Broker was given to publish meanwhile.
export function stopped(node: RuntimeNode, broker: ReturnType<typeof fakeBroker>, removed: boolean) {
  const from = broker.published.length;
  return closeHandlers(node, removed).then(() => mqttOut(broker, from));
}

export function traces(node: RuntimeNode): TraceRecord[] {
  return node.context().get("trace") as TraceRecord[];
}

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function savedState(node: RuntimeNode): Record<string, unknown> {
  return node.context().get("state") as Record<string, unknown>;
}

export const motionConfig = {
  area: "kitchen",
  onTargets: "[\"cooking\"]",
  offTargets: "[\"cooking\"]",
  defaultDelaySeconds: 0.2,
  defaultIlluminanceCutoff: 150,
  switchWindowMs: 500
};

export const displayConfig = {
  area: "lounge",
  projectorPower: "set-power",
  screenOpenPosition: 100
};

// A home location, London, as a policy finds its config node.
export function londonLocation(id: string) {
  const location = new (runtime(registerHomeLocation).Constructor)({id, latitude: "51.5", longitude: "-0.12"});
  assert.deepEqual(location.errors, []);
  return id;
}
