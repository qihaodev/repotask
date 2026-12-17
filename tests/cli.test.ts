import { expect, it } from "vitest";
import { parseArguments } from "../cli/arguments";

it("preserves an appended command as opaque executable arguments", () => {
  expect(
    parseArguments([
      "exec",
      "--name=literal",
      "base",
      "--",
      "node",
      "-e",
      "",
      "$HOME",
      "a;b",
    ]),
  ).toMatchObject({
    taskIds: ["base"],
    command: {
      id: "literal",
      command: { executable: "node", args: ["-e", "", "$HOME", "a;b"] },
    },
  });
});

it("forwards workspace script arguments including the separator", () => {
  expect(parseArguments(["workspace", "check", "--", "value"])).toEqual({
    workspace: { script: "check", arguments: ["--", "value"] },
  });
});

it("rejects unknown options and missing executables", () => {
  expect(() => parseArguments(["exec", "--unknown"])).toThrow(/Unknown option/);
  expect(() => parseArguments(["exec", "--", ""])).toThrow(/executable/);
});
