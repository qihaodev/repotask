import { constants } from "node:os";
import * as v from "valibot";
import type { CommandSpec, ProcessResult } from "../process/command";
import type { TaskEvent } from "../task/event";
import { frameSucceeded } from "../task/result";

export const SOCKET_ENV = "MONO_TASK_EVENT_SOCKET";
export const TOKEN_ENV = "MONO_TASK_EVENT_TOKEN";
export const PROTOCOL_VERSION = 1;

const integer = v.pipe(v.number(), v.safeInteger());
const count = v.pipe(integer, v.minValue(0));
const time = v.pipe(v.number(), v.finite(), v.minValue(0));
const strings = v.array(v.string());
// Environment keys are arbitrary, including names filtered out by record schemas.
const environment = v.custom<NonNullable<CommandSpec["env"]>>(
  (value) =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    v.is(strings, Object.values(value)),
);
const command = v.object({
  executable: v.string(),
  cwd: v.string(),
  args: v.pipe(strings, v.readonly()),
  env: v.optional(environment),
});
const signalSchema = v.custom<NodeJS.Signals>(
  (value) =>
    typeof value === "string" && Object.hasOwn(constants.signals, value),
);
const resultSchema = v.variant("status", [
  v.object({ status: v.literal("spawn-error"), message: v.string() }),
  v.pipe(
    v.object({
      status: v.literal("exited"),
      exitCode: v.nullable(integer),
      signal: v.nullable(signalSchema),
    }),
    v.check(
      ({ exitCode, signal }) => (exitCode === null) !== (signal === null),
    ),
  ),
]);

const workspace = { runId: integer, id: v.string(), script: v.string() };
const commandFields = {
  runId: integer,
  id: v.string(),
  projectName: v.string(),
  command,
};
const eventSchema = v.variant("type", [
  v.object({
    type: v.literal("workspace-started"),
    ...workspace,
    parentRunId: v.optional(integer),
    packageCount: count,
    startedAt: time,
  }),
  v.object({
    type: v.literal("command-started"),
    ...commandFields,
    parentRunId: v.optional(integer),
    startedAt: time,
  }),
  v.object({
    type: v.literal("command-output"),
    runId: integer,
    sequence: count,
    stream: v.picklist(["stdout", "stderr"]),
    data: v.pipe(
      v.string(),
      v.check(
        (data) => Buffer.from(data, "base64").toString("base64") === data,
      ),
    ),
  }),
  v.object({
    type: v.literal("command-finished"),
    ...commandFields,
    result: resultSchema,
    durationMs: time,
    finishedAt: time,
  }),
  v.object({
    type: v.literal("workspace-finished"),
    ...workspace,
    succeeded: v.boolean(),
    durationMs: time,
    finishedAt: time,
  }),
]);

const version = v.literal(PROTOCOL_VERSION);
const messageSchema = v.variant("type", [
  v.object({ version, type: v.literal("hello"), token: v.string() }),
  v.object({ version, type: v.literal("event"), event: eventSchema }),
]);

type WireResult = Readonly<v.InferOutput<typeof resultSchema>>;
export type WireEvent = Readonly<v.InferOutput<typeof eventSchema>>;
export type WireMessage = Readonly<v.InferOutput<typeof messageSchema>>;

export function parseMessage(line: string): WireMessage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  const parsed = v.safeParse(messageSchema, value, { abortEarly: true });
  return parsed.success ? parsed.output : undefined;
}

function encodeResult(result: ProcessResult): WireResult {
  return result.status === "spawn-error"
    ? { status: "spawn-error", message: result.error.message }
    : result;
}

export function decodeResult(result: WireResult): ProcessResult {
  return result.status === "spawn-error"
    ? { status: "spawn-error", error: new Error(result.message) }
    : result;
}

export function encodeEvent(event: TaskEvent): WireEvent {
  switch (event.type) {
    case "workspace-started":
    case "command-started":
      return event;
    case "command-output":
      return {
        type: event.type,
        runId: event.runId,
        sequence: event.chunk.sequence,
        stream: event.chunk.stream,
        data: Buffer.from(event.chunk.data).toString("base64"),
      };
    case "command-finished":
      return {
        type: event.type,
        runId: event.runId,
        id: event.frame.id,
        projectName: event.frame.projectName,
        command: event.frame.command,
        result: encodeResult(event.frame.result),
        durationMs: event.frame.durationMs,
        finishedAt: event.finishedAt,
      };
    case "workspace-finished":
      return {
        type: event.type,
        runId: event.runId,
        id: event.frame.id,
        script: event.frame.script,
        durationMs: event.frame.durationMs,
        succeeded: frameSucceeded(event.frame),
        finishedAt: event.finishedAt,
      };
  }
}
