import {
  appendStep,
  splitReply,
  type AgentReply,
  type AgentStep,
  type AgentVisual,
} from "@domain/agent";
import type { RoutingOptions } from "@domain/settings";
import {
  type SessionConfigOption,
  type SessionUpdate,
  type ToolCallUpdate,
  type AgentApp,
  type ClientContext,
  type ClientConnection,
  type McpServer,
  type Stream,
  client,
  ndJsonStream,
  PROTOCOL_VERSION,
} from "@agentclientprotocol/sdk";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { createAgentApps } from "./agent-apps";
import type { registerHtmlTools } from "./agent-html";
import { serveChatTools, type ChatImages } from "./agent-images";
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

function routingChoice(
  options: SessionConfigOption[],
  category: "model" | "thought_level",
  requested?: string,
) {
  const option =
    options.find((o) => o.category === category) ??
    options.find((o) =>
      category === "model"
        ? o.id === "model"
        : ["effort", "reasoning_effort", "reasoningEffort", "thought_level"].includes(o.id),
    );
  if (option?.type !== "select") return { choices: [] };
  const choices = option.options
    .flatMap((item) => ("options" in item ? item.options : [item]))
    .map(({ value, name }) => ({ value, name }));
  const id = choices.some(({ value }) => value === requested) ? option.id : undefined;
  return { id, choices };
}

async function configureRouting(
  { aiModel, aiEffort }: Pick<Runtime, "aiModel" | "aiEffort">,
  options: SessionConfigOption[],
  prompting: boolean,
  set: (id: string, value: string) => Promise<SessionConfigOption[]>,
): Promise<RoutingOptions> {
  const { id: modelId, choices: models } = routingChoice(options, "model", aiModel);
  if (aiModel) {
    if (modelId === undefined) {
      if (prompting) throw new Error("Routing model unavailable: " + aiModel);
      return { models, efforts: [] };
    }
    // Changing models can replace both the effort control and its allowed values.
    options = await set(modelId, aiModel);
  }
  const { id: effortId, choices: efforts } = routingChoice(options, "thought_level", aiEffort);
  if (prompting && aiEffort) {
    if (effortId === undefined) throw new Error("Routing effort unavailable: " + aiEffort);
    await set(effortId, aiEffort);
  }
  return { models, efforts };
}

// Settings can show the same model for several tasks. Only share simultaneous
// lookups so a later connection check always opens a fresh session.
const lookups = new Map<string, Promise<RoutingOptions>>();
export function routingOptions(runtime: Runtime): Promise<RoutingOptions> {
  const key = JSON.stringify(runtime);
  const pending = lookups.get(key);
  if (pending) return pending;
  const result = route(runtime)
    .then(({ models, efforts }) => ({ models, efforts }))
    .finally(() => lookups.delete(key));
  lookups.set(key, result);
  return result;
}

export const classify: Classify = async (runtime, prompt) => (await route(runtime, prompt)).answer;

export function adapterEnvironment({ aiProvider, codexPath, codexHome }: Runtime) {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH };
  if (aiProvider !== "codex") return env;
  const path = codexPath?.trim();
  const home = codexHome?.trim();
  if (path) env.CODEX_PATH = expandHome(path);
  if (home) env.CODEX_HOME = expandHome(home);
  return env;
}

type ChatRun = {
  signal: AbortSignal;
  startedAt: number;
  onStep: (step: AgentStep) => void;
  images?: ChatImages;
};

function toolStep({ name, title, toolCallId, status }: ToolCallUpdate, app?: string): AgentStep {
  if (name === "mcp__horse_images__view_attachment" || title?.includes("view_attachment"))
    title = "View attachment";
  return {
    kind: "tool",
    id: toolCallId,
    ...(title && { title }),
    ...(status && { status }),
    ...(app && { app }),
  };
}

function chatStep(update: SessionUpdate, app?: string): AgentStep | undefined {
  switch (update.sessionUpdate) {
    case "agent_message_chunk":
    case "agent_thought_chunk":
      if (update.content.type !== "text" || !update.content.text) return;
      return {
        kind: update.sessionUpdate === "agent_message_chunk" ? "message" : "thought",
        id: update.messageId ?? undefined,
        text: update.content.text,
      };
    case "tool_call":
    case "tool_call_update":
      return toolStep(update, app);
  }
}

type Apps = ReturnType<typeof createAgentApps>;
type Adapter = {
  target: Stream | AgentApp;
  exited?: Promise<number>;
  close(): void;
};

