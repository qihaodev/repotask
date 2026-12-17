import { expect, it } from "vitest";
import type { OutputChunk } from "../src/process/command";
import { outputLines } from "../src/rendering/output";

it("decodes each pipe independently and displays characters as they become complete", () => {
  const bytes = Buffer.from("中");
  const chunks: OutputChunk[] = [
    { sequence: 0, stream: "stdout", data: bytes.subarray(0, 1) },
    { sequence: 1, stream: "stderr", data: Buffer.from("!") },
  ];
  expect(outputLines(chunks, "live")).toEqual(["!"]);
  expect(outputLines(chunks, "finished")).toEqual(["!�"]);

  chunks.push({ sequence: 2, stream: "stdout", data: bytes.subarray(1) });
  expect(outputLines(chunks)).toEqual(["!中"]);
});
