import { statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as v from "valibot";
import { commandDefinition } from "../presets/common";
import { TaskError } from "../src/errors";
import type { ProjectContext } from "../src/project/context";
import type { TaskDefinition } from "../src/task/definition";

function findConfig(context: ProjectContext): string | undefined {
  let directory = context.project.directory;
  const root = context.workspace?.directory ?? directory;
  for (;;) {
    const file = join(directory, "repotask.config.ts");
    if (statSync(file, { throwIfNoEntry: false })) return file;
    if (directory === root || directory === dirname(directory))
      return undefined;
    directory = dirname(directory);
  }
}

const plainObject = v.custom<Record<string, unknown>>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype,
);
const configSchema = v.message(
  v.pipe(plainObject, v.object({ tasks: plainObject })),
  "Expected a default export with a tasks object",
);
const environmentValues = v.array(v.optional(v.string()));
// Task environments must retain every own key, including "constructor".
const environment = v.custom<Record<string, string | undefined>>(
  (value) =>
    v.is(plainObject, value) && v.is(environmentValues, Object.values(value)),
  "env must map names to strings or undefined",
);
const executable = v.pipe(
  v.string(),
  v.check((value) => value.trim().length > 0),
);
const commandSchema = v.message(
  v.pipe(
    plainObject,
    v.object({
      executable,
      args: v.optional(
        v.message(v.array(v.string()), "args must be an array of strings"),
      ),
      cwd: v.optional(v.string("cwd must be a string")),
      env: v.optional(environment),
    }),
  ),
  "Expected a command with a non-empty executable",
);

function configError(file: string, cause: unknown): TaskError {
  return new TaskError(
    `${file}: ${cause instanceof Error ? cause.message : String(cause)}`,
    { cause },
  );
}

export async function loadProjectTasks(
  context: ProjectContext,
): Promise<readonly TaskDefinition[]> {
  const file = findConfig(context);
  if (!file) return [];
  try {
    const { default: config } = await import(pathToFileURL(file).href);
    const { tasks } = v.parse(configSchema, config);
    return Object.entries(tasks).map(([id, task]): TaskDefinition => {
      if (!id.trim() || id.startsWith("-") || id.includes(","))
        throw new Error(`Invalid task ID "${id}"`);
      return commandDefinition(id, (ctx) => {
        try {
          const spec = v.parse(
            commandSchema,
            typeof task === "function" ? task(ctx) : task,
            { abortEarly: true },
          );
          return {
            ...spec,
            args: spec.args ?? [],
            cwd: resolve(ctx.project.directory, spec.cwd ?? "."),
          };
        } catch (cause) {
          throw configError(`${file} (task "${id}")`, cause);
        }
      });
    });
  } catch (cause) {
    throw configError(file, cause);
  }
}
