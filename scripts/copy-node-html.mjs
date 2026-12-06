import {mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {expandEditorHtml} from "./editor-html.mjs";

// Each node's editor, with its shared pieces filled in (editor-html.mjs).
const source = new URL("../nodes/", import.meta.url);
const destination = new URL("../dist/nodes/", import.meta.url);
mkdirSync(destination, {recursive: true});
for (const name of readdirSync(source)) {
  if (name.endsWith(".html")) writeFileSync(new URL(name, destination), expandEditorHtml(readFileSync(new URL(name, source), "utf8"), `nodes/${name}`));
}
