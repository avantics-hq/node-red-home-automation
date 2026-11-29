"use strict";

import type {Node, NodeDef, NodeInitializer} from "node-red";
import {denonCommand, denonReading, normaliseDenonAvrConfig, type DenonAvrConfig, type NeutralAvrCommand} from "../lib/denon-avr";
import {denonConnection} from "../lib/denon-connection";
import {invalidConfig, objectField, onInput, type InputMessage} from "./adapter";

interface DenonAvrNodeConfig extends NodeDef {
  host?: string;
  port?: number | string;
  sources?: string;
}

const registerDenonAvr: NodeInitializer = (RED) => {
  function HomeDenonAvr(this: Node, config: DenonAvrNodeConfig) {
    RED.nodes.createNode(this, config);
    const node = this;
    let receiver: DenonAvrConfig;
    try {
      receiver = normaliseDenonAvrConfig(config);
    } catch (error) {
      invalidConfig(node, error);
      return;
    }
    let closed = false;
    node.status({fill: "grey", shape: "ring", text: "connecting"});
    // The receiver's lines, as neutral readings, to the AVR controller.
    const connection = denonConnection(receiver.host, receiver.port, {
      line(line) {
        const reading = denonReading(line, receiver, new Date());
        if (reading && !closed) node.send([{payload: undefined, avr: reading}]);
      },
      state(connected, reason) {
        if (closed) return;
        node.status(connected ? {fill: "green", shape: "dot", text: "connected"} : {fill: "red", shape: "ring", text: `not connected: ${reason ?? "closed"}`});
      }
    });

    // The AVR controller's neutral commands, as the receiver's text. Not
    // connected: nothing is sent, and the status says so; the controller
    // asks again and confirms by what the receiver reports.
    onInput(node, (msg: InputMessage) => {
      const command = objectField<NeutralAvrCommand>(msg, "avr_command");
      if (!command) return;
      const text = denonCommand(command, receiver);
      if (!connection.send(text)) node.status({fill: "red", shape: "ring", text: "not connected: command not sent"});
    });

    node.on("close", (_removed: boolean, done: () => void) => {
      closed = true;
      connection.close();
      done();
    });
  }

  RED.nodes.registerType("home-device-denon-avr", HomeDenonAvr);
};

export = registerDenonAvr;
