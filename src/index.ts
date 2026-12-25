import { executeCommand } from "./task/command";
import {
  TaskRunner as Runner,
  type ExecuteCommand,
  type NestedEnvironment,
} from "./task/runner";
import type { TaskStore } from "./task/store";

export * from "./errors";
export * from "./project/context";
export * from "./project/discovery";
export * from "./process/command";
export * from "./task/definition";
export * from "./task/config";
export * from "./task/registry";
export * from "./task/command";
export * from "./task/frame";
export { commandSucceeded } from "./task/result";
export * from "./task/event";
export * from "./task/state";
export * from "./task/store";
export * from "./rendering";

/** Public entry point with the default process executor. */
export class TaskRunner extends Runner {
  public constructor(
    store: TaskStore,
    execute: ExecuteCommand = executeCommand,
    nestedEnvironment?: NestedEnvironment,
  ) {
    super(store, { execute, nestedEnvironment });
  }
}
