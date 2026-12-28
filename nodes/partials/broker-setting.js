// Node-RED's MQTT broker node, through which it publishes and reads its set
// topics itself: needed only while Publish is on, so the editor marks the
// node then, with its reason, when none is chosen (a check of (v, opt), as
// Node-RED shows only those messages). Without one it still runs, publishing
// nothing, and its tip and status say so. The editor offers the first broker
// when the dialog is opened and saved, not when the node is dropped.
broker: {value: "", type: "mqtt-broker", validate: function (v, opt) {
  var select = $("#node-input-homeAssistant");
  var choice = select.length ? select.val() : this.homeAssistant;
  if (choice !== "state" && choice !== "discovery") return true;
  return (Boolean(v) && v !== "_ADD_" && Boolean(RED.nodes.node(v))) || "choose a broker, or set Publish to Don't publish";
}}
