import { stripVTControlCharacters } from "node:util";
import type { TaskEvent } from "../../task/event";
import type { TaskStateSource, TaskStateTree } from "../../task/state";
import type { TaskRenderer, Terminal } from "../core";
import { duration, failureLabel, persistentOutput } from "../output";

/** Stable append-only Renderer for CI, pipes, and redirected output. */
export class PlainTreeRenderer implements TaskRenderer {
  private unsubscribe?: () => void;

  public constructor(private readonly terminal: Terminal) {}

  public attach(source: TaskStateSource): void {
    this.unsubscribe?.();
    this.unsubscribe = source.subscribe((tree, event) =>
      this.render(tree, event),
    );
  }

  public dispose(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private write(data: string): void {
    this.terminal.write(stripVTControlCharacters(data));
  }

  private render(tree: TaskStateTree, event: TaskEvent): void {
    switch (event.type) {
      case "workspace-started":
        return this.write(`● ${event.id}\n\n`);
      case "command-started":
        return this.write(`  ● ${event.id}\n`);
      case "command-output":
        return;
      case "command-finished":
      case "workspace-finished": {
        const node = tree.nodes.get(event.runId);
        const indent = event.type === "command-finished" ? "  " : "";
        if (event.type === "command-finished" && node) {
          for (const line of persistentOutput(node)) this.write(`  ${line}\n`);
          if (node.status === "failed") this.write(`  ${failureLabel(node)}\n`);
        }
        const symbol = node?.status === "succeeded" ? "✓" : "✗";
        this.write(
          `${indent}${symbol} ${event.frame.id}  ${duration(event.frame.durationMs)}\n\n`,
        );
      }
    }
  }
}
