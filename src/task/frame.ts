import type {
  CommandSpec,
  OutputChunk,
  ProcessResult,
} from "../process/command";
/** Buffered result for one command process. */
export interface CommandFrame {
  readonly type: "command";
  readonly id: string;
  /** Project label displayed for a child workspace package. */
  readonly projectName: string;
  readonly command: CommandSpec;
  readonly output: readonly OutputChunk[];
  readonly result: ProcessResult;
  readonly durationMs: number;
}

/** Aggregate result for an all-settled workspace package execution. */
export interface WorkspaceFrame {
  readonly type: "workspace";
  readonly id: string;
  readonly script: string;
  /** Package Frames in deterministic workspace discovery order. */
  readonly packages: readonly CommandFrame[];
  readonly durationMs: number;
}

/** Buffered result for one completed top-level Task ID. */
export type TaskFrame = CommandFrame | WorkspaceFrame;
