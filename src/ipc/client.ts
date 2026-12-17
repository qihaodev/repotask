import { once } from "node:events";
import { createConnection, type Socket } from "node:net";
import type { TaskStore } from "../task/store";
import {
  SOCKET_ENV,
  TOKEN_ENV,
  PROTOCOL_VERSION,
  encodeEvent,
  type WireMessage,
} from "./protocol";
function writeMessage(socket: Socket, message: WireMessage): void {
  socket.write(`${JSON.stringify(message)}\n`);
}

export class NestedEventClient {
  private unsubscribe?: () => void;
  private forwardingError?: Error;

  private readonly closed: Promise<void>;
  private response = "";
  private disposal?: Promise<void>;

  private constructor(private readonly socket: Socket) {
    this.closed = new Promise<void>((resolve) =>
      socket.once("close", () => resolve()),
    );
    socket.on("error", (error) => {
      this.forwardingError ??= error;
      this.unsubscribe?.();
    });
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      this.response += chunk;
      if (!socket.writableEnded || !"drained\n".startsWith(this.response)) {
        socket.destroy(new Error("Invalid nested Task acknowledgement"));
      }
    });
  }

  public static async connectFromEnvironment(): Promise<
    NestedEventClient | undefined
  > {
    const socketPath = process.env[SOCKET_ENV];
    const token = process.env[TOKEN_ENV];
    if (!socketPath || !token) return undefined;
    const socket = createConnection(socketPath);
    const client = new NestedEventClient(socket);
    await once(socket, "connect");
    writeMessage(socket, { version: PROTOCOL_VERSION, type: "hello", token });
    return client;
  }

  public attach(store: TaskStore): void {
    this.unsubscribe = store.subscribe((_tree, event) => {
      if (this.socket.destroyed) return;
      try {
        writeMessage(this.socket, {
          version: PROTOCOL_VERSION,
          type: "event",
          event: encodeEvent(event),
        });
      } catch (cause) {
        this.forwardingError = new Error(
          "Nested Task event forwarding failed",
          { cause },
        );
        this.unsubscribe?.();
        this.socket.destroy();
      }
    });
  }

  public dispose(): Promise<void> {
    return (this.disposal ??= this.drain());
  }

  private async drain(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (!this.socket.destroyed) {
      this.socket.setTimeout(10_000, () =>
        this.socket.destroy(new Error("Nested Task acknowledgement timed out")),
      );
      this.socket.end();
    }
    await this.closed;
    if (this.forwardingError) throw this.forwardingError;
    if (this.response !== "drained\n")
      throw new Error(
        "Nested Task event connection closed before acknowledgement",
      );
  }
}
