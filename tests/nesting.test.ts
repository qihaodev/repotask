import { once } from "node:events";
import { existsSync } from "node:fs";
import { createConnection } from "node:net";
import { dirname } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { NestedEventClient } from "../src/ipc/client";
import { NestedEventImporter } from "../src/ipc/importer";
import { NestedEventServer } from "../src/ipc/server";
import {
  parseMessage,
  PROTOCOL_VERSION,
  SOCKET_ENV,
  TOKEN_ENV,
} from "../src/ipc/protocol";
import { TaskStore, type WorkspaceFrame } from "../src/index";

const command = { executable: "node", args: ["check.js"], cwd: process.cwd() };
const childCommand = { id: "check", projectName: "web", runId: 1, command };
const childStart = {
  ...childCommand,
  type: "command-started",
  startedAt: 1,
} as const;

it("requires canonical Base64 and mutually exclusive exit codes and signals", () => {
  const message = { version: PROTOCOL_VERSION, type: "event" };
  function parse(event: unknown) {
    return parseMessage(JSON.stringify({ ...message, event }));
  }

  const output = {
    type: "command-output",
    runId: 1,
    sequence: 0,
    stream: "stdout",
    data: "YQ==",
  };
  expect(parse(output)).toMatchObject({ event: output });
  expect(parse({ ...output, data: "YQ" })).toBeUndefined();

  const finished = {
    ...childCommand,
    type: "command-finished",
    durationMs: 1,
    finishedAt: 2,
    result: { status: "exited", exitCode: null, signal: "SIGTERM" },
  };
  expect(parse(finished)).toMatchObject({ event: finished });
  const conflict = { ...finished.result, exitCode: 0 };
  expect(parse({ ...finished, result: conflict })).toBeUndefined();
});

function parentStore() {
  const store = new TaskStore();
  store.dispatch({
    type: "command-started",
    id: "outer",
    projectName: "app",
    runId: 1,
    command,
    startedAt: 0,
  });
  return store;
}

async function listen() {
  const store = parentStore();
  const server = new NestedEventServer(store);
  await server.start();
  onTestFinished(() => server.dispose());
  const env = server.environment(1);
  return { store, server, path: env[SOCKET_ENV], token: env[TOKEN_ENV] };
}

it("drains nested events into the correct parent before releasing the socket directory", async () => {
  const { store, server, path, token } = await listen();
  vi.stubEnv(SOCKET_ENV, path).stubEnv(TOKEN_ENV, token);
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  const client = await NestedEventClient.connectFromEnvironment();
  if (!client) throw new Error("Expected nested client");
  const source = new TaskStore();
  client.attach(source);
  source.dispatch(childStart);
  source.dispatch({
    type: "command-finished",
    runId: 1,
    finishedAt: 3,
    frame: {
      type: "command",
      id: "check",
      projectName: "web",
      command,
      output: [],
      result: { status: "exited", exitCode: 0, signal: null },
      durationMs: 2,
    },
  });
  await client.dispose();
  const { nodes } = store.snapshot();
  const children = nodes.get(1)?.children;
  expect(children?.map((id) => nodes.get(id))).toMatchObject([
    {
      id: "check",
      parentRunId: 1,
      status: "succeeded",
      result: { exitCode: 0 },
    },
  ]);
  await server.dispose();
  expect(existsSync(dirname(path))).toBe(false);
});

