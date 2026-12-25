import { isDeepStrictEqual } from "node:util";
import type { TaskStore } from "../task/store";
import type { TaskRunId } from "../task/event";
import type { CommandFrame, WorkspaceFrame } from "../task/frame";
import type { TaskStateTree } from "../task/state";
import { frameSucceeded } from "../task/result";
import { decodeResult, type WireEvent } from "./protocol";
/** Children are attached in discovery order, not process completion order. */
function workspacePackages(
  tree: TaskStateTree,
  runId: TaskRunId,
): CommandFrame[] | undefined {
  const workspace = tree.nodes.get(runId);
  if (
    workspace?.type !== "workspace" ||
    workspace.children.length !== workspace.packageCount
  )
    return undefined;
  const packages: CommandFrame[] = [];
  for (const id of workspace.children) {
    const node = tree.nodes.get(id);
    if (
      node?.type !== "command" ||
      !node.command ||
      node.projectName === undefined ||
      !node.result ||
      node.durationMs === undefined
    )
      return undefined;
    packages.push({
      type: "command",
      id: node.id,
      projectName: node.projectName,
      command: node.command,
      output: node.output,
      result: node.result,
      durationMs: node.durationMs,
    });
  }
  return packages;
}

export class NestedEventImporter {
  private readonly runIds = new Map<number, TaskRunId>();
  private readonly nextSequence = new Map<TaskRunId, number>();

  public constructor(
    private readonly store: TaskStore,
    private readonly parentRunId: TaskRunId,
    private readonly allocateRunId: () => TaskRunId,
  ) {}

  public isComplete(): boolean {
    const nodes = this.store.snapshot().nodes;
    return [...this.runIds.values()].every(
      (id) => nodes.get(id)?.status !== "running",
    );
  }

  public importEvent(event: WireEvent): boolean {
    const runIds = this.runIds;
    let parentRunId = this.parentRunId;
    let importedRunId = runIds.get(event.runId);
    if (
      event.type === "workspace-started" ||
      event.type === "command-started"
    ) {
      if (importedRunId !== undefined) return false;
      const remoteParent =
        event.type === "command-started" ? event.parentRunId : undefined;
      const parentId =
        remoteParent === undefined ? parentRunId : runIds.get(remoteParent);
      if (parentId === undefined) return false;
      const parent = this.store.snapshot().nodes.get(parentId);
      if (
        parent?.status !== "running" ||
        parent.type !== (remoteParent === undefined ? "command" : "workspace")
      )
        return false;
      if (
        parent.packageCount !== undefined &&
        parent.children.length >= parent.packageCount
      )
        return false;
      parentRunId = parentId;
      importedRunId = this.allocateRunId();
      runIds.set(event.runId, importedRunId);
    }
    if (importedRunId === undefined) return false;
    switch (event.type) {
      case "workspace-started":
        this.store.dispatch({ ...event, runId: importedRunId, parentRunId });
        break;
      case "command-started":
        this.nextSequence.set(importedRunId, 0);
        this.store.dispatch({
          ...event,
          runId: importedRunId,
          parentRunId,
        });
        break;
      case "command-output": {
        if (event.sequence !== this.nextSequence.get(importedRunId))
          return false;
        this.nextSequence.set(importedRunId, event.sequence + 1);
        this.store.dispatch({
          type: event.type,
          runId: importedRunId,
          chunk: {
            sequence: event.sequence,
            stream: event.stream,
            data: Buffer.from(event.data, "base64"),
          },
        });
        break;
      }
      case "command-finished": {
        const node = this.store.snapshot().nodes.get(importedRunId);
        if (
          node?.type !== "command" ||
          node.status !== "running" ||
          node.id !== event.id ||
          node.projectName !== event.projectName ||
          !isDeepStrictEqual(node.command, event.command)
        )
          return false;
        this.nextSequence.delete(importedRunId);
        this.store.dispatch({
          type: event.type,
          runId: importedRunId,
          frame: {
            type: "command",
            id: event.id,
            projectName: event.projectName,
            command: event.command,
            output: node.output,
            result: decodeResult(event.result),
            durationMs: event.durationMs,
          },
          finishedAt: event.finishedAt,
        });
        break;
      }
      case "workspace-finished": {
        const tree = this.store.snapshot();
        const node = tree.nodes.get(importedRunId);
        if (
          node?.status !== "running" ||
          node.id !== event.id ||
          node.script !== event.script
        )
          return false;
        const packages = workspacePackages(tree, importedRunId);
        if (!packages) return false;
        const frame: WorkspaceFrame = {
          type: "workspace",
          id: event.id,
          script: event.script,
          packages,
          durationMs: event.durationMs,
        };
        // Never acknowledge a summary that contradicts the imported commands.
        if (frameSucceeded(frame) !== event.succeeded) return false;
        this.store.dispatch({
          type: event.type,
          runId: importedRunId,
          frame,
          finishedAt: event.finishedAt,
        });
        break;
      }
    }
    return true;
  }
}
