import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { TaskError } from "../errors";
import {
  createProjectContext,
  type ProjectContext,
  type WorkspaceProject,
} from "./context";

const execFileAsync = promisify(execFile);

interface PnpmProject {
  readonly name?: string;
  readonly path: string;
}

interface PackageManifest {
  readonly name?: string;
  readonly scripts?: Readonly<Record<string, string>>;
}

function findRoot(cwd: string) {
  let directory = resolve(cwd);
  let nearestPackage: string | undefined;
  while (true) {
    if (existsSync(resolve(directory, "pnpm-workspace.yaml")))
      return { directory, workspace: true };
    if (!nearestPackage && existsSync(resolve(directory, "package.json")))
      nearestPackage = directory;
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  if (!nearestPackage) throw new TaskError(`No package.json found from ${cwd}`);
  return { directory: nearestPackage, workspace: false };
}

/**
 * Discovers pnpm's workspace model and reads package scripts. This is the only
 * boundary where Task asks pnpm for workspace membership.
 */
export async function discoverProjectContext(
  cwd: string = process.cwd(),
): Promise<ProjectContext> {
  const { directory: workspaceDirectory, workspace } = findRoot(cwd);
  if (!workspace) {
    const manifest = JSON.parse(
      await readFile(resolve(workspaceDirectory, "package.json"), "utf8"),
    ) as PackageManifest;
    return {
      cwd: resolve(cwd),
      project: {
        name: manifest.name ?? basename(workspaceDirectory),
        directory: workspaceDirectory,
        relativeDirectory: ".",
        scripts: manifest.scripts ?? {},
      },
      nestedProjects: [],
    };
  }
  const { stdout } = await execFileAsync(
    "pnpm",
    ["list", "--recursive", "--depth=-1", "--json"],
    {
      cwd: workspaceDirectory,
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  const listedProjects = JSON.parse(stdout) as readonly PnpmProject[];
  const projects = await Promise.all(
    listedProjects.map(async (listed): Promise<WorkspaceProject> => {
      const directory = resolve(listed.path);
      const manifest = JSON.parse(
        await readFile(resolve(directory, "package.json"), "utf8"),
      ) as PackageManifest;

      return {
        name:
          manifest.name ??
          listed.name ??
          (relative(workspaceDirectory, directory) || "."),
        directory,
        relativeDirectory: relative(workspaceDirectory, directory) || ".",
        scripts: manifest.scripts ?? {},
      };
    }),
  );

  return createProjectContext(cwd, workspaceDirectory, projects);
}
