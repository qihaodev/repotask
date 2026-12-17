import type { TaskDefinition } from "../src/task/definition";
import { commandDefinition } from "./common";

/** Defines Vitest's non-interactive test run for the current project. */
export function vitest(): TaskDefinition {
  return commandDefinition("vitest", (context) => ({
    executable: "pnpm",
    args: ["exec", "vitest", "run"],
    cwd: context.project.directory,
  }));
}
