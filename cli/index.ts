#!/usr/bin/env node

import { styleText } from "node:util";
import { TASK_DEFINITIONS } from "../presets";
import { discoverProjectContext } from "../src/project/discovery";
import { TaskError, TaskFailedError } from "../src/errors";
import { NestedEventClient } from "../src/ipc/client";
import { NestedEventServer } from "../src/ipc/server";
import { TaskRegistry } from "../src/task/registry";
import { createRenderer, type TaskRenderer } from "../src/rendering";
import type { ProjectContext } from "../src/project/context";
import type { TaskNode } from "../src/task/definition";
import { executeCommand } from "../src/task/command";
import { TaskRunner } from "../src/task/runner";
import { TaskStore } from "../src/task/store";
import { parseArguments } from "./arguments";
import { loadProjectTasks } from "./config";

const HELP = `Usage:
  task exec <task-id[,task-id...]>
  task exec [--name=<name>] [task-id[,task-id...]] -- <command> [arguments...]
  task workspace <script> [arguments...]

Examples:
  task exec typecheck,oxlint:check,prettier:check
  task exec -- node scripts/sync.js
  task workspace check
`;

async function runTasks(
  tasks: readonly TaskNode[],
  context: ProjectContext,
): Promise<void> {
  const store = new TaskStore();
  const nestedClient = await NestedEventClient.connectFromEnvironment();
  try {
    nestedClient?.attach(store);
    await executeTasks(
      tasks,
      context,
      store,
      nestedClient ? undefined : createRenderer(),
    );
  } finally {
    await nestedClient?.dispose();
  }
}

async function executeTasks(
  tasks: readonly TaskNode[],
  context: ProjectContext,
  store: TaskStore,
  renderer?: TaskRenderer,
): Promise<void> {
  // Each workspace relays its descendants through its own package run IDs.
  const server = tasks.some((task) => task.type === "workspace")
    ? new NestedEventServer(store)
    : undefined;
  try {
    await server?.start();
    try {
      renderer?.attach(store);
    } catch (error) {
      console.error("Task renderer failed to attach:", error);
    }
    const runner = new TaskRunner(store, {
      execute: executeCommand,
      nestedEnvironment: server?.environment.bind(server),
    });
    await runner.run(tasks, context);
  } finally {
    try {
      await renderer?.dispose();
    } catch (error) {
      console.error("Task renderer failed to dispose:", error);
    } finally {
      await server?.dispose();
    }
  }
}

async function main(): Promise<void> {
  const invocation = parseArguments(process.argv.slice(2));
  if ("help" in invocation) {
    process.stdout.write(HELP);
    return;
  }

  const context = await discoverProjectContext();
  if ("workspace" in invocation) {
    await runTasks(
      [
        {
          type: "workspace",
          id: `workspace:${invocation.workspace.script}`,
          script: invocation.workspace.script,
          arguments: invocation.workspace.arguments,
        },
      ],
      context,
    );
    return;
  }

  const projectTasks = invocation.taskIds.length
    ? await loadProjectTasks(context)
    : [];
  const registry = new TaskRegistry([...TASK_DEFINITIONS, ...projectTasks]);
  const tasks = [...registry.resolve(invocation.taskIds, context)];
  if (invocation.command) {
    tasks.push(invocation.command);
  }

  await runTasks(tasks, context);
}

try {
  await main();
} catch (error) {
  if (!(error instanceof TaskError)) throw error;
  if (!(error instanceof TaskFailedError)) {
    const label = styleText(["bgRed", "black"], " TASK_ERROR ");
    process.stderr.write(`${label} ${styleText("red", error.message)}\n`);
  }
  process.exitCode = 1;
}
