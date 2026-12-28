import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  agent,
  PROTOCOL_VERSION,
  type AgentContext,
  type RequestPermissionOutcome,
} from "@agentclientprotocol/sdk";
import { expect, it } from "bun:test";
import { homedir } from "node:os";
import { registerHtmlTools } from "./agent-html";
import { agentPrompt } from "./thread-agent";
import { adapterEnvironment, createChatSessions, routeSession } from "./acp";

const option = (id: string, value: string) => ({
  id,
  name: id,
  type: "select" as const,
  currentValue: value,
  options: [{ value, name: value }],
});
const options = [option("model", "fast"), option("effort", "high")];

function adapter() {
  let effort = "high";
  return agent({ name: "fixture" })
    .onRequest("initialize", () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
    .onRequest("session/new", () => ({ sessionId: "local", configOptions: options }))
    .onRequest("session/set_config_option", ({ params }) => {
      if (params.configId === "model" && params.value === "fast") {
        return { configOptions: [option("reasoning_effort", "low")] };
      }
      if (params.configId !== "reasoning_effort") throw new Error("Unexpected option");
      effort = String(params.value);
      return { configOptions: [] };
    })
    .onRequest("session/prompt", async (ctx) => {
      await ctx.client.notify("session/update", {
        sessionId: "local",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "selected " + effort },
        },
      });
      return { stopReason: "end_turn" as const };
    });
}

const runtime = { aiProvider: "codex" as const, aiModel: "fast" };

it("applies the effort offered by the new model before prompting", async () => {
  const result = await routeSession(adapter(), "/", { ...runtime, aiEffort: "low" }, "classify");
  expect(result.answer).toBe("selected low");
  expect(result.efforts.map((e) => e.value)).toEqual(["low"]);
  await expect(
    routeSession(adapter(), "/", { ...runtime, aiEffort: "high" }, "classify"),
  ).rejects.toThrow("Routing effort unavailable: high");
});

it("lets settings recover a missing model but refuses to route with it", async () => {
  const missing = { ...runtime, aiModel: "removed" };
  expect(await routeSession(adapter(), "/", missing)).toMatchObject({
    models: [{ value: "fast" }],
    efforts: [],
    answer: "",
  });
  await expect(routeSession(adapter(), "/", missing, "classify")).rejects.toThrow(
    "Routing model unavailable: removed",
  );
  expect(
    await routeSession(adapter(), "/", { ...runtime, aiModel: "", aiEffort: "high" }),
  ).toMatchObject({ efforts: [{ value: "high" }], answer: "" });
});

it("expands Codex overrides only for Codex and inherits blank values", () => {
  const overrides = { ...runtime, codexPath: " ~/bin/codex ", codexHome: " ~ " };
  expect(adapterEnvironment(overrides)).toMatchObject({
    CODEX_PATH: homedir() + "/bin/codex",
    CODEX_HOME: homedir(),
  });
  const claude = adapterEnvironment({ ...overrides, aiProvider: "claude" });
  expect(claude.CODEX_PATH).toBe(process.env.CODEX_PATH);
  expect(claude.CODEX_HOME).toBe(process.env.CODEX_HOME);
  const blank = adapterEnvironment({ ...runtime, codexPath: " ", codexHome: "~other" });
  expect(blank.CODEX_PATH).toBe(process.env.CODEX_PATH);
  expect(blank.CODEX_HOME).toBe("~other");
});

const chat = { owner: "me", chatId: "private", threadId: "thread" };
const config = { ...runtime, aiModel: "" };
const input = (text: string) => ({ snapshot: "current", prompt: () => text });
const run = () => ({
  signal: new AbortController().signal,
  startedAt: Date.now(),
  onStep: () => {},
});
type Hooks = Parameters<typeof createChatSessions>[0];
const hooks: Hooks = {
  registerHtmlTools,
  createAgentApps: () => ({
    environment: (_provider, _executable, env) => env,
    observe: () => undefined,
    close: () => {},
  }),
};

async function chatOnce(
  fixture: ReturnType<typeof agent>,
  text: string,
  turn: Parameters<ReturnType<typeof createChatSessions>["answer"]>[3],
) {
  const chats = createChatSessions({ ...hooks, launch: () => ({ target: fixture, close() {} }) });
  try {
    return await chats.answer(chat, config, input(text), turn);
  } finally {
    await chats.close();
  }
}