function spawnAdapter(runtime: Runtime, cwd: string, apps?: Apps): Adapter {
  const command = adapters[runtime.aiProvider];
  const executable = Bun.which(command, { PATH });
  if (!executable) throw new Error("Install " + command + " in Settings → Providers");
  const env = adapterEnvironment(runtime);
  const proc = Bun.spawn([executable], {
    cwd,
    env: apps ? apps.environment(runtime.aiProvider, executable, env) : env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "ignore",
    timeout: apps ? undefined : 60000,
  });
  const output = new WritableStream<Uint8Array>({
    write: async (chunk) => {
      proc.stdin.write(chunk);
      await proc.stdin.flush();
    },
  });
  return {
    target: ndJsonStream(output, proc.stdout),
    exited: proc.exited,
    close() {
      proc.stdin.end();
      proc.kill();
      const force = setTimeout(() => proc.kill("SIGKILL"), 1000);
      void proc.exited.then(() => clearTimeout(force));
    },
  };
}

async function route(runtime: Runtime, prompt?: string) {
  const cwd = mkdtempSync(join(tmpdir(), "horse-route-"));
  let adapter: Adapter | undefined;
  try {
    adapter = spawnAdapter(runtime, cwd);
    return await routeSession(adapter.target, cwd, runtime, prompt);
  } finally {
    adapter?.close();
    rmSync(cwd, { recursive: true, force: true });
  }
}

async function initialize(ctx: ClientContext) {
  const { agentCapabilities } = await ctx.request("initialize", {
    protocolVersion: PROTOCOL_VERSION,
    clientCapabilities: {},
  });
  return agentCapabilities;
}

type Tools = Awaited<ReturnType<typeof serveChatTools>>;
async function newSession(
  ctx: ClientContext,
  runtime: Runtime,
  cwd: string,
  prompting: boolean,
  tools?: Tools,
) {
  const mcpServers: McpServer[] = tools ? [tools.config] : [];
  const { sessionId, configOptions } = await ctx.request("session/new", { cwd, mcpServers });
  const choices = await configureRouting(
    runtime,
    configOptions ?? [],
    prompting,
    async (configId, value) =>
      (await ctx.request("session/set_config_option", { sessionId, configId, value }))
        .configOptions,
  );
  return { sessionId, choices };
}

// Automatic routing always uses a fresh adapter without private chat tools or permissions.
export async function routeSession(
  target: Stream | AgentApp,
  cwd: string,
  runtime: Runtime,
  prompt?: string,
): Promise<RoutingOptions & AgentReply> {
  let answer = "";
  return client({ name: "horse" })
    .onRequest("session/request_permission", () => ({ outcome: { outcome: "cancelled" } }))
    .onNotification("session/update", ({ params: { update } }) => {
      if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text")
        answer += update.content.text;
    })
    .connectWith(target, async (ctx) => {
      await initialize(ctx);
      const { sessionId, choices } = await newSession(ctx, runtime, cwd, prompt !== undefined);
      if (prompt === undefined) return { ...choices, answer: "" };
      const result = await ctx.request("session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: prompt }],
      });
      return { ...choices, answer: result.stopReason === "end_turn" ? answer.trim() : "" };
    });
}

function chatTurn(run: ChatRun, thread: string) {
  const done = new AbortController();
  const signal = AbortSignal.any([run.signal, done.signal]);
  const visuals: AgentVisual[] = [];
  let steps: AgentStep[] = [];
  function record(step: AgentStep) {
    if (signal.aborted) return;
    steps = appendStep(steps, step);
    run.onStep(step);
  }
  return {
    signal,
    thread,
    images: run.images,
    record,
    publish(visual: AgentVisual) {
      if (!signal.aborted) visuals.push(visual);
    },
    onView(status: "completed" | "failed") {
      // Reuse the adapter's row when it announced the lookup. Some only stream text.
      const pending = steps.find(
        (step) =>
          step.kind === "tool" &&
          step.title === "View attachment" &&
          step.status !== "completed" &&
          step.status !== "failed",
      );
      record({
        kind: "tool",
        id: pending?.id ?? crypto.randomUUID(),
        title: "View attachment",
        status,
      });
    },
    finish() {
      done.abort();
    },
    reply(): AgentReply {
      const { answer, activity } = splitReply(steps);
      const hasApp = activity.some((step) => step.kind === "tool" && step.app);
      if (!answer.trim() && !visuals.length && !hasApp)
        throw new Error("The agent returned no answer.");
      return {
        answer: answer.trim(),
        ...(visuals.length && { visuals }),
        work: activity.length
          ? { startedAt: run.startedAt, finishedAt: Date.now(), steps: activity }
          : undefined,
      };
    },
  };
}

