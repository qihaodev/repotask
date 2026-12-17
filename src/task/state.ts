import type {
  CommandSpec,
  OutputChunk,
  ProcessResult,
} from "../process/command";
import type { TaskRunId, TaskEvent } from "./event";
export type TaskRunStatus = "running" | "succeeded" | "failed";

export interface TaskStateNode {
  readonly runId: TaskRunId;
  readonly parentRunId?: TaskRunId;
  readonly type: "workspace" | "command";
  readonly id: string;
  readonly projectName?: string;
  readonly command?: CommandSpec;
  /** Workspace package script, retained structurally for rendering. */
  readonly script?: string;
  /** Number of package commands declared before concurrent execution starts. */
  readonly packageCount?: number;
  readonly status: TaskRunStatus;
  readonly children: readonly TaskRunId[];
  readonly output: readonly OutputChunk[];
  readonly startedAt: number;
  readonly finishedAt?: number;
  readonly durationMs?: number;
  readonly result?: ProcessResult;
}

export interface TaskStateTree {
  readonly roots: readonly TaskRunId[];
  readonly nodes: ReadonlyMap<TaskRunId, TaskStateNode>;
}

export type TaskSubscriber = (tree: TaskStateTree, event: TaskEvent) => void;

/** Read-only state seam consumed by renderers and other observers. */
export interface TaskStateSource {
  snapshot(): TaskStateTree;
  subscribe(subscriber: TaskSubscriber): () => void;
}
