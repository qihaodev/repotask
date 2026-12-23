import { stripVTControlCharacters, styleText } from "node:util";
import cliTruncate from "cli-truncate";
import stringWidth from "string-width";
import wrapAnsi from "wrap-ansi";
import type { TaskStateNode, TaskStateTree } from "../../../task/state";
import {
  duration,
  outputLines,
  persistentOutput,
  safeOutputLine,
} from "../../output";

type Style = Parameters<typeof styleText>[0];
const PACKAGE_STYLES = [
  "cyan",
  "magenta",
  "yellow",
  "blue",
  "green",
] satisfies readonly Style[];
const RUNNING_FRAMES = ["Running   ", "Running.  ", "Running.. ", "Running..."];
const WRAP_OPTIONS = { hard: true, trim: false, wordWrap: false };

function styled(value: string, style: Style): string {
  return styleText(style, value, { stream: process.stderr });
}

function track(style: Style = "gray"): string {
  return styled("│", style);
}

function endBranch(style: Style = "gray"): string {
  return `${styled("└─", style)} `;
}

function label(name: string, style: Style): string {
  return styled(`[${stripVTControlCharacters(name)}]`, style);
}

function childrenOf(tree: TaskStateTree, node: TaskStateNode): TaskStateNode[] {
  return node.children
    .map((id) => tree.nodes.get(id))
    .filter((child) => child !== undefined);
}

function packageStyle(tree: TaskStateTree, node: TaskStateNode): Style {
  const parent =
    node.parentRunId === undefined
      ? undefined
      : tree.nodes.get(node.parentRunId);
  const index = parent?.children.indexOf(node.runId) ?? 0;
  return PACKAGE_STYLES[index % PACKAGE_STYLES.length]!;
}

function failureLabel({ result }: TaskStateNode): string {
  if (!result) return "Failed";
  if (result.status === "spawn-error")
    return `Failed to start: ${stripVTControlCharacters(result.error.message)}`;
  if (result.signal) return `Terminated by ${result.signal}`;
  return `Exited with code ${result.exitCode ?? "unknown"}`;
}

function commandResult(
  node: TaskStateNode,
  elapsed = node.durationMs ?? 0,
): string {
  return node.status === "succeeded"
    ? styled(`Done in ${duration(elapsed)}`, "green")
    : styled(`${failureLabel(node)} after ${duration(elapsed)}`, "red");
}

function wrapText(text: string, width: number): string[] {
  if (
    !text.includes("\t") &&
    !text.includes("\n") &&
    stringWidth(text) <= width
  )
    return [text];
  return wrapAnsi(text, width, WRAP_OPTIONS).split("\n");
}

export type LiveOutputCache = WeakMap<
  TaskStateNode,
  { visibleLines: readonly string[]; hiddenLineCount: number }
>;

/** Text layout for the built-in interactive tree Renderer. */
export class TreeView {
  private readonly root = `${track()}  `;

  public constructor(
    private readonly columns: number,
    private readonly liveOutputLines: number,
    private readonly dashboardLines: number,
    private readonly liveOutput: LiveOutputCache = new WeakMap(),
  ) {}

  private contentWidth(prefix: string): number {
    // Reserve the final column to avoid triggering terminal auto-wrap.
    return Math.max(1, this.columns - stringWidth(prefix) - 1);
  }

  public renderWorkspaceStart(id: string): string {
    return `${label(id, "blue")}\n${track()}\n`;
  }

  public renderDashboard(
    tree: TaskStateTree,
    animationFrame: number,
    standaloneActive = false,
  ): string {
    const lines: string[] = [];
    const frame = styled(
      RUNNING_FRAMES[animationFrame % RUNNING_FRAMES.length]!,
      "gray",
    );
    for (const rootId of tree.roots) {
      const root = tree.nodes.get(rootId);
      if (root?.status !== "running") continue;
      if (root.type === "command") {
        this.renderRunningCommand(lines, tree, root, frame);
        continue;
      }
      const children = childrenOf(tree, root);
      const running = children.filter((node) => node.status === "running");
      for (const child of running) {
        this.renderRunningCommand(lines, tree, child, frame);
        lines.push(track());
      }
      const completed = children.length - running.length;
      const total = root.packageCount ?? children.length;
      lines.push(
        endBranch() +
          styled(`${completed} of ${total} packages completed`, "gray"),
      );
    }
    if (standaloneActive) lines.push(endBranch() + frame);
    if (lines.length <= this.dashboardLines)
      return lines.length ? `${lines.join("\n")}\n` : "";
    if (this.dashboardLines <= 1) return `${lines.at(-1)}\n`;
    const visible = lines.slice(-(this.dashboardLines - 1));
    const hidden = lines.length - visible.length;
    return `${styled(`… ${hidden} earlier dashboard lines`, "gray")}\n${visible.join("\n")}\n`;
  }

  private renderRunningCommand(
    lines: string[],
    tree: TaskStateTree,
    node: TaskStateNode,
    frame: string,
  ): void {
    const style = packageStyle(tree, node);
    const standalone = node.parentRunId === undefined;
    const names = [standalone ? node.id : (node.projectName ?? node.id)];
    let current = node;
    while (current.children.length) {
      const children = childrenOf(tree, current);
      const next =
        children.find((child) => child.status === "running") ?? children.at(-1);
      if (!next) break;
      names.push(next.id);
      current = next;
    }
    const path = names
      .map((name) => label(name, style))
      .join(styled(" › ", standalone ? style : "gray"));
    lines.push(this.root + cliTruncate(path, this.contentWidth(this.root)));
    this.renderLiveOutput(lines, current, `${this.root}${track(style)}  `);
    lines.push(this.root + endBranch(style) + frame);
  }

