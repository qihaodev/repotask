import { join } from "node:path";
import { commandDefinition } from "./common";

// Both the CLI and its worker are emitted at the root of dist.
export function luacheck() {
  return commandDefinition("luacheck", (context) => ({
    executable: process.execPath,
    args: [join(import.meta.dirname, "luacheck.js")],
    cwd: context.project.directory,
  }));
}
