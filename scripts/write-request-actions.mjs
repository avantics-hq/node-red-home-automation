import {mkdirSync, writeFileSync} from "node:fs";
import actions from "../dist/lib/request-actions/index.js";

// The request actions' data for the editor, which Node-RED serves from the
// package's resources folder at /resources/<package name>/request-actions.json.
const destination = new URL("../resources/", import.meta.url);
mkdirSync(destination, {recursive: true});
writeFileSync(new URL("request-actions.json", destination), JSON.stringify(actions.requestActionData(), null, 2) + "\n");
