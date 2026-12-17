import { relative, resolve, sep } from "node:path";
import { TaskError } from "../errors";
/** A standalone package or a member of a pnpm workspace. */
export interface WorkspaceProject {
  readonly name: string;
  /** Absolute package directory used as a process working directory. */
  readonly directory: string;
  /** Package directory relative to the workspace root, or `.` for the root. */
  readonly relativeDirectory: string;
  /** Declared package scripts used by workspace tasks for if-present selection. */
  readonly scripts: Readonly<Record<string, string>>;
}

/**
 * Execution scope shared by Task presets and runners. The current project may
 * be the workspace root or one nested package selected from the invocation cwd.
 */
export interface ProjectContext {
  /** Absolute directory from which Task was invoked. */
  readonly cwd: string;
  /** Deepest workspace project containing `cwd`. */
  readonly project: WorkspaceProject;
  /** Absent for standalone packages. */
  readonly workspace?: {
    /** Absolute directory containing `pnpm-workspace.yaml`. */
    readonly directory: string;
    /** All projects reported by pnpm, including the workspace root. */
    readonly projects: readonly WorkspaceProject[];
  };
  /** Descendant projects owned by the current project, excluding itself. */
  readonly nestedProjects: readonly WorkspaceProject[];
}

function contains(directory: string, candidate: string): boolean {
  const path = relative(directory, candidate);
  return (
    path === "" ||
    (!path.startsWith(`..${sep}`) && path !== ".." && !path.startsWith(sep))
  );
}

/** Selects the deepest workspace project containing cwd and its child projects. */
export function createProjectContext(
  cwd: string,
  workspaceDirectory: string,
  projects: readonly WorkspaceProject[],
): ProjectContext {
  const absoluteCwd = resolve(cwd);
  const project = projects
    .filter(({ directory }) => contains(directory, absoluteCwd))
    .toSorted(
      (left, right) => right.directory.length - left.directory.length,
    )[0];

  if (!project) {
    throw new TaskError(
      `Current directory is not inside a workspace project: ${absoluteCwd}`,
    );
  }

  const nestedProjects = projects.filter(
    ({ directory }) =>
      directory !== project.directory && contains(project.directory, directory),
  );

  return {
    cwd: absoluteCwd,
    project,
    workspace: {
      directory: workspaceDirectory,
      projects,
    },
    nestedProjects,
  };
}
