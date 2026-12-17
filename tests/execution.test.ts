import { expect, it, vi } from "vitest";
import {
  executeCommand,
  TaskFailedError,
  TaskRunner,
  TaskStore,
  type CommandTask,
} from "../src/index";

const cwd = process.cwd();
const context = {
  cwd,
  project: { name: "app", directory: cwd, relativeDirectory: ".", scripts: {} },
  nestedProjects: [],
};

function nodeTask(id: string, script: string): CommandTask {
  return {
    type: "command",
    id,
    command: { executable: process.execPath, args: ["-e", script], cwd },
  };
}

it("preserves empty arguments, spaces and shell metacharacters as literal data", async () => {
  const args = ["", "two words", "$HOME", "a;b", "*.js"];
  const frame = await executeCommand("echo", "app", {
    executable: process.execPath,
    args: [
      "-e",
      "process.stdout.write(JSON.stringify(process.argv.slice(1)))",
      ...args,
    ],
    cwd,
  });
  expect(frame.result).toEqual({ status: "exited", exitCode: 0, signal: null });
  expect(
    Buffer.concat(frame.output.map((chunk) => chunk.data)).toString(),
  ).toBe(JSON.stringify(args));
});

it("records the failing command's exit code and stops before starting the next task", async () => {
  const store = new TaskStore();
  const tasks = [
    nodeTask("prepare", ""),
    nodeTask("check", "process.exit(7)"),
    nodeTask("build", ""),
  ];
  await expect(
    new TaskRunner(store).run(tasks, context),
  ).rejects.toBeInstanceOf(TaskFailedError);
  const tree = store.snapshot();
  expect(tree.roots.map((id) => tree.nodes.get(id))).toMatchObject([
    { id: "prepare", status: "succeeded" },
    {
      id: "check",
      status: "failed",
      result: { status: "exited", exitCode: 7 },
    },
  ]);
});

it("keeps executing and notifying other observers when a subscriber fails", async () => {
  const store = new TaskStore();
  const reported = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    store.subscribe(() => {
      throw new Error("renderer unavailable");
    });
    const events: string[] = [];
    store.subscribe((_, event) => events.push(event.type));
    await new TaskRunner(store).run([nodeTask("check", "")], context);
    expect(events).toContain("command-finished");
    expect(reported).toHaveBeenCalled();
  } finally {
    reported.mockRestore();
  }
});
