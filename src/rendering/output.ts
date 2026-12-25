import { stripVTControlCharacters } from "node:util";
import type { OutputChunk } from "../process/command";
import type { TaskStateNode } from "../task/state";

export function failureLabel({ result }: TaskStateNode): string {
  if (!result) return "Failed";
  if (result.status === "spawn-error")
    return `Failed to start: ${stripVTControlCharacters(result.error.message)}`;
  if (result.signal) return `Terminated by ${result.signal}`;
  return `Exited with code ${result.exitCode ?? "unknown"}`;
}

export function duration(durationMs: number): string {
  return durationMs < 1000
    ? `${Math.round(durationMs)}ms`
    : `${(durationMs / 1000).toFixed(1)}s`;
}

/** A character becomes visible when its own pipe supplies the final byte. */
export function outputLines(
  output: readonly OutputChunk[],
  phase: "live" | "finished" = "finished",
): readonly string[] {
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  let text = "";
  for (const chunk of output.toSorted(
    (left, right) => left.sequence - right.sequence,
  )) {
    text += decoders[chunk.stream].decode(chunk.data, { stream: true });
  }
  if (phase === "finished") {
    text += decoders.stdout.decode() + decoders.stderr.decode();
  }
  const lines = text
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

export function persistentOutput(node: TaskStateNode): readonly string[] {
  const lines = outputLines(node.output);
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first < 0) return [];
  return lines.slice(
    first,
    lines.findLastIndex((line) => line.trim() !== "") + 1,
  );
}

const ESCAPE = "\u001B";
const BELL = "\u0007";
const CONTROL_SEQUENCE = new RegExp(
  `${ESCAPE}\\][^${BELL}${ESCAPE}]*(?:${BELL}|${ESCAPE}\\\\)|${ESCAPE}\\[[0-?]*[ -/]*[@-~]|${ESCAPE}[@-_]|[\\x00-\\x08\\x0b-\\x1f\\x7f-\\x9f]`,
  "gu",
);
const SGR = new RegExp(`^${ESCAPE}\\[[0-9;]*m$`, "u");
const LINK = new RegExp(
  `^${ESCAPE}\\]8;[^;]*;([^${BELL}${ESCAPE}]*)(?:${BELL}|${ESCAPE}\\\\)$`,
  "u",
);

/** Child output may style text and links, but must not control the dashboard or the next row. */
export function safeOutputLine(value: string): string {
  let hasStyle = false;
  let linked = false;
  const text = value.replace(CONTROL_SEQUENCE, (sequence) => {
    if (SGR.test(sequence)) {
      hasStyle = true;
      return sequence;
    }
    const link = LINK.exec(sequence);
    if (!link) return "";
    linked = Boolean(link[1]);
    return sequence;
  });
  return (
    text +
    (linked ? `${ESCAPE}]8;;${BELL}` : "") +
    (hasStyle ? `${ESCAPE}[0m` : "")
  );
}