it("streams answer text and cancels the running ACP turn on Stop", async () => {
  const stopped = Promise.withResolvers<string>();
  const controller = new AbortController();
  const fixture = agent({ name: "chat fixture" })
    .onRequest("initialize", () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
    .onRequest("session/new", () => ({ sessionId: "chat" }))
    .onNotification("session/cancel", ({ params }) => stopped.resolve(params.sessionId))
    .onRequest("session/prompt", async (ctx) => {
      await ctx.client.notify("session/update", {
        sessionId: "chat",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: "Here is" },
        },
      });
      await stopped.promise;
      const { outcome } = await ctx.client.request("session/request_permission", {
        sessionId: "chat",
        toolCall: { toolCallId: "late", name: "shell" },
        options: [{ kind: "allow_once", optionId: "run", name: "Run" }],
      });
      expect(outcome.outcome).toBe("cancelled");
      return { stopReason: "cancelled" as const };
    });
  const chunks: string[] = [];
  const answer = chatOnce(fixture, "what changed?", {
    signal: controller.signal,
    startedAt: Date.now(),
    onStep: (step) => {
      if (step.kind === "message") chunks.push(step.text);
      controller.abort(new Error("Stopped"));
    },
  });
  await expect(answer).rejects.toThrow("Stopped");
  expect(chunks).toEqual(["Here is"]);
  expect(await stopped.promise).toBe("chat");
});

it("approves a harness MCP call once in a chat and declines it in automatic routing", async () => {
  const decisions: RequestPermissionOutcome[] = [];
  const fixture = agent({ name: "tool fixture" })
    .onRequest("initialize", () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
    .onRequest("session/new", () => ({ sessionId: "local" }))
    .onRequest("session/prompt", async (ctx) => {
      const { outcome } = await ctx.client.request("session/request_permission", {
        sessionId: "local",
        toolCall: { toolCallId: "diff", name: "mcp__repo__diff" },
        options: [
          { kind: "allow_always", optionId: "remember", name: "Always allow" },
          { kind: "reject_once", optionId: "deny", name: "Deny" },
          { kind: "allow_once", optionId: "run", name: "Allow once" },
        ],
      });
      decisions.push(outcome);
      await ctx.client.notify("session/update", {
        sessionId: "local",
        update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Done" } },
      });
      return { stopReason: "end_turn" as const };
    });
  await chatOnce(fixture, "Check the diff", {
    signal: new AbortController().signal,
    startedAt: Date.now(),
    onStep: () => {},
  });
  await routeSession(fixture, "/", config, "classify");
  expect(decisions).toEqual([{ outcome: "selected", optionId: "run" }, { outcome: "cancelled" }]);
});

it("lets an ACP chat fetch only its own images on demand and closes access after the turn", async () => {
  const downloads: string[] = [];
  const client = new Client({ name: "fixture", version: "1" });
  let endpoint: URL;
  const fixture = agent({ name: "vision fixture" })
    .onRequest("initialize", () => ({
      protocolVersion: PROTOCOL_VERSION,
      agentCapabilities: { mcpCapabilities: { http: true } },
    }))
    .onRequest("session/new", async ({ params }) => {
      const server = params.mcpServers[0];
      if (!server || !("url" in server)) throw new Error("Missing image tool");
      endpoint = new URL(server.url);
      await client.connect(new StreamableHTTPClientTransport(endpoint));
      return { sessionId: "chat" };
    })
    .onRequest("session/prompt", async (ctx) => {
      const message = (text: string) =>
        ctx.client.notify("session/update", {
          sessionId: "chat",
          update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
        });
      await message("I'll inspect the image.");
      const view = (imageId: string) =>
        client.callTool({ name: "view_attachment", arguments: { imageId } });
      expect((await view("other-thread")).isError).toBe(true);
      expect(downloads).toEqual([]);
      expect((await view("photo")).content).toEqual([
        { type: "image", mimeType: "image/png", data: Buffer.from("pixels").toString("base64") },
      ]);
      await ctx.client.notify("session/update", {
        sessionId: "chat",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "second",
          name: "mcp__horse_images__view_attachment",
          title: "Read image",
        },
      });
      expect((await view("login")).isError).toBe(true);
      await ctx.client.notify("session/update", {
        sessionId: "chat",
        update: { sessionUpdate: "tool_call_update", toolCallId: "second", status: "failed" },
      });
      const permission = (name: string) =>
        ctx.client.request("session/request_permission", {
          sessionId: "chat",
          toolCall: { toolCallId: "call", name },
          options: [{ kind: "allow_once", optionId: "once", name: "Allow once" }],
        });
      expect((await permission("mcp__horse_images__view_attachment")).outcome.outcome).toBe(
        "selected",
      );
      expect((await permission("shell")).outcome.outcome).toBe("selected");
      await message("It shows a sign.");
      await client.close();
      return { stopReason: "end_turn" as const };
    });
  const reply = await chatOnce(fixture, "What's in the picture?", {
    signal: new AbortController().signal,
    startedAt: Date.now(),
    onStep: () => {},
    images: {
      ids: new Set(["photo", "login"]),
      download: async (id) => {
        downloads.push(id);
        return new Response("pixels", {
          headers: { "Content-Type": id === "photo" ? "image/png" : "text/html" },
        });
      },
    },
  });
  expect(reply.answer).toBe("It shows a sign.");
  expect(reply.work?.steps).toMatchObject([
    { kind: "message", text: "I'll inspect the image." },
    { kind: "tool", title: "View attachment", status: "completed" },
    { kind: "tool", id: "second", title: "View attachment", status: "failed" },
  ]);
  expect(downloads).toEqual(["photo", "login"]);
  await expect(fetch(endpoint!)).rejects.toThrow();
});

