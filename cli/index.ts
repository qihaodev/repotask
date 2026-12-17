#!/usr/bin/env node

import { styleText } from "node:util";
import { TASK_DEFINITIONS } from "../presets";
import { discoverProjectContext } from "../src/project/discovery";
import { TaskError, TaskFailedError } from "../src/errors";
import { NestedEventClient } from "../src/ipc/client";
import { NestedEventServer } from "../src/ipc/server";
import { TaskRegistry } from "../src/task/registry";
import { createRenderer } from "../src/rendering";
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
  tasks: Parameters<TaskRunner["run"]>[0],
  context: Parameters<TaskRunner["run"]>[1],
): Promise<void> {
  const store = new TaskStore();
  const nestedClient = await NestedEventClient.connectFromEnvironment();
  if (nestedClient) {
    try {
      nestedClient.attach(store);
      await new TaskRunner(store).run(tasks, context);
    } finally {
      await nestedClient.dispose();
    }
    return;
  }

  const renderer = createRenderer();
  const nestedServer = new NestedEventServer(store);
  await nestedServer.start();
  try {
    try {
      renderer.attach(store);
    } catch (error) {
      console.error("Task renderer failed to attach:", error);
    }
    await new TaskRunner(store, undefined, (parentRunId) =>
      nestedServer.environment(parentRunId),
    ).run(tasks, context);
  } finally {
    try {
      await renderer.dispose();
    } catch (error) {
      console.error("Task renderer failed to dispose:", error);
    } finally {
      await nestedServer.dispose();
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
