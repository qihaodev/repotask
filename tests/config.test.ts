import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { loadProjectTasks } from "../cli/config";
import { TASK_DEFINITIONS } from "../presets";
import { createProjectContext, TaskRegistry } from "../src/index";

async function workspace(tasks: string) {
  const root = await mkdtemp(join(tmpdir(), "repotask-config-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, "app");
  await mkdir(directory);
  await writeFile(
    join(root, "repotask.config.ts"),
    `export default { tasks: { ${tasks} } };`,
  );
  return createProjectContext(directory, root, [
    { name: "app", directory, relativeDirectory: "app", scripts: {} },
  ]);
}

it("resolves shared static and dynamic commands relative to the selected package", async () => {
  const context = await workspace(`
    static: { executable: "node", env: { constructor: "value", REMOVE: undefined } },
    dynamic: (context) => ({ executable: "node", cwd: "subdir", args: [context.project.name] }),
  `);
  const registry = new TaskRegistry(await loadProjectTasks(context));
  const cwd = context.project.directory;
  expect(registry.resolve(["static", "dynamic"], context)).toMatchObject([
    {
      id: "static",
      command: {
        executable: "node",
        args: [],
        cwd,
        env: { constructor: "value", REMOVE: undefined },
      },
    },
    {
      id: "dynamic",
      command: { executable: "node", args: ["app"], cwd: join(cwd, "subdir") },
    },
  ]);
});

it("uses the nearest configuration without merging workspace tasks", async () => {
  const context = await workspace('shared: { executable: "node" }');
  await writeFile(
    join(context.project.directory, "repotask.config.ts"),
    'export default { tasks: { local: { executable: "node" } } };',
  );
  expect(await loadProjectTasks(context)).toMatchObject([{ id: "local" }]);
});

it("rejects custom tasks that shadow a built-in task", async () => {
  const context = await workspace('typecheck: { executable: "node" }');
  const custom = await loadProjectTasks(context);
  expect(() => new TaskRegistry([...TASK_DEFINITIONS, ...custom])).toThrow(
    /typecheck/,
  );
});

it("reports configuration errors only when the invalid task is selected", async () => {
  const context = await workspace(`
    valid: { executable: "node" },
    badArgs: { executable: "node", args: [42] },
    broken: () => ({ executable: " " }),
  `);
  const registry = new TaskRegistry(await loadProjectTasks(context));
  expect(registry.resolve(["valid"], context)).toMatchObject([{ id: "valid" }]);
  expect(() => registry.resolve(["badArgs"], context)).toThrow(/badArgs.*args/);
  expect(() => registry.resolve(["broken"], context)).toThrow(
    /repotask\.config\.ts.*broken.*executable/,
  );
});
