import type { TaskDefinition } from "../src/task/definition";
import { oxfmt } from "./oxfmt";
import { oxlint } from "./oxlint";
import { prettier } from "./prettier";
import { stylua } from "./stylua";
import { typecheck } from "./typecheck";
import { vitest } from "./vitest";

/** Built-in definitions keyed by their complete, opaque Task IDs. */
export const TASK_DEFINITIONS: readonly TaskDefinition[] = [
  typecheck(),
  vitest(),
  prettier("check"),
  prettier("fix"),
  oxfmt("check"),
  oxfmt("fix"),
  oxlint("check"),
  oxlint("fix"),
  stylua("check"),
  stylua("fix"),
];
