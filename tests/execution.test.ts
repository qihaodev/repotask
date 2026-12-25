import { expect, it, vi } from "vitest";
import { PlainTreeRenderer } from "../src/rendering/renderers/plain";
import { StdoutTerminal } from "../src/rendering/terminal";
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

it("finishes a command and reports synchronous spawn errors in plain output", async () => {
  const store = new TaskStore();
  const terminal = new StdoutTerminal();
  let output = "";
  terminal.write = (text) => {
    output += text;
  };
  new PlainTreeRenderer(terminal).attach(store);
  await expect(
    new TaskRunner(store).run([nodeTask("invalid", "bad\0argument")], context),
  ).rejects.toBeInstanceOf(TaskFailedError);
  const tree = store.snapshot();
  const node = tree.nodes.get(tree.roots[0]);
  expect(node).toMatchObject({
    status: "failed",
    result: { status: "spawn-error" },
  });
  expect(output).toMatch(/Failed to start: .+/);
});

it("keeps earlier snapshots stable when more output arrives", async () => {
  const store = new TaskStore();
  const runner = new TaskRunner(
    store,
    async (id, projectName, command, observe) => {
      const output = [0, 1].map((sequence) => ({
        sequence,
        stream: "stdout" as const,
        data: Buffer.from(String(sequence)),
      }));
      observe?.(output[0]);
      const before = store.snapshot();
      observe?.(output[1]);
      expect(before.nodes.get(before.roots[0])?.output).toEqual([output[0]]);
      return {
        type: "command",
        id,
        projectName,
        command,
        output,
        durationMs: 1,
        result: { status: "exited", exitCode: 0, signal: null },
      };
    },
  );
  await runner.run([nodeTask("log", "")], context);
  const after = store.snapshot();
  expect(after.nodes.get(after.roots[0])?.output).toHaveLength(2);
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
