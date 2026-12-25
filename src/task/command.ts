import type { CommandSpec, OutputChunk } from "../process/command";
import { executeProcess } from "../process/execute";
import type { CommandFrame } from "./frame";

export async function executeCommand(
  id: string,
  projectName: string,
  command: CommandSpec,
  observeOutput?: (chunk: OutputChunk) => void,
): Promise<CommandFrame> {
  const execution = await executeProcess(command, observeOutput);
  return { type: "command", id, projectName, command, ...execution };
}
