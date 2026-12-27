import type { RoutingOptions } from "@domain/settings";
import {
  type SessionConfigOption,
  type AgentApp,
  type McpServer,
  type Stream,
  client,
  ndJsonStream,
  PROTOCOL_VERSION,
} from "@agentclientprotocol/sdk";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { serveChatImages, type ChatImages } from "./agent-images";
import type { Classify } from "../mattermost/routing";

const PATH = [
  process.env.PATH,
  "/opt/homebrew/bin",
  "/usr/local/bin",
  join(homedir(), ".bun/bin"),
  join(homedir(), ".local/bin"),
].join(":");
const adapters = { codex: "codex-acp", claude: "claude-agent-acp" };
export const installedAdapters = () => ({
  codex: !!Bun.which(adapters.codex, { PATH }),
  claude: !!Bun.which(adapters.claude, { PATH }),
});

export async function installAdapter(provider: "codex" | "claude") {
  const bun = Bun.which("bun", { PATH });
  if (!bun) throw new Error("Install Bun or run the npm command below in Terminal.");
  const name = adapters[provider];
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

async function configureRouting(
  { aiModel, aiEffort }: Pick<Runtime, "aiModel" | "aiEffort">,
  options: SessionConfigOption[],
  prompting: boolean,
  set: (id: string, value: string) => Promise<SessionConfigOption[]>,
): Promise<RoutingOptions> {
  const model = select(options, "model");
  const models = model?.choices ?? [];
  if (aiModel) {
    if (!model || !models.some((choice) => choice.value === aiModel)) {
      if (prompting) throw new Error("Routing model unavailable: " + aiModel);
      return { models, efforts: [] };
    }
    // Changing models can replace both the effort control and its allowed values.
    options = await set(model.id, aiModel);
  }
  const effort = select(options, "thought_level");
  const efforts = effort?.choices ?? [];
  if (prompting && aiEffort) {
    if (!effort || !efforts.some((choice) => choice.value === aiEffort))
      throw new Error("Routing effort unavailable: " + aiEffort);
    await set(effort.id, aiEffort);
  }
  return { models, efforts };
}

export async function routingOptions(runtime: Runtime): Promise<RoutingOptions> {
  const { models, efforts } = await session(runtime);
  return { models, efforts };
}

export const classify: Classify = async (runtime, prompt) =>
  (await session(runtime, prompt)).answer;

export function adapterEnvironment({ aiProvider, codexPath, codexHome }: Runtime) {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH };
  if (aiProvider !== "codex") return env;
  const path = codexPath?.trim();
  const home = codexHome?.trim();
  if (path) env.CODEX_PATH = expandHome(path);
  if (home) env.CODEX_HOME = expandHome(home);
  return env;
}

type ChatRun = { signal: AbortSignal; onText: (chunk: string) => void; images?: ChatImages };
export async function chatAnswer(runtime: Runtime, prompt: string, run: ChatRun) {
  run.signal.throwIfAborted();
  const { answer } = await session(runtime, prompt, run);
  if (!answer) throw new Error("The agent returned no answer.");
  return answer;
}

async function session(runtime: Runtime, prompt?: string, run?: ChatRun) {
  const { aiProvider: provider } = runtime;
  const cwd = mkdtempSync(join(tmpdir(), run ? "horse-chat-" : "horse-route-"));
  const command = adapters[provider];
  try {
    const executable = Bun.which(command, { PATH });
    if (!executable) throw new Error("Install " + command + " in Settings → Providers");
    const proc = Bun.spawn([executable], {
      cwd,
      env: adapterEnvironment(runtime),
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
      timeout: run ? 600000 : 60000,
    });
    // Let the adapter stop its own work. Reap unresponsive processes too.
    let forceStop: ReturnType<typeof setTimeout> | undefined;
    const abort = () => {
      forceStop = setTimeout(() => proc.kill(), 1000);
    };
    run?.signal.addEventListener("abort", abort, { once: true });
    try {
      const output = new WritableStream<Uint8Array>({
        write: async (chunk) => {
          proc.stdin.write(chunk);
          await proc.stdin.flush();
        },
      });
      return await routeSession(ndJsonStream(output, proc.stdout), cwd, runtime, prompt, run);
    } catch (error) {
      if (run?.signal.aborted) throw new Error("Stopped", { cause: error });
      throw error;
    } finally {
      clearTimeout(forceStop);
      run?.signal.removeEventListener("abort", abort);
      proc.stdin.end();
      proc.kill();
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

export async function routeSession(
  target: Stream | AgentApp,
  cwd: string,
  runtime: Runtime,
  prompt?: string,
  run?: ChatRun,
) {
  let answer = "";
  let images: Awaited<ReturnType<typeof serveChatImages>> | undefined;
  return client({ name: "horse" })
    .onRequest("session/request_permission", ({ params: { toolCall, options } }) => {
      const allow =
        images &&
        toolCall.name === "mcp__horse_images__view_attachment" &&
        options.find((option) => option.kind === "allow_once");
      return allow
        ? { outcome: { outcome: "selected", optionId: allow.optionId } }
        : { outcome: { outcome: "cancelled" } };
    })
    .onNotification("session/update", ({ params: { update } }) => {
      if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text") {
        answer += update.content.text;
        if (!run?.signal.aborted) run?.onText(update.content.text);
      }
    })
    .connectWith(target, async (ctx) => {
      const { agentCapabilities } = await ctx.request("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
      });
      if (run?.images && agentCapabilities?.mcpCapabilities?.http) {
        images = await serveChatImages(run.images, run.signal);
      }
      const mcpServers: McpServer[] = images ? [images.config] : [];
      const { sessionId, configOptions } = await ctx.request("session/new", { cwd, mcpServers });
      const choices = await configureRouting(
        runtime,
        configOptions ?? [],
        prompt !== undefined,
        async (configId, value) =>
          (await ctx.request("session/set_config_option", { sessionId, configId, value }))
            .configOptions,
      );
      if (prompt === undefined) return { ...choices, answer: "" };
      run?.signal.throwIfAborted();
      const cancel = () => {
        void ctx.notify("session/cancel", { sessionId }).catch(() => {});
      };
      run?.signal.addEventListener("abort", cancel, { once: true });
      try {
        const result = await ctx.request("session/prompt", {
          sessionId,
          prompt: [{ type: "text", text: prompt }],
        });
        run?.signal.throwIfAborted();
        return { ...choices, answer: result.stopReason === "end_turn" ? answer.trim() : "" };
      } finally {
        run?.signal.removeEventListener("abort", cancel);
      }
    })
    .finally(() => images?.close());
}
