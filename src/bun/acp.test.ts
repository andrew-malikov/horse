import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { agent, PROTOCOL_VERSION } from "@agentclientprotocol/sdk";
import { expect, it } from "bun:test";
import { homedir } from "node:os";
import { adapterEnvironment, routeSession } from "./acp";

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
      return { stopReason: "cancelled" as const };
    });
  const chunks: string[] = [];
  const answer = routeSession(fixture, "/", { ...runtime, aiModel: "" }, "what changed?", {
    signal: controller.signal,
    onText: (text) => {
      chunks.push(text);
      controller.abort(new Error("Stopped"));
    },
  });
  await expect(answer).rejects.toThrow("Stopped");
  expect(chunks).toEqual(["Here is"]);
  expect(await stopped.promise).toBe("chat");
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
      const view = (imageId: string) =>
        client.callTool({ name: "view_attachment", arguments: { imageId } });
      expect((await view("other-thread")).isError).toBe(true);
      expect(downloads).toEqual([]);
      expect((await view("photo")).content).toEqual([
        { type: "image", mimeType: "image/png", data: Buffer.from("pixels").toString("base64") },
      ]);
      expect((await view("login")).isError).toBe(true);
      const permission = (name: string) =>
        ctx.client.request("session/request_permission", {
          sessionId: "chat",
          toolCall: { toolCallId: "call", name },
          options: [{ kind: "allow_once", optionId: "once", name: "Allow once" }],
        });
      expect((await permission("mcp__horse_images__view_attachment")).outcome.outcome).toBe(
        "selected",
      );
      expect((await permission("shell")).outcome.outcome).toBe("cancelled");
      await client.close();
      return { stopReason: "end_turn" as const };
    });
  await routeSession(fixture, "/", { ...runtime, aiModel: "" }, "What's in the picture?", {
    signal: new AbortController().signal,
    onText: () => {},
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
  expect(downloads).toEqual(["photo", "login"]);
  await expect(fetch(endpoint!)).rejects.toThrow();
});
