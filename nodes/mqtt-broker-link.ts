"use strict";

// The one place that touches Node-RED's MQTT broker configuration node
// (mqtt-broker), so a node can publish and subscribe itself rather than
// through MQTT in and out nodes. None of this is the broker node's
// documented API, though Node-RED's own MQTT in and out nodes use exactly
// these calls (Node-RED 5.0.10, @node-red/nodes/core/network/10-mqtt.js):
// - register(user) adds the user, and connects with the first one; on every
//   connect, connecting and disconnect the broker calls user.status() with
//   "node-red:common.status.connected" and the like (:381-420, :739). So the
//   link registers a small proxy rather than its node, whose own status the
//   broker would otherwise overwrite, and turns "connected" into its
//   onConnected callbacks. A user registered while the broker is already
//   connected gets no call, so the link checks `connected` itself.
// - deregister(user, done, autoDisconnect) (:752), as MQTT in and out pass
//   it: `removed`.
// - subscribe(topic, options, callback, ref) (:987) and unsubscribe(topic,
//   ref, remove) (:1101): the callback gets (topic, payload Buffer, packet),
//   and the broker subscribes again by itself after a reconnect. A topic
//   its client already holds at the same or a higher QoS isn't subscribed
//   again (mqtt.js 5.15, client.js subscribe's parseSub), so a node deployed
//   while the broker is connected, onto a topic another node holds, is sent
//   no retained message. The link keeps, per broker node, what its links
//   last received on a retained topic, and replays it to such a node (see
//   Shared below). A topic held only by an MQTT in node, not by any link,
//   has nothing kept, and is missed as MQTT in itself misses it.
// - publish(msg, done) (:1149) drops anything sent while disconnected, with
//   no error. So the link never queues: callers announce again in
//   onConnected, and what is current is what is sent.
//
// Because none of it is documented, it is a supported-versions guarantee:
// CI's smoke runs the oldest Node-RED 5.x the package claims (5.0.0) and
// the newest 5.x published, and the broker link stays in this one module. If a
// Node-RED release changes these calls, the package pins its supported
// range below that release and this module is patched. Only Node-RED's core
// mqtt-broker config node is supported: a third-party broker config node
// doesn't offer these calls.

export const MQTT_CONNECTED = "node-red:common.status.connected";

// The parts of Node-RED's mqtt-broker node the link uses.
export interface BrokerNode {
  connected?: boolean;
  register(user: BrokerUser): void;
  deregister(user: BrokerUser, done: () => void, autoDisconnect?: boolean): void;
  subscribe(topic: string, options: {qos: number}, callback: (topic: string, payload: Buffer | string, packet?: {retain?: boolean}) => void, ref: string): void;
  unsubscribe(topic: string, ref: string, removeClientSubscription?: boolean): void;
  publish(msg: {topic: string; payload: string; qos: number; retain: boolean}, done?: (error?: unknown) => void): void;
}

interface BrokerUser {
  id: string;
  status(status: {text?: unknown}): void;
}

export interface BrokerMessage {
  topic: string;
  // As text: the broker hands over a Buffer.
  payload: string;
  retain: boolean;
}

export interface BrokerLink {
  connected(): boolean;
  // Called on every connect, reconnects included, and soon after this call
  // when the broker is connected already.
  onConnected(callback: () => void): void;
  publish(topic: string, payload: string, options?: {retain?: boolean; qos?: number}): void;
  subscribe(topic: string, callback: (message: BrokerMessage) => void): void;
  // Unsubscribes and deregisters: `removed` as Node-RED gives it to close.
  close(removed: boolean, done: () => void): void;
}

// Per broker node, across its links: how many hold each exact topic, and,
// for a topic a link received retained, what it last carried, which is what
// the broker holds (Zigbee2MQTT retains every message on such a topic, its
// device list and availability). An empty payload clears it, as the broker
// does. A topic's entry goes when its last link does.
interface Shared {
  holders: Map<string, number>;
  retained: Map<string, BrokerMessage>;
}
const shared = new WeakMap<BrokerNode, Shared>();
const exactTopic = (topic: string) => !/[+#]/.test(topic);

export function brokerLink(broker: BrokerNode, ownerId: string, onError: (error: unknown) => void = () => {}): BrokerLink {
  const callbacks: Array<() => void> = [];
  const topics = new Set<string>();
  const ref = ownerId + "-home-automation";
  let closed = false;
  if (!shared.has(broker)) shared.set(broker, {holders: new Map(), retained: new Map()});
  const {holders, retained} = shared.get(broker)!;
  const guard = (callback: () => void) => {
    try {
      callback();
    } catch (error) {
      onError(error);
    }
  };
  const run = () => callbacks.forEach(guard);
  // Work for soon after this call, connect callbacks before replayed
  // messages: a real retained message comes after the connect.
  const soon = {connects: [] as Array<() => void>, replays: [] as Array<() => void>, scheduled: false};
  const later = (list: "connects" | "replays", work: () => void) => {
    soon[list].push(work);
    if (soon.scheduled) return;
    soon.scheduled = true;
    setImmediate(() => {
      soon.scheduled = false;
      const work = [...soon.connects.splice(0), ...soon.replays.splice(0)];
      if (!closed) work.forEach(guard);
    });
  };
  const keep = (message: BrokerMessage) => {
    if (!exactTopic(message.topic) || !holders.has(message.topic)) return;
    if (message.payload === "") retained.delete(message.topic);
    else if (message.retain || retained.has(message.topic)) retained.set(message.topic, {...message, retain: true});
  };
  // Stands in for the node: only status() is ever called on it.
  const proxy: BrokerUser = {
    id: ref,
    status(status) {
      if (!closed && status && status.text === MQTT_CONNECTED) run();
    }
  };
  broker.register(proxy);
  return {
    connected: () => broker.connected === true,
    onConnected(callback) {
      callbacks.push(callback);
      if (broker.connected === true) later("connects", callback);
    },
    publish(topic, payload, {retain = false, qos = 0} = {}) {
      if (closed) return;
      broker.publish({topic, payload, qos, retain}, (error) => {
        if (error) onError(error);
      });
    },
    subscribe(topic, callback) {
      const first = !topics.has(topic);
      topics.add(topic);
      const held = holders.get(topic) ?? 0;
      if (first) holders.set(topic, held + 1);
      broker.subscribe(topic, {qos: 0}, (received, payload, packet) => {
        if (closed) return;
        const message = {topic: received, payload: Buffer.isBuffer(payload) ? payload.toString("utf8") : String(payload ?? ""), retain: packet?.retain === true};
        keep(message);
        callback(message);
      }, ref);
      // Held by another link already: the broker sends this one nothing.
      const kept = retained.get(topic);
      if (broker.connected === true && first && held > 0 && kept) later("replays", () => callback({...kept}));
    },
    close(removed, done) {
      closed = true;
      for (const topic of topics) {
        const left = (holders.get(topic) ?? 1) - 1;
        if (left > 0) holders.set(topic, left);
        else {
          holders.delete(topic);
          retained.delete(topic);
        }
      }
      for (const topic of topics) broker.unsubscribe(topic, ref, removed);
      broker.deregister(proxy, done, removed);
    }
  };
}