  private renderLiveOutput(
    lines: string[],
    node: TaskStateNode,
    prefix: string,
  ): void {
    // Nodes are replaced on output. Cache the unwrapped tail so resizing stays live.
    let tail = this.liveOutput.get(node);
    if (!tail) {
      const allLines = outputLines(
        node.output,
        node.status === "running" ? "live" : "finished",
      ).filter((line) => line.trim() !== "");
      const visibleLines = allLines.slice(-this.liveOutputLines).map((line) => {
        const text = safeOutputLine(line);
        // Expand tabs at the same stops as completed output, before truncating.
        return text.includes("\t")
          ? wrapAnsi(text, Infinity, WRAP_OPTIONS)
          : text;
      });
      tail = {
        visibleLines,
        hiddenLineCount: allLines.length - visibleLines.length,
      };
      this.liveOutput.set(node, tail);
    }
    const { visibleLines, hiddenLineCount } = tail;
    if (hiddenLineCount > 0)
      lines.push(prefix + styled(`… ${hiddenLineCount} earlier lines`, "gray"));
    const width = this.contentWidth(prefix);
    for (const line of visibleLines)
      lines.push(prefix + cliTruncate(line, width));
  }

  public renderCompletedCommand(
    tree: TaskStateTree,
    node: TaskStateNode,
  ): string {
    const style = packageStyle(tree, node);
    const lines = [this.root + label(node.projectName ?? node.id, style)];
    const branch = this.root + track(style);
    if (node.children.length) {
      for (const child of childrenOf(tree, node)) {
        this.renderNested(lines, tree, child, `${branch}  `, style);
      }
    } else {
      this.renderOutput(lines, persistentOutput(node), branch);
    }
    this.renderFooter(lines, node, this.root, style);
    lines.push(track());
    return `${lines.join("\n")}\n`;
  }

  public renderWorkspaceResult(
    tree: TaskStateTree,
    workspace: TaskStateNode,
  ): string {
    const children = childrenOf(tree, workspace);
    const failures = children.filter((node) => node.status === "failed").length;
    const passed = children.filter(
      (node) => node.status === "succeeded",
    ).length;
    const succeeded = workspace.status === "succeeded";
    const elapsed = duration(workspace.durationMs ?? 0);
    const result = succeeded
      ? `${passed} ${passed === 1 ? "package" : "packages"} passed in ${elapsed}`
      : `${failures} ${failures === 1 ? "package" : "packages"} failed, ${passed} passed in ${elapsed}`;
    return `${endBranch()}${styled(result, succeeded ? "green" : "red")}\n`;
  }

  private renderOutput(
    lines: string[],
    output: readonly string[],
    branch: string,
  ): void {
    const prefix = `${branch}  `;
    const width = this.contentWidth(prefix);
    for (const line of output) {
      if (!line) {
        lines.push(branch);
        continue;
      }
      for (const row of wrapText(safeOutputLine(line), width))
        lines.push(prefix + row);
    }
  }

  private renderFooter(
    lines: string[],
    node: TaskStateNode,
    prefix: string,
    style: Style,
  ): void {
    const first = prefix + endBranch(style);
    const rows = wrapText(commandResult(node), this.contentWidth(first));
    for (const [index, row] of rows.entries())
      lines.push((index === 0 ? first : `${prefix}   `) + row);
  }

  private renderNested(
    lines: string[],
    tree: TaskStateTree,
    node: TaskStateNode,
    prefix: string,
    style: Style,
  ): void {
    const output = persistentOutput(node);
    const identity = label(node.id, style);
    if (!node.children.length && !output.length) {
      const [first, ...rest] = wrapText(
        `${identity}  ${commandResult(node)}`,
        this.contentWidth(prefix),
      );
      lines.push(prefix + first);
      if (rest.length) {
        // Only inline results have a narrower continuation column.
        const indent = `${prefix}  `;
        for (const row of wrapText(rest.join(""), this.contentWidth(indent)))
          lines.push(indent + row);
      }
      return;
    }
    lines.push(prefix + identity);
    const branchStyle = node.parentRunId === undefined ? style : "gray";
    const branch = prefix + track(branchStyle);
    this.renderOutput(lines, output, branch);
    for (const child of childrenOf(tree, node)) {
      this.renderNested(lines, tree, child, `${branch}  `, style);
    }
    this.renderFooter(lines, node, prefix, branchStyle);
  }

  public renderStandaloneStart(node: TaskStateNode): string {
    return `${label(node.projectName ?? node.id, PACKAGE_STYLES[0]!)}\n`;
  }

  public renderStandaloneCommand(
    tree: TaskStateTree,
    node: TaskStateNode,
  ): string {
    const lines: string[] = [];
    this.renderNested(lines, tree, node, this.root, PACKAGE_STYLES[0]!);
    return `${lines.join("\n")}\n`;
  }

  public renderStandaloneResult(nodes: readonly TaskStateNode[]): string {
    const first = nodes[0];
    const last = nodes.at(-1);
    if (!first || !last) return "";
    const failed = nodes.find((node) => node.status === "failed");
    const elapsed = (last.finishedAt ?? last.startedAt) - first.startedAt;
    return `${endBranch()}${commandResult(failed ?? last, elapsed)}\n`;
  }
}
