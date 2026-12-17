import { constants } from "node:os";
import type { OutputChunk, ProcessResult } from "../process/command";
import type { TaskEvent } from "../task/event";
import type { CommandFrame } from "../task/frame";
import { frameSucceeded } from "../task/result";

export const SOCKET_ENV = "MONO_TASK_EVENT_SOCKET";
export const TOKEN_ENV = "MONO_TASK_EVENT_TOKEN";
export const PROTOCOL_VERSION = 1;

type WireResult =
  | {
      readonly status: "exited";
      readonly exitCode: number | null;
      readonly signal: NodeJS.Signals | null;
    }
  | { readonly status: "spawn-error"; readonly message: string };

export type WireEvent =
  | {
      readonly type: "workspace-started";
      readonly runId: number;
      readonly id: string;
      readonly script: string;
      readonly packageCount: number;
      readonly startedAt: number;
    }
  | {
      readonly type: "command-started";
      readonly runId: number;
      readonly parentRunId?: number;
      readonly id: string;
      readonly projectName: string;
      readonly command: CommandFrame["command"];
      readonly startedAt: number;
    }
  | {
      readonly type: "command-output";
      readonly runId: number;
      readonly sequence: number;
      readonly stream: OutputChunk["stream"];
      readonly data: string;
    }
  | {
      readonly type: "command-finished";
      readonly runId: number;
      readonly id: string;
      readonly projectName: string;
      readonly command: CommandFrame["command"];
      readonly result: WireResult;
      readonly durationMs: number;
      readonly finishedAt: number;
    }
  | {
      readonly type: "workspace-finished";
      readonly runId: number;
      readonly id: string;
      readonly script: string;
      readonly durationMs: number;
      readonly succeeded: boolean;
      readonly finishedAt: number;
    };

export type WireMessage =
  | { readonly version: 1; readonly type: "hello"; readonly token: string }
  | { readonly version: 1; readonly type: "event"; readonly event: WireEvent };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonnegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function validCommand(value: unknown): boolean {
  return (
    record(value) &&
    typeof value.executable === "string" &&
    typeof value.cwd === "string" &&
    Array.isArray(value.args) &&
    value.args.every((arg: unknown) => typeof arg === "string") &&
    (value.env === undefined ||
      (record(value.env) &&
        Object.values(value.env).every((item) => typeof item === "string")))
  );
}

function validResult(value: unknown): boolean {
  if (!record(value)) return false;
  if (value.status === "spawn-error") return typeof value.message === "string";
  if (value.status !== "exited") return false;
  return value.signal === null
    ? Number.isSafeInteger(value.exitCode)
    : value.exitCode === null &&
        typeof value.signal === "string" &&
        Object.hasOwn(constants.signals, value.signal);
}

function validEvent(event: unknown): event is WireEvent {
  if (!record(event) || !Number.isSafeInteger(event.runId)) return false;
  if (event.type === "command-output") {
    return (
      nonnegative(event.sequence) &&
      Number.isSafeInteger(event.sequence) &&
      (event.stream === "stdout" || event.stream === "stderr") &&
      typeof event.data === "string" &&
      Buffer.from(event.data, "base64").toString("base64") === event.data
    );
  }
  if (typeof event.id !== "string") return false;
  switch (event.type) {
    case "workspace-started":
      return (
        nonnegative(event.startedAt) &&
        typeof event.script === "string" &&
        nonnegative(event.packageCount) &&
        Number.isSafeInteger(event.packageCount)
      );
    case "command-started":
      return (
        nonnegative(event.startedAt) &&
        typeof event.projectName === "string" &&
        validCommand(event.command) &&
        (event.parentRunId === undefined ||
          Number.isSafeInteger(event.parentRunId))
      );
    case "command-finished":
      return (
        nonnegative(event.finishedAt) &&
        nonnegative(event.durationMs) &&
        typeof event.projectName === "string" &&
        validCommand(event.command) &&
        validResult(event.result)
      );
    case "workspace-finished":
      return (
        nonnegative(event.finishedAt) &&
        nonnegative(event.durationMs) &&
        typeof event.script === "string" &&
        typeof event.succeeded === "boolean"
      );
    default:
      return false;
  }
}

export function parseMessage(line: string): WireMessage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!record(value) || value.version !== PROTOCOL_VERSION) return undefined;
  if (value.type === "hello" && typeof value.token === "string")
    return { version: value.version, type: value.type, token: value.token };
  if (value.type === "event" && validEvent(value.event))
    return { version: value.version, type: value.type, event: value.event };
  return undefined;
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