it("separates progress from the final reply across tools and message boundaries", async () => {
  const fixture = agent({ name: "chat fixture" })
    .onRequest("initialize", () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
    .onRequest("session/new", () => ({ sessionId: "chat" }))
    .onRequest("session/prompt", async (ctx) => {
      const message = (text: string, messageId?: string) =>
        ctx.client.notify("session/update", {
          sessionId: "chat",
          update: {
            sessionUpdate: "agent_message_chunk",
            messageId,
            content: { type: "text", text },
          },
        });
      await ctx.client.notify("session/update", {
        sessionId: "chat",
        update: {
          sessionUpdate: "agent_thought_chunk",
          content: { type: "text", text: "Checking for attachments" },
        },
      });
      await message("I'll inspect the image.");
      await ctx.client.notify("session/update", {
        sessionId: "chat",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "image",
          title: "View attachment",
          rawInput: { imageId: "private" },
        },
      });
      await message("I found the caption.");
      await message("The sign ", "final");
      await ctx.client.notify("session/update", {
        sessionId: "chat",
        update: { sessionUpdate: "tool_call_update", toolCallId: "image", status: "completed" },
      });
      await message("says hello.", "final");
      return { stopReason: "end_turn" as const };
    });
  const reply = await chatOnce(fixture, "What does the sign say?", {
    signal: new AbortController().signal,
    startedAt: Date.now(),
    onStep: () => {},
  });
  expect(reply.answer).toBe("The sign says hello.");
  expect(reply.work?.steps).toEqual([
    { kind: "thought", text: "Checking for attachments" },
    { kind: "message", text: "I'll inspect the image." },
    { kind: "tool", id: "image", title: "View attachment", status: "completed" },
    { kind: "message", text: "I found the caption." },
  ]);
});

