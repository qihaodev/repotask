import type { ProjectContext } from "../project/context";
import type { CommandSpec } from "../process/command";
/** A Task node that owns one external process boundary. */
export interface CommandTask {
  readonly type: "command";
  readonly id: string;
  readonly command: CommandSpec;
}

/** A Task node that runs one package script across eligible child projects. */
export interface WorkspaceTask {
  readonly type: "workspace";
  readonly id: string;
  readonly script: string;
  /** Opaque arguments forwarded unchanged to every eligible package script. */
  readonly arguments: readonly string[];
}

/** Structural execution plan produced by resolving one complete Task ID. */
export type TaskNode = CommandTask | WorkspaceTask;

/** A registry entry that translates project context into an execution node. */
export interface TaskDefinition {
  readonly id: string;
  resolve(context: ProjectContext): TaskNode;
}
