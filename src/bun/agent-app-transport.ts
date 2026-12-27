import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { createServer, type Socket } from "node:net";
import { createInterface } from "node:readline";
import relay from "./agent-app-relay.mjs" with { type: "text" };

export type NativeCall = { call: string } & (
  | {
      server: string;
      tool: string;
      threadId: string;
      environmentId?: string;
      connectorId?: string;
      uri: string;
    }
  | { name: string; capabilities: string[]; result?: unknown }
);
export type Request = (method: string, params?: Record<string, unknown>) => Promise<unknown>;

// Neither ACP adapter exposes the underlying session's resources/read. Use its
// CLI override only when we can resolve the exact CLI it would otherwise run.
export function appTransport(
  provider: "codex" | "claude",
  executable: string,
  env: NodeJS.ProcessEnv,
  observe: (event: NativeCall, request: Request) => void,
) {
  if (process.platform === "win32") return;
  const runtime = Bun.which("node", { PATH: env.PATH }) ?? Bun.which("bun", { PATH: env.PATH });
  if (!runtime || /\s/.test(runtime)) return;
  const codex = provider === "codex";
  const key = codex ? "CODEX_PATH" : "CLAUDE_CODE_EXECUTABLE";
  const original = env[key];
  const resolveCli = createRequire(realpathSync(executable)).resolve;
  const command =
    original ||
    resolveCli(
      codex
        ? "@openai/codex/bin/codex.js"
        : `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`,
    );
  const directory = mkdtempSync(join(tmpdir(), "horse-app-"));
  const socket = join(directory, "rpc");
  const launcher = join(directory, "cli.mjs");
  const peers = new Set<Socket>();
  const listener = createServer((peer) => {
    peers.add(peer);
    const pending = new Map<string, (value?: unknown) => void>();
    const request: Request = (method, params) =>
      new Promise((resolve) => {
        if (peer.destroyed || pending.size >= 16) return resolve(undefined);
        const id = crypto.randomUUID();
        const timer = setTimeout(() => pending.get(id)?.(), 15000);
        pending.set(id, (value) => {
          clearTimeout(timer);
          pending.delete(id);
          resolve(value);
        });
        const message = codex
          ? { id, method, params }
          : {
              type: "control_request",
              request_id: id,
              request: { subtype: method, ...params },
            };
        peer.write(JSON.stringify(message) + "\n");
      });
    const lines = createInterface({ input: peer });
    lines.on("line", (line) => {
      try {
        const event = JSON.parse(line);
        if (event.call) {
          observe(event, request);
          peer.write(JSON.stringify({ observed: event.call }) + "\n");
        } else pending.get(event.id)?.(event.value);
      } catch {
        peer.destroy();
      }
    });
    lines.on("error", () => peer.destroy());
    peer.on("close", () => {
      peers.delete(peer);
      for (const done of pending.values()) done();
    });
  });
  function close() {
    for (const peer of peers) peer.destroy();
    listener.close();
    rmSync(directory, { recursive: true, force: true });
  }
  try {
    writeFileSync(launcher, `#!${runtime}\n${relay}`, { mode: 0o700 });
    listener.on("error", () => listener.close());
    listener.listen(socket);
    return {
      env: {
        ...env,
        [key]: launcher,
        HORSE_APP_RELAY: JSON.stringify({ codex, command, socket, original }),
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}
