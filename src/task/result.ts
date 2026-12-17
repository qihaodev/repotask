import type { CommandFrame, TaskFrame } from "./frame";

export function commandSucceeded(frame: CommandFrame): boolean {
  return frame.result.status === "exited" && frame.result.exitCode === 0;
}

export function frameSucceeded(frame: TaskFrame): boolean {
  return frame.type === "command"
    ? commandSucceeded(frame)
    : frame.packages.every(commandSucceeded);
}
