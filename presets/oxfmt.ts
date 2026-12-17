import type { TaskDefinition } from "../src/task/definition";
import { commandDefinition, nestedPaths } from "./common";

export function oxfmt(mode: "check" | "fix"): TaskDefinition {
  return commandDefinition(`oxfmt:${mode}`, (context) => ({
    executable: "pnpm",
    args: [
      "exec",
      "oxfmt",
      mode === "check" ? "--check" : "--write",
      ".",
      ...nestedPaths(context).map((path) => `!${path}/**`),
    ],
    cwd: context.project.directory,
  }));
}
