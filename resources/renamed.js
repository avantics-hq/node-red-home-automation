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

  // options.dropped: the old type's outputs and their labels, where the new
  // type dropped its first.
  function register(oldType, newType, options) {
    var definition = RED.nodes.getType(newType);
    if (!definition) throw new Error("HomeRenamed: " + newType + " isn't registered");
    var dropped = options && options.dropped;
    var renamed = $.extend({}, definition, {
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
    delete renamed.set;
    delete renamed.type;
    copyTemplates(oldType, newType);
    RED.nodes.registerType(oldType, renamed);
  }

  window.HomeRenamed = {register: register};
})();
