// For the docs site's screenshots only (scripts/node-red-editor.mjs): starts
// Node-RED's clock at FAKE_NOW, from where time runs on as normal, so a
// screenshot of the cover comfort policy can show a summer afternoon's sun.
"use strict";
const target = Date.parse(process.env.FAKE_NOW || "");
if (Number.isFinite(target)) {
  const Real = Date;
  const offset = target - Real.now();
  class Shifted extends Real {
    constructor(...args) {
      if (args.length === 0) super(Real.now() + offset);
      else super(...args);
    }
    static now() {
      return Real.now() + offset;
    }
  }
  global.Date = Shifted;
}
