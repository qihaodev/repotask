import { TaskError } from "../errors";
import type { OutputChunk } from "../process/command";
import { frameSucceeded } from "./result";
import type { TaskEvent, TaskRunId } from "./event";
import type { TaskStateNode, TaskStateTree, TaskSubscriber } from "./state";

function reportSubscriberError(event: TaskEvent, error: unknown): void {
  console.error(
    `Task subscriber failed (${event.type}, run ${event.runId}):`,
    error,
  );
}

type NodeFields = Omit<TaskStateNode, "output">;

// Capture a fixed prefix without copying the entire log on every output event.
function withOutput(
  node: NodeFields,
  chunks: readonly OutputChunk[],
): TaskStateNode {
  const length = chunks.length;
  let snapshot: readonly OutputChunk[] | undefined;
  return {
    ...node,
    get output() {
      return (snapshot ??= chunks.slice(0, length));
    },
  };
}

/** Reduces immutable runtime facts into one observable task-state tree. */
export class TaskStore {
  private readonly roots: TaskRunId[] = [];
  private readonly nodes = new Map<TaskRunId, TaskStateNode>();
  private readonly runningCommands = new Map<
    TaskRunId,
    { node: NodeFields; chunks: OutputChunk[] }
  >();
  private readonly subscribers = new Set<TaskSubscriber>();

  public dispatch(event: TaskEvent): void {
    switch (event.type) {
      case "workspace-started":
      case "command-started": {
        const { type, ...fields } = event;
        this.registerNode({
          ...fields,
          type: type === "workspace-started" ? "workspace" : "command",
          status: "running",
          children: [],
        });
        break;
      }
      case "command-output": {
        const command = this.runningCommands.get(event.runId);
        if (!command) throw new TaskError(`No running command: ${event.runId}`);
        command.chunks.push(event.chunk);
        this.nodes.set(event.runId, withOutput(command.node, command.chunks));
        break;
      }
      case "command-finished":
      case "workspace-finished": {
        const node = this.node(event.runId);
        this.nodes.set(event.runId, {
          ...node,
          status: frameSucceeded(event.frame) ? "succeeded" : "failed",
          finishedAt: event.finishedAt,
          durationMs: event.frame.durationMs,
          ...(event.type === "command-finished" && {
            result: event.frame.result,
          }),
        });
        this.runningCommands.delete(event.runId);
        break;
      }
    }

    if (!this.subscribers.size) return;
    const snapshot = this.snapshot();
    for (const subscriber of this.subscribers) {
      try {
        const pending: unknown = subscriber(snapshot, event);
        if (pending instanceof Promise) {
          void pending.catch((error: unknown) =>
            reportSubscriberError(event, error),
          );
        }
      } catch (error) {
        reportSubscriberError(event, error);
      }
    }
  }

  public snapshot(): TaskStateTree {
    return {
      roots: [...this.roots],
      nodes: new Map(this.nodes),
    };
  }

  /** Notifications are synchronous. Listener failures are reported, not propagated or awaited. */
  public subscribe(subscriber: TaskSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => this.subscribers.delete(subscriber);
  }

  private registerNode(node: NodeFields): void {
    const { runId, parentRunId } = node;
    if (this.nodes.has(runId))
      throw new TaskError(`Task run ID repeated: ${runId}`);
    if (parentRunId === undefined) {
      this.roots.push(runId);
    } else {
      const parent = this.node(parentRunId);
      const children = [...parent.children, runId];
      const command = this.runningCommands.get(parentRunId);
      if (command) {
        command.node = { ...command.node, children };
        this.nodes.set(parentRunId, withOutput(command.node, command.chunks));
      } else {
        this.nodes.set(parentRunId, { ...parent, children });
      }
    }
    if (node.type === "command")
      this.runningCommands.set(runId, { node, chunks: [] });
    this.nodes.set(runId, { ...node, output: [] });
  }

  private node(runId: TaskRunId): TaskStateNode {
    const node = this.nodes.get(runId);
    if (!node) throw new TaskError(`Unknown task run ID: ${runId}`);
    return node;
  }
}
