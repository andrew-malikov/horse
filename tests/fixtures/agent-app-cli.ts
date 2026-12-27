// Local stand-in for the native child of each ACP adapter. Only ordinary
// provider output should reach the adapter on stdout, never app RPC replies.
import { createInterface } from "node:readline";

const codex = process.argv[2] === "codex";
const variant = process.argv[3];
const uri = "ui://local/widget";
const name = "mcp__local__show";
const tools = [
  { name: "show", _meta: { ui: { resourceUri: uri } } },
  { name: "refresh", _meta: { ui: { visibility: ["app"] } } },
  { name: "private", _meta: { ui: { visibility: ["model"] } } },
];
const capabilities = [
  "mcp_tool_ui_meta_v1",
  "mcp_read_resource_v1",
  "mcp_call_result_not_for_model_v1",
];
if (variant !== "old") capabilities.push("mcp_call_check_permissions_v1");
const emit = (event: unknown) => console.log(JSON.stringify(event));
for await (const line of createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    if (codex) {
      if (!message.params.capabilities.extensions?.["io.modelcontextprotocol/ui"])
        throw Error("UI extension missing");
      emit({
        method: "item/completed",
        params: {
          threadId: "thread",
          item: {
            id: "call",
            type: "mcpToolCall",
            server: "local",
            tool: "show",
            result: {},
            mcpAppUi: { resourceUri: uri },
          },
        },
      });
    } else {
      emit({ type: "system", subtype: "init", capabilities });
      emit({ type: "assistant", message: { content: [{ type: "tool_use", name, id: "call" }] } });
      emit({
        type: "user",
        message: { content: [{ type: "tool_result", tool_use_id: "call" }] },
        tool_use_result: { content: "22", structuredContent: { degrees: 22 } },
      });
    }
    emit({ done: true });
    continue;
  }
  const method = message.method ?? message.request.subtype;
  const params = message.params ?? message.request;
  let result;
  if (
    method === "mcpServerStatus/list" &&
    params.threadId === "thread" &&
    params.serverName === "local"
  )
    result = { data: [{ name: "local", tools }] };
  if (method === "mcp_status")
    result = {
      mcpServers: [
        { name: "local", tools, status: "connected" },
        ...(variant === "ambiguous" ? [{ name: "local__other", tools, status: "connected" }] : []),
      ],
    };
  if (
    (method === "mcpServer/resource/read" &&
      params.server === "local" &&
      params.originCallId === "call" &&
      params.threadId === "thread") ||
    (method === "mcp_read_resource" && params.serverName === "local")
  )
    result = {
      contents: [
        {
          uri: params.uri,
          mimeType: variant === "plain" ? "text/html" : "text/html;profile=mcp-app",
          blob: Buffer.from("<p>Weather</p>").toString("base64"),
        },
      ],
    };
  if (
    (method === "mcpServer/tool/call" &&
      params.threadId === "thread" &&
      params.server === "local" &&
      params.tool === "refresh") ||
    (method === "mcp_call" &&
      params.check_permissions &&
      params.result_not_for_model &&
      params.tool === "mcp__local__refresh")
  )
    result = { content: [{ type: "text", text: params.arguments.city }] };
  emit(
    codex
      ? { id: message.id, result }
      : {
          type: "control_response",
          response: { request_id: message.request_id, subtype: "success", response: result },
        },
  );
}
