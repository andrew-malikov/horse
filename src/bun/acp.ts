import type { RoutingOptions } from "@domain/settings";
import {
  type SessionConfigOption,
  client,
  ndJsonStream,
  PROTOCOL_VERSION,
} from "@agentclientprotocol/sdk";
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

type Runtime = Parameters<Classify>[0];

function select(options: SessionConfigOption[], category: "model" | "thought_level") {
  const option =
    options.find((o) => o.category === category) ??
    options.find((o) =>
      category === "model"
        ? o.id === "model"
        : ["effort", "reasoning_effort", "reasoningEffort", "thought_level"].includes(o.id),
    );
  if (option?.type !== "select") return;
  return {
    id: option.id,
    choices: option.options
      .flatMap((item) => ("options" in item ? item.options : [item]))
      .map(({ value, name }) => ({ value, name })),
  };
}

export async function routingOptions(runtime: Runtime): Promise<RoutingOptions> {
  const { models, efforts } = await session(runtime);
  return { models, efforts };
}

export const classify: Classify = async (runtime, prompt) =>
  (await session(runtime, prompt)).answer;

async function session(runtime: Runtime, prompt?: string) {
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
          const models = select(configOptions ?? [], "model");
          let options = configOptions ?? [];
          if (model) {
            if (models?.choices.some((choice) => choice.value === model)) {
              // A model change can replace the effort control and its allowed values.
              options = (
                await ctx.request("session/set_config_option", {
                  sessionId,
                  configId: models.id,
                  value: model,
                })
              ).configOptions;
            } else if (prompt !== undefined) {
              throw new Error("Routing model unavailable: " + model);
            } else {
              return { models: models?.choices ?? [], efforts: [], answer: "" };
            }
          }
          const effort = select(options, "thought_level");
          const choices = { models: models?.choices ?? [], efforts: effort?.choices ?? [] };
          if (prompt === undefined) return { ...choices, answer: "" };
          if (runtime.aiEffort) {
            if (!effort?.choices.some((choice) => choice.value === runtime.aiEffort))
              throw new Error("Routing effort unavailable: " + runtime.aiEffort);
            await ctx.request("session/set_config_option", {
              sessionId,
              configId: effort.id,
              value: runtime.aiEffort,
            });
          }
          const result = await ctx.request("session/prompt", {
            sessionId,
            prompt: [{ type: "text", text: prompt }],
          });
          return { ...choices, answer: result.stopReason === "end_turn" ? answer.trim() : "" };
        });
    } finally {
      proc.stdin.end();
      proc.kill();
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
