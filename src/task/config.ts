import type { CommandSpec } from "../process/command";
import type { ProjectContext } from "../project/context";

/** Commands default to the selected package directory and no arguments. */
export type TaskCommand = Pick<CommandSpec, "executable"> &
  Partial<Omit<CommandSpec, "executable">>;

export interface RepoTaskConfig {
  readonly tasks: Readonly<
    Record<string, TaskCommand | ((context: ProjectContext) => TaskCommand)>
  >;
}

/** Contextually types task factories in repotask.config.ts. */
export function defineConfig(config: RepoTaskConfig): RepoTaskConfig {
  return config;
}
