// compat: renamed-types
// The node types 7.0 renamed, in the editor. Node-RED serves this from the
// package's resources/ folder, and loads it before the package's node
// definitions run (5.0.10 red.js appendConfig).
//
// A flow saved before 7.0 names a node's old type. HomeRenamed.register(old,
// new) registers it as a working copy of the new type's definition: hidden
// from the palette (Node-RED's "deprecated" category), labelled
// "renamed · …" on the canvas, with the new type's edit dialog and help.
// Where the new type dropped a first output the old one had (the room's and
// the device adapters' MQTT output 1, the display's projector toggles), the
// old type keeps that output, so a saved flow's wires stay where they are.
// 8.0 removes the old types.
(function () {
  "use strict";
  if (window.HomeRenamed) return;

  // The new type's templates and help, under the old type's name too.
  function copyTemplates(oldType, newType) {
    ["data-template-name", "data-help-name"].forEach(function (attribute) {
      var source = $("script[" + attribute + "='" + newType + "']");
      if (!source.length || $("script[" + attribute + "='" + oldType + "']").length) return;
      $("<script type='text/html'></script>").attr(attribute, oldType).html(source.html()).insertAfter(source.last());
    });
  }

  // Each old type: its new type, and whether the new type dropped its
  // first output.
  var renames = {};

  // A node of an old type, made the new type in place: the same node
  // object, so its id, settings, position, group, config-node references
  // and wires stay. Where the new type dropped its first output, that
  // output's wires go and the later ports move down one, as Node-RED's own
  // edit dialog moves wires when a node's outputs change (an edit history
  // event with outputMap, the links it removed and the old outputs, which
  // Node-RED's undo puts back). Returns that history event.
  function swap(node, dirty) {
    var rename = renames[node.type];
    var event = {t: "edit", node: node, changes: {type: node.type, _def: node._def}, changed: node.changed, dirty: dirty};
    node.type = rename.newType;
    node._def = RED.nodes.getType(rename.newType);
    if (rename.dropped) {
      var outputs = Number(node.outputs) || rename.dropped.outputs;
      var outputMap = {};
      for (var port = 0; port < outputs; port++) outputMap[port] = port === 0 ? "-1" : port - 1;
      event.changes.outputs = node.outputs;
      node.__outputs = outputs;
      node.outputs = outputs - 1;
      event.outputMap = outputMap;
      event.links = RED.editor.updateNodeProperties(node, outputMap);
    }
    node.changed = true;
    node.dirty = true;
    RED.editor.validateNode(node);
    RED.events.emit("nodes:change", node);
    return event;
  }

  // Whether a node's flow (or subflow) can be edited: not a locked one.
  function editable(node) {
    var flow = RED.nodes.workspace(node.z) || RED.nodes.subflow(node.z);
    return !(flow && flow.locked);
  }

  function renamedNodes() {
    return RED.nodes.filterNodes({}).filter(function (node) { return Object.prototype.hasOwnProperty.call(renames, node.type); });
  }

  // Replaces these nodes, as one undo step; a node on a locked flow is left,
  // and counted.
  function replace(nodes) {
    var dirty = RED.nodes.dirty();
    var events = [];
    var locked = 0;
    nodes.forEach(function (node) {
      if (!Object.prototype.hasOwnProperty.call(renames, node.type)) return;
      if (!editable(node)) { locked += 1; return; }
      events.push(swap(node, dirty));
    });
    if (events.length) {
      RED.history.push(events.length === 1 ? events[0] : {t: "multi", events: events, dirty: dirty});
      RED.nodes.dirty(true);
      RED.view.redraw(true);
    }
    RED.notify("Replaced " + events.length + " renamed node" + (events.length === 1 ? "" : "s") +
      (locked ? "; " + locked + " on a locked flow left as " + (locked === 1 ? "it is" : "they are") + ": unlock it and replace again" : "") +
      (events.length ? ". Deploy to apply." : "."), events.length ? "success" : "warning");
    return {replaced: events.length, locked: locked};
  }

  // Runs once the dialog has closed, so its Cancel can't undo the swap.
  function afterClose(work) {
    RED.events.on("editor:close", function closed() {
      RED.events.off("editor:close", closed);
      setTimeout(work, 0);
    });
    $("#node-dialog-cancel").trigger("click");
  }

  // The banner an old type's dialog opens with: what happened, and Replace.
  function banner(node, newType) {
    var count = renamedNodes().length;
    var row = $("<div class='form-row home-renamed'></div>").css({border: "1px solid #c33", borderRadius: "4px", padding: "8px"});
    // compat: renamed-types
    $("<p></p>").text("This node type was renamed to " + newType + " in 7.0. It still works through 7.x, and 8.0 removes the old name. " +
      "Replace keeps its settings, wires and Broker.").appendTo(row);
    $("<button type='button' class='red-ui-button' id='home-renamed-one'></button>").text("Replace this node").appendTo(row)
      .on("click", function () { afterClose(function () { replace([RED.nodes.node(node.id)]); }); });
    $("<button type='button' class='red-ui-button' id='home-renamed-all'></button>").css({marginLeft: "8px"}).text("Replace all " + count)
      .appendTo(row).on("click", function () { afterClose(function () { replace(renamedNodes()); }); });
    $("#dialog-form").prepend(row);
  }

  // options.dropped: the old type's outputs and their labels, where the new
  // type dropped its first.
  function register(oldType, newType, options) {
    var definition = RED.nodes.getType(newType);
    if (!definition) throw new Error("HomeRenamed: " + newType + " isn't registered");
    var dropped = options && options.dropped;
    var renamed = $.extend({}, definition, {
      // compat: renamed-types
      category: "deprecated",
      paletteLabel: "renamed · " + (definition.paletteLabel || newType),
      label: function () {
        var label = typeof definition.label === "function" ? definition.label.call(this) : definition.label;
        return "renamed · " + (label || newType);
      },
      // Read by the Replace (renamed type swap) in the dialog.
      renamedTo: newType
    });
    if (dropped) {
      renamed.outputs = dropped.outputs;
      renamed.outputLabels = dropped.outputLabels;
    }
    var prepare = definition.oneditprepare;
    renamed.oneditprepare = function () {
      // The banner even when the dialog's own setup fails, so Replace is
      // always offered.
      try {
        if (prepare) prepare.apply(this, arguments);
      } finally {
        banner(this, newType);
      }
    };
    delete renamed.set;
    delete renamed.type;
    renames[oldType] = {newType: newType, dropped: dropped || null};
    copyTemplates(oldType, newType);
    RED.nodes.registerType(oldType, renamed);
  }

  RED.actions.add("home:replace-renamed-nodes", function () { replace(renamedNodes()); });

  window.HomeRenamed = {register: register, replace: replace, swap: swap, renamedNodes: renamedNodes};
})();
