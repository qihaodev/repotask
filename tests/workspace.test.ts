import { join } from "node:path";
import { expect, it, vi } from "vitest";
import {
  createProjectContext,
  TaskFailedError,
  TaskRunner,
  TaskStore,
  type WorkspaceProject,
} from "../src/index";

it("skips inherited script names", async () => {
  const directory = process.cwd();
  const root = { name: "root", directory, relativeDirectory: ".", scripts: {} };
  const context = createProjectContext(directory, directory, [
    root,
    {
      ...root,
      name: "web",
      directory: join(directory, "web"),
      relativeDirectory: "web",
    },
  ]);
  const store = new TaskStore();
  const runner = new TaskRunner(store, async () => {
    throw new Error("Unexpected package execution");
  });
  await runner.run(
    [
      {
        type: "workspace",
        id: "workspace:constructor",
        script: "constructor",
        arguments: [],
      },
    ],
    context,
  );
  const tree = store.snapshot();
  expect(tree.nodes.get(tree.roots[0])).toMatchObject({
    packageCount: 0,
    status: "succeeded",
  });
});

it("runs eligible descendants concurrently and waits for all results before reporting failure", async () => {
  const root = process.cwd();
  function project(
    name: string,
    scripts: Record<string, string> = { check: "check" },
  ): WorkspaceProject {
    return {
      name,
      directory: join(root, name),
      relativeDirectory: name,
      scripts,
    };
  }
  const context = createProjectContext(root, root, [
    project("."),
    project("web"),
    project("docs", {}),
    project("api"),
  ]);
  const store = new TaskStore();
  const web = Promise.withResolvers<number>();
  const api = Promise.withResolvers<number>();
  const started: string[] = [];
  const runner = new TaskRunner(store, async (id, projectName, command) => {
    started.push(projectName);
    const exitCode = await (projectName === "web" ? web : api).promise;
    return {
      type: "command",
      id,
      projectName,
      command,
      output: [],
      durationMs: 1,
      result: { status: "exited", exitCode, signal: null },
    };
  });
  const run = runner.run(
    [
      {
        type: "workspace",
        id: "workspace:check",
        script: "check",
        arguments: [],
      },
    ],
    context,
  );
  const failure = expect(run).rejects.toBeInstanceOf(TaskFailedError);
  await vi.waitFor(() => expect(started.toSorted()).toEqual(["api", "web"]));
  api.resolve(1);
  await vi.waitFor(() =>
    expect([...store.snapshot().nodes.values()]).toContainEqual(
      expect.objectContaining({ projectName: "api", status: "failed" }),
    ),
  );
  const tree = store.snapshot();
  expect(tree.nodes.get(tree.roots[0])?.status).toBe("running");
  web.resolve(0);
  await failure;
  expect(store.snapshot().nodes.get(tree.roots[0])?.status).toBe("failed");
});
