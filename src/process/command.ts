/** An external process invocation with no shell interpretation. */
export interface CommandSpec {
  readonly executable: string;
  readonly args: readonly string[];
  /** Absolute working directory for the child process. */
  readonly cwd: string;
  /** Environment overrides merged on top of the parent environment. */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/** One observed output callback from a captured child-process pipe. */
export interface OutputChunk {
  /** Monotonic callback order within one command execution. */
  readonly sequence: number;
  /** Original child pipe; rendering may use a different presentation stream. */
  readonly stream: "stdout" | "stderr";
  readonly data: Uint8Array;
}

/** Terminal process outcome, including failures to create the child process. */
export type ProcessResult =
  | {
      readonly status: "exited";
      readonly exitCode: number | null;
      readonly signal: NodeJS.Signals | null;
    }
  | {
      readonly status: "spawn-error";
      readonly error: Error;
    };
