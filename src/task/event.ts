import type { CommandSpec, OutputChunk } from "../process/command";
import type { CommandFrame, WorkspaceFrame } from "./frame";
/** Stable identity for one runtime node; display IDs are not execution identity. */
export type TaskRunId = number;

export type TaskEvent =
  | {
      readonly type: "workspace-started";
      readonly runId: TaskRunId;
      readonly parentRunId?: TaskRunId;
      readonly id: string;
      readonly script: string;
      readonly packageCount: number;
      readonly startedAt: number;
    }
  | {
      readonly type: "command-started";
      readonly runId: TaskRunId;
      readonly parentRunId?: TaskRunId;
      readonly id: string;
      readonly projectName: string;
      readonly command: CommandSpec;
      readonly startedAt: number;
    }
  | {
      readonly type: "command-output";
      readonly runId: TaskRunId;
      readonly chunk: OutputChunk;
    }
  | {
      readonly type: "command-finished";
      readonly runId: TaskRunId;
      readonly frame: CommandFrame;
      readonly finishedAt: number;
    }
  | {
      readonly type: "workspace-finished";
      readonly runId: TaskRunId;
      readonly frame: WorkspaceFrame;
      readonly finishedAt: number;
    };
