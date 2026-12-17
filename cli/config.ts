import { statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { commandDefinition } from "../presets/common";
import { TaskError } from "../src/errors";
import type { ProjectContext } from "../src/project/context";
import type { TaskCommand } from "../src/task/config";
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

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function command(value: unknown): TaskCommand {
  if (
    !record(value) ||
    typeof value.executable !== "string" ||
    !value.executable.trim()
  ) {
    throw new Error("Expected a command with a non-empty executable");
  }
  const { executable, args, cwd, env } = value;
  if (
    args !== undefined &&
    (!Array.isArray(args) || !args.every((arg) => typeof arg === "string"))
  ) {
    throw new Error("args must be an array of strings");
  }
  if (cwd !== undefined && typeof cwd !== "string")
    throw new Error("cwd must be a string");
  if (
    env !== undefined &&
    (!record(env) ||
      !Object.values(env).every(
        (item) => item === undefined || typeof item === "string",
      ))
  ) {
    throw new Error("env must map names to strings or undefined");
  }
  return { executable, args, cwd, env: env as TaskCommand["env"] };
}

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
    const config: unknown = (await import(pathToFileURL(file).href)).default;
    if (!record(config) || !record(config.tasks))
      throw new Error("Expected a default export with a tasks object");
    return Object.entries(config.tasks).map(([id, task]): TaskDefinition => {
      if (!id.trim() || id.startsWith("-") || id.includes(","))
        throw new Error(`Invalid task ID "${id}"`);
      return commandDefinition(id, (ctx) => {
        try {
          const spec = command(typeof task === "function" ? task(ctx) : task);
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
