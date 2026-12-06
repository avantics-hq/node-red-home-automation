// The node editors' shared pieces. Node-RED loads each node's .html as it is,
// so the Publish select, the Broker and Discovery prefix rows and the
// Discovery prefix setting, the same in every publishing node, are written
// once in nodes/partials/ and filled in where an editor names them:
// <!-- include: name --> (nodes/partials/name.html) in its template, and
// /* include: name */ (nodes/partials/name.js) in its script. The build
// writes the filled-in editors to dist/nodes/, which Node-RED loads.

import {readFileSync} from "node:fs";

const PARTIALS = new URL("../nodes/partials/", import.meta.url);

export function expandEditorHtml(text, name = "an editor") {
  return text.replace(/<!-- include: ([a-z-]+) -->|\/\* include: ([a-z-]+) \*\//g, (_, html, js) => {
    const file = html ? `${html}.html` : `${js}.js`;
    try {
      return readFileSync(new URL(file, PARTIALS), "utf8").replace(/\n$/, "");
    } catch {
      throw new Error(`${name} includes nodes/partials/${file}, which doesn't exist`);
    }
  });
}
