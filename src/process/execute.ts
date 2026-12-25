import { spawn } from "node:child_process";
import type { CommandSpec, OutputChunk, ProcessResult } from "./command";

/**
 * Runs one process without a shell and buffers observed stdout/stderr chunks.
 * Chunk sequence preserves callback observation order; it does not claim
 * kernel-level ordering across the two separate pipes.
 */
export async function executeProcess(
  command: CommandSpec,
  observeOutput: (chunk: OutputChunk) => void = () => undefined,
): Promise<{
  output: readonly OutputChunk[];
  result: ProcessResult;
  durationMs: number;
}> {
  const startedAt = performance.now();
  const output: OutputChunk[] = [];
  let sequence = 0;

  const result = await new Promise<ProcessResult>((done) => {
    let spawnError: Error | undefined;
    let child;
    try {
      child = spawn(command.executable, command.args, {
        cwd: command.cwd,
        env: {
          ...process.env,
          FORCE_COLOR: process.env.FORCE_COLOR ?? "1",
          ...command.env,
        },
        shell: false,
        stdio: ["inherit", "pipe", "pipe"],
      });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      done({ status: "spawn-error", error });
      return;
    }

    child.stdout.on("data", (data: Uint8Array) => {
      const chunk: OutputChunk = {
        sequence: sequence++,
        stream: "stdout",
        data,
      };
      output.push(chunk);
      observeOutput(chunk);
    });
    child.stderr.on("data", (data: Uint8Array) => {
      const chunk: OutputChunk = {
        sequence: sequence++,
        stream: "stderr",
        data,
      };
      output.push(chunk);
      observeOutput(chunk);
    });
    child.once("error", (error) => {
      spawnError = error;
    });
    child.once("close", (exitCode, signal) => {
      if (spawnError) {
        done({ status: "spawn-error", error: spawnError });
        return;
      }
      done({ status: "exited", exitCode, signal });
    });
  });

  return {
    output,
    result,
    durationMs: performance.now() - startedAt,
  };
}