it("keeps the package parent when relaying a nested workspace and its commands", async () => {
  const { store, path, token } = await listen();
  vi.stubEnv(SOCKET_ENV, path).stubEnv(TOKEN_ENV, token);
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  const client = await NestedEventClient.connectFromEnvironment();
  if (!client) throw new Error("Expected nested client");
  const source = new TaskStore();
  client.attach(source);
  source.dispatch(childStart);
  const workspace = { id: "workspace:build", script: "build", runId: -1 };
  source.dispatch({
    ...workspace,
    type: "workspace-started",
    parentRunId: 1,
    packageCount: 1,
    startedAt: 2,
  });
  source.dispatch({ ...childStart, id: "build", runId: -2, parentRunId: -1 });
  source.dispatch({
    ...childStart,
    id: "typecheck",
    runId: -3,
    parentRunId: -2,
  });
  const frame = {
    type: "command",
    projectName: "web",
    command,
    output: [],
    result: { status: "exited", exitCode: 0, signal: null },
    durationMs: 1,
  } as const;
  const build = { ...frame, id: "build" };
  source.dispatch({
    type: "command-finished",
    runId: -3,
    finishedAt: 3,
    frame: { ...frame, id: "typecheck" },
  });
  source.dispatch({
    type: "command-finished",
    runId: -2,
    finishedAt: 4,
    frame: build,
  });
  source.dispatch({
    type: "workspace-finished",
    runId: -1,
    finishedAt: 5,
    frame: {
      type: "workspace",
      id: workspace.id,
      script: workspace.script,
      packages: [build],
      durationMs: 3,
    },
  });
  source.dispatch({
    type: "command-finished",
    runId: 1,
    finishedAt: 6,
    frame: { ...frame, id: "check" },
  });
  await client.dispose();
  const { nodes } = store.snapshot();
  let parent = nodes.get(1);
  for (const id of ["check", "workspace:build", "build", "typecheck"]) {
    expect(parent?.children).toHaveLength(1);
    parent = nodes.get(parent!.children[0]);
    expect(parent).toMatchObject({ id, status: "succeeded" });
  }
});

async function sendUnfinishedTask(path: string, token: string) {
  const socket = createConnection(path);
  onTestFinished(() => {
    socket.destroy();
  });
  const reported = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => {
    reported.mockRestore();
  });
  await once(socket, "connect");
  const messages = [
    { version: PROTOCOL_VERSION, type: "hello", token },
    { version: PROTOCOL_VERSION, type: "event", event: childStart },
  ];
  let reply = "";
  socket.setEncoding("utf8").on("data", (data: string) => {
    reply += data;
  });
  const closed = once(socket, "close");
  socket.end(
    messages.map((message) => JSON.stringify(message) + "\n").join(""),
  );
  await closed;
  expect(reply).toBe("");
}

it("does not import events from an unauthenticated connection", async () => {
  const { store, path } = await listen();
  await sendUnfinishedTask(path, "invalid");
  expect(store.snapshot().nodes.size).toBe(1);
});

it("neither acknowledges an unfinished stream nor fabricates a child result", async () => {
  const { store, path, token } = await listen();
  await sendUnfinishedTask(path, token);
  const { nodes } = store.snapshot();
  const child = [...nodes.values()].find((node) => node.id === "check");
  expect(child).toMatchObject({ parentRunId: 1, status: "running" });
  expect(child?.result).toBeUndefined();
});

it("rejects incomplete or contradictory summaries and preserves the nested command failure", () => {
  const store = parentStore();
  const completed: WorkspaceFrame[] = [];
  store.subscribe((_, event) => {
    if (event.type === "workspace-finished") completed.push(event.frame);
  });
  let nextId = -1;
  const importer = new NestedEventImporter(store, 1, () => nextId--);
  const workspace = { id: "workspace:check", script: "check", runId: 1 };
  const child = { id: "web check", projectName: "web", runId: 2, command };
  const summary = {
    ...workspace,
    type: "workspace-finished",
    finishedAt: 10,
    durationMs: 10,
    succeeded: false,
  } as const;
  importer.importEvent({
    ...workspace,
    type: "workspace-started",
    packageCount: 1,
    startedAt: 0,
  });
  importer.importEvent({
    ...child,
    type: "command-started",
    parentRunId: workspace.runId,
    startedAt: 1,
  });
  expect(importer.importEvent(summary)).toBe(false);
  importer.importEvent({
    ...child,
    type: "command-finished",
    finishedAt: 9,
    durationMs: 8,
    result: { status: "exited", exitCode: 7, signal: null },
  });
  expect(importer.importEvent({ ...summary, succeeded: true })).toBe(false);
  expect(completed).toHaveLength(0);
  expect(importer.importEvent(summary)).toBe(true);
  expect(completed).toMatchObject([
    { packages: [{ command, durationMs: 8, result: { exitCode: 7 } }] },
  ]);
});