type Chat = { owner: string; chatId: string; threadId: string };
type ChatPrompt = { snapshot: string; prompt: (previous?: string, tools?: boolean) => string };
type ChatHooks = {
  createAgentApps: typeof createAgentApps;
  registerHtmlTools: typeof registerHtmlTools;
  launch?: (runtime: Runtime, cwd: string, apps: Apps) => Adapter;
  idleMs?: number;
};

function openChat(chat: Chat, runtime: Runtime, hooks: ChatHooks, remove: () => void) {
  const cwd = homedir();
  const apps = hooks.createAgentApps(chat);
  let tools: Tools | undefined;
  let sessionId: string | undefined;
  let snapshot: string | undefined;
  let active: ReturnType<typeof chatTurn> | undefined;
  let busy = false;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const peer = client({ name: "horse" })
    .onRequest("session/request_permission", ({ params }) => {
      const allow =
        active &&
        !active.signal.aborted &&
        params.sessionId === sessionId &&
        params.options.find((option) => option.kind === "allow_once");
      return allow
        ? { outcome: { outcome: "selected", optionId: allow.optionId } }
        : { outcome: { outcome: "cancelled" } };
    })
    .onNotification("session/update", ({ params }) => {
      if (!active || active.signal.aborted || params.sessionId !== sessionId) return;
      const step = chatStep(params.update, apps.observe(params.update));
      if (step) active.record(step);
    });
  let adapter: Adapter | undefined;
  let connection: ClientConnection;
  try {
    adapter = (hooks.launch ?? spawnAdapter)(runtime, cwd, apps);
    // The SDK has separate overloads for stdio and in-process agents.
    const { target } = adapter;
    connection = "readable" in target ? peer.connect(target) : peer.connect(target);
  } catch (error) {
    adapter?.close();
    apps.close();
    throw error;
  }
  const ctx = connection.agent;

  function close() {
    if (closed) return;
    closed = true;
    remove();
    clearTimeout(timer);
    active?.finish();
    connection.close();
    adapter?.close();
    apps.close();
    return Promise.allSettled([tools?.close(), adapter?.exited]);
  }
  void connection.closed.then(close);
  void adapter.exited?.then(close);

  async function answer(input: ChatPrompt, run: ChatRun) {
    busy = true;
    clearTimeout(timer);
    function cancel() {
      if (!sessionId || !active) return close();
      void ctx.notify("session/cancel", { sessionId }).catch(close);
      timer = setTimeout(close, 1000);
    }
    run.signal.addEventListener("abort", cancel, { once: true });
    try {
      if (!sessionId) {
        const capabilities = await initialize(ctx);
        if (capabilities?.mcpCapabilities?.http) {
          tools = await serveChatTools(hooks.registerHtmlTools, () => active);
          if (closed) await tools.close();
        }
        connection.signal.throwIfAborted();
        sessionId = (await newSession(ctx, runtime, cwd, true, tools)).sessionId;
      }
      run.signal.throwIfAborted();
      active = chatTurn(run, input.snapshot);
      const result = await ctx.request("session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: input.prompt(snapshot, !!tools) }],
      });
      run.signal.throwIfAborted();
      if (result.stopReason !== "end_turn")
        throw new Error("The agent stopped: " + result.stopReason);
      const reply = active.reply();
      snapshot = input.snapshot;
      timer = setTimeout(close, hooks.idleMs ?? 15 * 60_000);
      return reply;
    } catch (error) {
      // The adapter may already have acted. Only a new user request can start another turn.
      close();
      run.signal.throwIfAborted();
      throw error;
    } finally {
      active?.finish();
      active = undefined;
      busy = false;
      run.signal.removeEventListener("abort", cancel);
    }
  }

  return { answer, close, busy: () => busy, dead: () => connection.signal.aborted };
}

export function createChatSessions(hooks: ChatHooks) {
  const chats = new Map<string, { settings: string; session: ReturnType<typeof openChat> }>();
  return {
    async answer(chat: Chat, runtime: Runtime, input: ChatPrompt, run: ChatRun) {
      run.signal.throwIfAborted();
      const key = JSON.stringify([chat.owner, chat.chatId]);
      const { aiProvider, aiModel, aiEffort, codexPath, codexHome } = runtime;
      const settings = JSON.stringify([
        chat.threadId,
        aiProvider,
        aiModel,
        aiEffort,
        codexPath,
        codexHome,
      ]);
      const old = chats.get(key);
      if (old?.session.busy()) throw new Error("This chat is already running.");
      if (old && old.settings === settings && !old.session.dead())
        return old.session.answer(input, run);
      old?.session.close();
      const session = openChat(chat, runtime, hooks, () => chats.delete(key));
      chats.set(key, { settings, session });
      return session.answer(input, run);
    },
    close() {
      return Promise.all([...chats.values()].map(({ session }) => session.close()));
    },
  };
}
