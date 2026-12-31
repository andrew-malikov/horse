// Executed by the ACP adapter in place of its usual CLI. Keep the adapter's
// pipes intact and route only our own request IDs back over the private socket.
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
import { createInterface } from "node:readline";
import { once } from "node:events";

const { codex, command, socket, original } = JSON.parse(process.env.HORSE_APP_RELAY);
delete process.env.HORSE_APP_RELAY;
const key = codex ? "CODEX_PATH" : "CLAUDE_CODE_EXECUTABLE";
if (original) process.env[key] = original;
else delete process.env[key];

const args = process.argv.slice(2);
if (codex && !original) args.unshift(command);
const cli = spawn(codex && !original ? process.execPath : command, args, {
  stdio: ["pipe", "pipe", "inherit"],
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => cli.kill(signal));
cli.on("close", (code) => process.exit(code ?? 1));
cli.stdin.on("error", () => {});
const host = createConnection(socket);
host.on("error", () => host.destroy());
const pending = new Map();
const write = (line) => cli.stdin.write(line + "\n");
const send = (value) => !host.destroyed && host.write(JSON.stringify(value) + "\n");
async function lines(input, receive) {
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      // Preserve non-protocol output too.
    }
    // Each pipe is ordered independently. Do not let ACP overtake a native
    // completion on the other pipe, even for a large structured result.
    // oxlint-disable-next-line no-await-in-loop -- Preserve protocol order.
    await receive(message, line);
  }
}

lines(process.stdin, (message, line) => {
  if (codex && message?.method === "initialize" && message.params?.capabilities) {
    const extensions = (message.params.capabilities.extensions ??= {});
    extensions["io.modelcontextprotocol/ui"] = { mimeTypes: ["text/html;profile=mcp-app"] };
    write(JSON.stringify(message));
  } else write(line);
}).finally(() => cli.stdin.end());

let observed;
function report(event) {
  if (host.destroyed) return;
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 1000);
    observed = (id) => {
      if (id !== event.call) return;
      clearTimeout(timer);
      resolve();
    };
    send(event);
  });
}

lines(host, (message, line) => {
  if (message?.observed) return observed?.(message.observed);
  const id = codex ? message?.id : message?.request_id;
  if (!id) return;
  pending.set(id, codex ? message.method : message.request.subtype);
  write(line);
}).catch(() => host.destroy());

let capabilities = [];
const calls = new Map();
lines(cli.stdout, async (message, line) => {
  const reply = codex ? message : message?.type === "control_response" && message.response;
  const id = codex ? reply?.id : reply?.request_id;
  if (pending.has(id) && !reply.method) {
    const method = pending.get(id);
    pending.delete(id);
    let value = codex ? reply.result : reply.response;
    // Keep server configs (including URLs and headers) inside the harness.
    if (method === "mcp_status" || method === "mcpServerStatus/list") {
      const list = codex ? value?.data : value?.mcpServers;
      value = list?.map(({ name, status, tools, environmentId }) => ({
        name,
        status,
        tools: Object.values(tools ?? {}),
        environmentId,
      }));
    }
    send({ id, value });
    return;
  }
  if (codex && message?.method === "item/completed") {
    const { item, threadId } = message.params;
    if (item?.type === "mcpToolCall" && item.result && !item.error) {
      const uri =
        item.mcpAppUi?.resourceUri ?? item.mcpAppResourceUri ?? item.appContext?.resourceUri;
      if (uri)
        await report({
          call: item.id,
          threadId,
          server: item.server,
          tool: item.tool,
          environmentId: item.environmentId,
          connectorId: item.appContext?.connectorId,
          uri,
        });
    }
  } else if (!codex && message?.type === "system" && message.subtype === "init") {
    capabilities = message.capabilities ?? [];
  } else if (!codex && Array.isArray(message?.message?.content)) {
    for (const block of message.message.content) {
      if (block.type === "tool_use" && block.name?.startsWith("mcp__"))
        calls.set(block.id, block.name);
      if (block.type === "tool_result" && calls.has(block.tool_use_id)) {
        const call = block.tool_use_id;
        const name = calls.get(call);
        calls.delete(call);
        if (
          !block.is_error &&
          capabilities.includes("mcp_tool_ui_meta_v1") &&
          capabilities.includes("mcp_read_resource_v1")
        ) {
          // oxlint-disable-next-line no-await-in-loop -- Report each result in message order.
          await report({ call, name, capabilities, result: message.tool_use_result });
        }
      }
    }
  }
  if (!process.stdout.write(line + "\n")) await once(process.stdout, "drain");
});
