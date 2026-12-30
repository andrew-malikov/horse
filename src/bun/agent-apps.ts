/* oxlint-disable no-underscore-dangle -- ACP and MCP both specify _meta on the wire. */
import type { SessionUpdate, ToolCallUpdate } from "@agentclientprotocol/sdk";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import type { AppCall, AppRef, AppView } from "@shared/agent-app";
import { z } from "zod";
import { appTransport, type NativeCall, type Request } from "./agent-app-transport";

const object = z.record(z.string(), z.unknown());
const inventory = z.array(
  z.object({
    name: z.string(),
    status: z.string().optional(),
    environmentId: z.string().nullish(),
    tools: z.array(
      z.object({
        name: z.string(),
        _meta: z
          .object({
            ui: z
              .object({
                resourceUri: z.string().optional(),
                visibility: z.array(z.string()).optional(),
              })
              .optional(),
            "ui/resourceUri": z.string().optional(),
          })
          .nullish(),
      }),
    ),
  }),
);
const resource = z.object({
  contents: z.array(
    z.object({
      uri: z.string(),
      mimeType: z.string().optional(),
      text: z.string().optional(),
      blob: z.string().optional(),
    }),
  ),
});
function documentFor(response: unknown, uri: string) {
  const entry = resource
    .parse(response)
    .contents.find(
      (c) =>
        c.uri === uri &&
        c.mimeType?.toLowerCase().replaceAll(/\s/g, "") === "text/html;profile=mcp-app",
    );
  if (!entry) return;
  const max = 5 * 1024 * 1024;
  if (entry.blob && entry.blob.length > Math.ceil(max / 3) * 4) return;
  const html = entry.text ?? Buffer.from(entry.blob ?? "", "base64").toString("utf8");
  if (html.trim() && Buffer.byteLength(html) <= max) return html;
}

const normalized = (name: string) => name.replace(/[^a-zA-Z0-9_-]/g, "_");
function prefix(server: string) {
  const name = normalized(server);
  return (
    "mcp__" +
    (server.startsWith("claude.ai ") ? name.replace(/_+/g, "_").replace(/^_|_$/g, "") : name) +
    "__"
  );
}

// Resolve names from the live catalog. A normalized Claude name is not a
// unique server identifier, and neither app HTML nor tool output is authority.
async function binding(event: NativeCall, request: Request) {
  if ("threadId" in event) {
    const { threadId, server, environmentId, connectorId, call, tool, uri } = event;
    const scope = { threadId, server, environmentId };
    return {
      server,
      tool,
      uri,
      read: () =>
        request("mcpServer/resource/read", { ...scope, originCallId: call, connectorId, uri }),
      async catalog() {
        // A single hosted server can multiplex multiple accounts/connectors.
        if (connectorId || server === "codex_apps") return [];
        const data = inventory.parse(
          await request("mcpServerStatus/list", {
            threadId,
            serverName: server,
            environmentId,
            detail: "toolsAndAuthOnly",
          }),
        );
        return (
          data.find(
            (s) => s.name === server && (s.environmentId ?? null) === (environmentId ?? null),
          )?.tools ?? []
        );
      },
      call: (name: string, args: unknown) =>
        request("mcpServer/tool/call", { ...scope, tool: name, arguments: args }),
    };
  }
  const servers = inventory.parse(await request("mcp_status"));
  const matches = servers.filter((s) => event.name.startsWith(prefix(s.name)));
  const [match] = matches;
  if (!match || matches.length !== 1 || match.status !== "connected") return;
  const server = match.name;
  const base = prefix(server);
  if (servers.some((s) => s !== match && prefix(s.name).startsWith(base))) return;
  const counts = Object.groupBy(match.tools, (tool) => normalized(tool.name));
  const unique = match.tools.filter((t) => counts[normalized(t.name)]?.length === 1);
  const source = unique.find((t) => base + normalized(t.name) === event.name);
  if (!source) return;
  const uri = source._meta?.ui?.resourceUri ?? source._meta?.["ui/resourceUri"];
  return {
    server,
    tool: source.name,
    uri,
    read: () => request("mcp_read_resource", { serverName: server, uri }),
    async catalog() {
      return event.capabilities.includes("mcp_call_check_permissions_v1") &&
        event.capabilities.includes("mcp_call_result_not_for_model_v1")
        ? unique
        : [];
    },
    call: (name: string, args: unknown) =>
      request("mcp_call", {
        tool: base + normalized(name),
        arguments: args,
        check_permissions: true,
        result_not_for_model: true,
      }),
  };
}