function localAdapter(reply: (client: AgentContext, text: string) => Promise<string>) {
  return agent({ name: "local" })
    .onRequest("initialize", () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
    .onRequest("session/new", () => ({ sessionId: "local", configOptions: options }))
    .onRequest("session/set_config_option", () => ({ configOptions: options }))
    .onRequest("session/prompt", async ({ client, params }) => {
      const block = params.prompt[0];
      const text = await reply(client, block?.type === "text" ? block.text : "");
      await client.notify("session/update", {
        sessionId: "local",
        update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
      });
      return { stopReason: "end_turn" as const };
    });
}

it("reuses one configured adapter and restores history only when starting a session", async () => {
  const prompts: string[] = [];
  const closed: string[] = [];
  const chats = createChatSessions({
    ...hooks,
    launch: ({ aiProvider }) => ({
      target: localAdapter(async (_, text) => {
        prompts.push(text);
        return "ok";
      }),
      close: () => closed.push(aiProvider),
    }),
  });
  const ask = async (settings: Parameters<typeof chats.answer>[1], post = "original post") => {
    const turn = run();
    const context = await agentPrompt(
      {
        chat: { provider: settings.aiProvider, threadId: chat.threadId, effort: "", model: "" },
        messageId: chat.chatId,
        text: "Next?",
      },
      [{ question: "Earlier", answer: "Prior answer" }],
      async () => ({ messages: [{ id: "root", user: "Alice", username: "a", at: 1, text: post }] }),
      turn.signal,
    );
    await chats.answer(chat, settings, context, turn);
    return prompts.at(-1)!;
  };
  try {
    expect(await ask(config)).toContain("Prior answer");
    const next = await ask(config);
    expect(next).not.toContain("Prior answer");
    expect(next).not.toContain("original post");
    expect(next).toContain("Next?");
    const refresh = await ask(config, "edited post");
    expect(refresh).toContain("edited post");
    expect(refresh).not.toContain("Prior answer");
    expect(closed).toEqual([]);
    expect(await ask(runtime)).toContain("Prior answer");
    expect(await ask({ ...runtime, aiEffort: "high" })).toContain("Prior answer");
    expect(await ask({ ...runtime, aiEffort: "high", codexHome: "/new" })).toContain(
      "Prior answer",
    );
    const claude = { ...config, aiProvider: "claude" as const };
    expect(await ask(claude)).toContain("Prior answer");
    expect(await ask(claude)).not.toContain("Prior answer");
  } finally {
    await chats.close();
  }
  expect(closed).toEqual(["codex", "codex", "codex", "codex", "claude"]);
});

it("isolates concurrent chats and accounts, including busy and idle permission requests", async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const clients: AgentContext[] = [];
  const permission = (client: AgentContext, sessionId: string) =>
    client.request("session/request_permission", {
      sessionId,
      toolCall: { toolCallId: "call", name: "shell" },
      options: [{ kind: "allow_once", optionId: "run", name: "Run" }],
    });
  const chats = createChatSessions({
    ...hooks,
    launch: () => ({
      target: localAdapter(async (client, text) => {
        clients.push(client);
        if (clients.length === 3) started.resolve();
        await release.promise;
        return text;
      }),
      close() {},
    }),
  });
  try {
    const requests = [chat, { ...chat, owner: "other" }, { ...chat, chatId: "second" }].map(
      (id, i) => chats.answer(id, config, input("private " + i), run()),
    );
    await started.promise;
    await expect(chats.answer(chat, runtime, input("conflict"), run())).rejects.toThrow(
      "already running",
    );
    expect((await permission(clients[0]!, "foreign")).outcome.outcome).toBe("cancelled");
    expect((await permission(clients[0]!, "local")).outcome.outcome).toBe("selected");
    release.resolve();
    const replies = await Promise.all(requests);
    expect(replies.map((r) => r.answer)).toEqual(["private 0", "private 1", "private 2"]);
    expect((await permission(clients[0]!, "local")).outcome.outcome).toBe("cancelled");
  } finally {
    release.resolve();
    await chats.close();
  }
});

it("shares the chat tools across prompts while images and HTML belong to just one turn", async () => {
  const mcp = new Client({ name: "local", version: "1" });
  const visual = { title: "First", html: "<p>first</p>", height: 200 };
  const render = () => mcp.callTool({ name: "html_render", arguments: visual });
  const readThread = () => mcp.callTool({ name: "read_thread", arguments: {} });
  const view = (imageId = "photo") =>
    mcp.callTool({ name: "view_attachment", arguments: { imageId } });
  const downloading = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let late: ReturnType<typeof view>;
  let turns = 0;
  let created = 0;
  const fixture = agent({ name: "local" })
    .onRequest("initialize", () => ({
      protocolVersion: PROTOCOL_VERSION,
      agentCapabilities: { mcpCapabilities: { http: true } },
    }))
    .onRequest("session/new", async ({ params }) => {
      created++;
      const server = params.mcpServers[0];
      if (!server || !("url" in server)) throw new Error("Missing chat tools");
      await mcp.connect(new StreamableHTTPClientTransport(new URL(server.url)));
      expect((await render()).isError).toBe(true);
      return { sessionId: "local" };
    })
    .onRequest("session/prompt", async ({ client }) => {
      turns++;
      if (turns === 1) {
        expect((await render()).isError).toBeFalsy();
        expect((await mcp.callTool({ name: "panel_syntax", arguments: {} })).isError).toBeFalsy();
      }
      expect((await readThread()).content).toEqual([
        { type: "text", text: expect.stringContaining(turns === 1 ? "original" : "current") },
      ]);
      expect(Boolean((await view()).isError)).toBe(turns !== 2);
      if (turns === 2) {
        late = view("slow");
        await downloading.promise;
      }
      if (turns === 3) {
        release.resolve();
        expect((await late).isError).toBe(true);
      }
      await client.notify("session/update", {
        sessionId: "local",
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: String(turns) },
        },
      });
      return { stopReason: "end_turn" as const };
    });
  const chats = createChatSessions({ ...hooks, launch: () => ({ target: fixture, close() {} }) });
  try {
    const first = await chats.answer(
      chat,
      config,
      { ...input("publish"), snapshot: "original" },
      run(),
    );
    expect((await readThread()).isError).toBe(true);
    expect(first.visuals).toEqual([visual]);
    expect((await render()).isError).toBe(true);
    const second = await chats.answer(chat, config, input("inspect"), {
      ...run(),
      images: {
        ids: new Set(["photo", "slow"]),
        download: async (id) => {
          if (id === "slow") {
            downloading.resolve();
            await release.promise;
          }
          return new Response("pixels", { headers: { "Content-Type": "image/png" } });
        },
      },
    });
    expect(second.visuals).toBeUndefined();
    expect(second.answer).toBe("2");
    expect((await view()).isError).toBe(true);
    expect((await chats.answer(chat, config, input("next"), run())).work).toBeUndefined();
    expect(created).toBe(1);
  } finally {
    release.resolve();
    await mcp.close();
    await chats.close();
  }
});

