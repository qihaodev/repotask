import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TaskStore } from "../task/store";
import type { TaskRunId } from "../task/event";
import { SOCKET_ENV, TOKEN_ENV, parseMessage } from "./protocol";
import { NestedEventImporter } from "./importer";
interface Registration {
  readonly parentRunId: TaskRunId;
  readonly token: string;
}

export class NestedEventServer {
  private readonly registrations = new Map<string, Registration>();
  private nextImportedRunId = -1;
  private readonly connections = new Set<Socket>();
  private startup?: Promise<void>;
  private disposal?: Promise<void>;
  private server?: Server;
  private directory?: string;
  private socketPath?: string;

  public constructor(private readonly store: TaskStore) {}

  public async start(): Promise<void> {
    if (this.startup || this.disposal)
      throw new Error("Nested event server already started or disposed");
    this.startup = this.listen();
    await this.startup;
  }

  private async listen(): Promise<void> {
    this.directory = await mkdtemp(join(tmpdir(), "repotask-"));
    const path = join(this.directory, "events.sock");
    const server = createServer((socket) => this.accept(socket));
    try {
      server.listen(path);
      await once(server, "listening");
      this.server = server;
      this.socketPath = path;
    } catch (error) {
      server.close();
      await rm(this.directory, { recursive: true, force: true });
      throw error;
    }
  }

  public environment(parentRunId: TaskRunId): Readonly<Record<string, string>> {
    if (!this.socketPath || this.disposal)
      throw new Error("Nested event server has not started");
    const token = randomBytes(24).toString("hex");
    this.registrations.set(token, { parentRunId, token });
    return { [SOCKET_ENV]: this.socketPath, [TOKEN_ENV]: token };
  }

  public dispose(): Promise<void> {
    return (this.disposal ??= this.close());
  }

  private async close(): Promise<void> {
    if (this.startup) await Promise.allSettled([this.startup]);
    this.registrations.clear();
    const server = this.server;
    if (server) {
      const closed = new Promise<void>((resolve) =>
        server.close(() => resolve()),
      );
      for (const socket of this.connections) socket.destroy();
      await closed;
    }
    if (this.directory)
      await rm(this.directory, { recursive: true, force: true });
    this.server = undefined;
    this.directory = undefined;
    this.socketPath = undefined;
  }

  private accept(socket: Socket): void {
    this.connections.add(socket);
    socket.once("close", () => this.connections.delete(socket));
    socket.on("error", (error) =>
      console.error("Nested Task connection error:", error.message),
    );
    let buffer = "";
    let importer: NestedEventImporter | undefined;
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buffer += chunk;
      for (;;) {
        const newline = buffer.indexOf("\n");
        if (newline < 0) break;
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        const message = parseMessage(line);
        if (!message) {
          socket.destroy(new Error("Invalid nested Task protocol message"));
          return;
        }
        if (message.type === "hello") {
          const entry = this.registrations.get(message.token);
          if (importer || !entry) {
            socket.destroy(new Error("Invalid nested Task handshake"));
            return;
          }
          // Remote IDs belong to one connection; local IDs must be unique across all connections.
          importer = new NestedEventImporter(
            this.store,
            entry.parentRunId,
            () => this.nextImportedRunId--,
          );
          continue;
        }
        if (!importer) {
          socket.destroy(new Error("Nested Task sent an event before hello"));
          return;
        }
        if (!importer.importEvent(message.event)) {
          socket.destroy(new Error("Inconsistent nested Task event"));
          return;
        }
      }
    });
    socket.on("end", () => {
      if (buffer || !importer?.isComplete()) {
        socket.destroy(new Error("Incomplete nested Task stream"));
        return;
      }
      socket.end("drained\n");
    });
  }
}
