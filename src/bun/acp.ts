import { client, ndJsonStream, PROTOCOL_VERSION } from "@agentclientprotocol/sdk";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { Classify } from "../mattermost/routing";

const PATH = [
  process.env.PATH,
  "/opt/homebrew/bin",
  "/usr/local/bin",
  join(homedir(), ".bun/bin"),
  join(homedir(), ".local/bin"),
].join(":");
export const installedAdapters = () => ({
  codex: !!Bun.which("codex-acp", { PATH }),
  claude: !!Bun.which("claude-agent-acp", { PATH }),
});

export async function installAdapter(provider: "codex" | "claude") {
  const bun = Bun.which("bun", { PATH });
  if (!bun) throw new Error("Install Bun or run the npm command below in Terminal.");
  const name = provider === "codex" ? "codex-acp" : "claude-agent-acp";
  const proc = Bun.spawn([bun, "add", "--global", "@agentclientprotocol/" + name + "@latest"], {
    cwd: homedir(),
    env: { ...process.env, PATH },
    stdout: "ignore",
    stderr: "pipe",
    timeout: 120000,
  });
  const errors = await new Response(proc.stderr).text();
  if (await proc.exited)
    throw new Error(errors.trim().slice(-500) || "Adapter installation failed");
}

function expandHome(path: string) {
  return path.replace(/^~(?=\/|$)/, homedir());
}

export const classify: Classify = async (runtime, prompt) => {
  const { aiProvider: provider, aiModel: model } = runtime;
  const cwd = mkdtempSync(join(tmpdir(), "horse-route-"));
  const command = provider === "codex" ? "codex-acp" : "claude-agent-acp";
  try {
    const executable = Bun.which(command, { PATH });
    if (!executable) throw new Error("Install " + command + " to route threads");
    const env: NodeJS.ProcessEnv = { ...process.env, PATH };
    if (provider === "codex") {
      if (runtime.codexPath?.trim()) env.CODEX_PATH = expandHome(runtime.codexPath.trim());
      if (runtime.codexHome?.trim()) env.CODEX_HOME = expandHome(runtime.codexHome.trim());
    }
    const proc = Bun.spawn([executable], {
      cwd,
      env,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
      timeout: 60000,
    });
    try {
      const output = new WritableStream<Uint8Array>({
        write: async (chunk) => {
          proc.stdin.write(chunk);
          await proc.stdin.flush();
        },
      });
      let answer = "";
      return await client({ name: "horse" })
        .onRequest("session/request_permission", () => ({ outcome: { outcome: "cancelled" } }))
        .onNotification("session/update", ({ params: { update } }) => {
          if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text")
            answer += update.content.text;
        })
        .connectWith(ndJsonStream(output, proc.stdout), async (ctx) => {
          await ctx.request("initialize", {
            protocolVersion: PROTOCOL_VERSION,
            clientCapabilities: {},
          });
          const { sessionId, configOptions } = await ctx.request("session/new", {
            cwd,
            mcpServers: [],
          });
          if (model) {
            const option = configOptions?.find((o) => o.category === "model" || o.id === "model");
            if (!option) throw new Error("ACP adapter does not support model selection");
            await ctx.request("session/set_config_option", {
              sessionId,
              configId: option.id,
              value: model,
            });
          }
          const result = await ctx.request("session/prompt", {
            sessionId,
            prompt: [{ type: "text", text: prompt }],
          });
          return result.stopReason === "end_turn" ? answer.trim() : "";
        });
    } finally {
      proc.stdin.end();
      proc.kill();
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
};