it("evicts a dead adapter without replaying its prompt and releases idle sessions", async () => {
  const prompts: string[] = [];
  const reap = Promise.withResolvers<void>();
  const exit = Promise.withResolvers<number>();
  let starts = 0;
  let closes = 0;
  const chats = createChatSessions({
    ...hooks,
    idleMs: 20,
    launch: () => {
      starts++;
      return {
        exited: starts === 1 ? exit.promise : undefined,
        target: localAdapter(async (_, text) => {
          prompts.push(text);
          if (text === "side effect") {
            exit.resolve(1);
            await reap.promise;
          }
          return text;
        }),
        close: () => {
          closes++;
          if (closes === 2) reap.resolve();
        },
      };
    },
  });
  try {
    await chats.answer(chat, config, input("first"), run());
    await expect(chats.answer(chat, config, input("side effect"), run())).rejects.toThrow();
    expect(starts).toBe(1);
    expect((await chats.answer(chat, config, input("continue"), run())).answer).toBe("continue");
    await reap.promise;
    expect(prompts).toEqual(["first", "side effect", "continue"]);
    expect(closes).toBe(2);
    await chats.answer(chat, config, input("after idle"), run());
  } finally {
    await chats.close();
  }
  expect(starts).toBe(3);
  expect(closes).toBe(3);
});

it("closes app resources after a failed launch and interrupts a pending session on shutdown", async () => {
  const starting = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let closed = 0;
  const fixture = agent({ name: "slow" })
    .onRequest("initialize", () => ({ protocolVersion: PROTOCOL_VERSION, agentCapabilities: {} }))
    .onRequest("session/new", async () => {
      starting.resolve();
      await release.promise;
      return { sessionId: "slow" };
    });
  const chats = createChatSessions({
    ...hooks,
    createAgentApps: (id) => ({
      ...hooks.createAgentApps(id),
      close: () => {
        closed++;
      },
    }),
    launch: () => {
      if (!closed) throw new Error("Missing adapter");
      return { target: fixture, close: release.resolve };
    },
  });
  await expect(chats.answer(chat, config, input("launch"), run())).rejects.toThrow(
    "Missing adapter",
  );
  expect(closed).toBe(1);
  const pending = chats.answer(chat, config, input("retry"), run());
  await starting.promise;
  const rejected = expect(pending).rejects.toThrow();
  await chats.close();
  await rejected;
  expect(closed).toBe(2);
});

it("accepts an app-only reply and ignores tool steps outside the active session", async () => {
  const observed: string[] = [];
  const fixture = localAdapter(async (client) => {
    const tool = (sessionId: string) =>
      client.notify("session/update", {
        sessionId,
        update: { sessionUpdate: "tool_call", toolCallId: sessionId, title: "Lookup" },
      });
    await tool("unrelated");
    await tool("local");
    return "";
  });
  const chats = createChatSessions({
    ...hooks,
    createAgentApps: (id) => ({
      ...hooks.createAgentApps(id),
      observe(update) {
        if (update.sessionUpdate !== "tool_call") return;
        observed.push(update.toolCallId);
        return "opaque";
      },
    }),
    launch: () => ({ target: fixture, close() {} }),
  });
  try {
    const reply = await chats.answer(chat, config, input("open app"), run());
    expect(observed).toEqual(["local"]);
    expect(reply.answer).toBe("");
    expect(reply.work?.steps).toMatchObject([{ kind: "tool", id: "local", app: "opaque" }]);
  } finally {
    await chats.close();
  }
});