type App = {
  owner: string;
  chatId: string;
  open: () => Promise<AppView | undefined>;
  call: (call: AppCall) => Promise<unknown>;
};
const active = new Map<string, App>();
export async function openAgentApp(owner: string, { chatId, id }: AppRef) {
  const app = active.get(id);
  if (app?.owner !== owner || app.chatId !== chatId) return;
  const view = await app.open();
  if (active.get(id) === app) return view;
}
export async function callAgentApp(owner: string, call: AppCall) {
  const app = active.get(call.id);
  if (
    app?.owner !== owner ||
    app.chatId !== call.chatId ||
    !object.safeParse(call.arguments).success ||
    JSON.stringify(call.arguments).length > 64000
  )
    return;
  const result = CallToolResultSchema.safeParse(await app.call(call).catch(() => undefined));
  if (active.get(call.id) === app && result.success) return result.data;
}

async function toolsFor(source: NonNullable<Awaited<ReturnType<typeof binding>>>) {
  const tools = await source.catalog();
  return tools.filter((t) => t._meta?.ui?.visibility?.includes("app") ?? true).map((t) => t.name);
}

function toolResult(raw: unknown) {
  const fields = object.safeParse(raw).data;
  const content = fields?.content ?? raw;
  return CallToolResultSchema.parse({
    content: typeof content === "string" ? [{ type: "text", text: content }] : content,
    structuredContent: fields?.structuredContent ?? undefined,
    _meta: fields?._meta ?? undefined,
  });
}

type ToolInput = { name?: string; input: Record<string, unknown> };

function mergeInput(update: ToolCallUpdate, previous?: ToolInput): ToolInput | undefined {
  if (!previous && !update._meta?.is_mcp_tool_call && !update.name?.startsWith("mcp__")) return;
  return {
    name: update.name ?? previous?.name,
    input: object.safeParse(update.rawInput).data ?? previous?.input ?? {},
  };
}

function matchCall(event: NativeCall, { name, input }: ToolInput, rawOutput: unknown) {
  if ("threadId" in event) {
    if (event.server !== input.server || event.tool !== input.tool) return;
    return {
      input: object.safeParse(input.arguments).data ?? {},
      output: object.safeParse(rawOutput).data?.result,
    };
  }
  if (event.name === name) return { input, output: event.result ?? rawOutput };
}

export function createAgentApps({ chatId, owner }: { chatId: string; owner: string }) {
  let transport: ReturnType<typeof appTransport>;
  const inputs = new Map<string, ToolInput>();
  const native = new Map<string, { event: NativeCall; request: Request }>();
  const ids = new Set<string>();

  function register(
    event: NativeCall,
    request: Request,
    input: Record<string, unknown>,
    output: unknown,
  ) {
    const id = crypto.randomUUID();
    let view: Promise<AppView | undefined> | undefined;
    async function load() {
      const source = await binding(event, request);
      if (!source?.uri?.startsWith("ui://")) return;
      const html = documentFor(await source.read(), source.uri);
      if (!html || !ids.has(id)) return;
      return {
        server: source.server,
        tool: source.tool,
        html,
        input,
        result: toolResult(output),
        tools: await toolsFor(source).catch(() => []),
      };
    }
    ids.add(id);
    active.set(id, {
      owner,
      chatId,
      open: () =>
        (view ??= load()
          .catch(() => undefined)
          .then((app) => {
            if (!app) {
              ids.delete(id);
              active.delete(id);
            }
            return app;
          })),
      async call({ name, arguments: args }) {
        const app = await view;
        if (!app?.tools.includes(name)) return;
        const source = await binding(event, request);
        if (
          source?.server !== app.server ||
          source.tool !== app.tool ||
          !(await toolsFor(source)).includes(name) ||
          !ids.has(id)
        )
          return;
        return source.call(name, args);
      },
    });
    return id;
  }

  return {
    environment(provider: "codex" | "claude", executable: string, env: NodeJS.ProcessEnv) {
      try {
        transport = appTransport(provider, executable, env, (event, request) => {
          native.set(event.call, { event, request });
        });
      } catch {
        // Unknown adapter layout or unavailable helper. Keep ACP chat usable.
      }
      return transport?.env ?? env;
    },
    observe(update: SessionUpdate): string | undefined {
      if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update")
        return;
      const key = update.toolCallId;
      const received = mergeInput(update, inputs.get(key));
      if (update.status !== "completed" && update.status !== "failed") {
        if (received) inputs.set(key, received);
        return;
      }
      const pair = native.get(key);
      inputs.delete(key);
      native.delete(key);
      if (!pair || !received || update.status === "failed") return;
      const call = matchCall(pair.event, received, update.rawOutput);
      if (call) return register(pair.event, pair.request, call.input, call.output);
    },
    close() {
      for (const id of ids) active.delete(id);
      ids.clear();
      inputs.clear();
      native.clear();
      transport?.close();
      transport = undefined;
    },
  };
}
