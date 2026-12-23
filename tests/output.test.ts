import { stripVTControlCharacters } from "node:util";
import stringWidth from "string-width";
import { expect, it } from "vitest";
import type { OutputChunk } from "../src/process/command";
import { outputLines } from "../src/rendering/output";
import { TreeView } from "../src/rendering/renderers/tree/view";
import type { TaskStateNode } from "../src/task/state";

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

it("fits styled child output to the tree without allowing it to clear the dashboard", () => {
  const node: TaskStateNode = {
    runId: 1,
    id: "check",
    type: "command",
    status: "running",
    startedAt: 0,
    children: [],
    output: [
      {
        sequence: 0,
        stream: "stdout",
        data: Buffer.from("\u001b[2J\u001b[31m你\t好世界abc\u001b[0m"),
      },
    ],
  };
  const tree = { roots: [1], nodes: new Map([[1, node]]) };
  const columns = 17;
  const view = new TreeView(columns, 3, 24);
  const live = view.renderDashboard(tree, 0);
  const completed = view.renderStandaloneCommand(tree, {
    ...node,
    status: "succeeded",
  });
  for (const text of [live, completed]) {
    expect(text).not.toContain("\u001b[2J");
    expect(text).toContain("\u001b[31m");
    for (const row of text.split("\n")) {
      if (row.includes("你")) expect(stringWidth(row)).toBeLessThan(columns);
    }
  }
  expect(stripVTControlCharacters(live)).toMatch(/你 +…$/mu);
  expect(stripVTControlCharacters(completed)).toMatch(/你 {6}好\n.*世界abc$/mu);
});
