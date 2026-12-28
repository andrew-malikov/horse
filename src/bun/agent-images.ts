import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { AsyncLocalStorage } from "node:async_hooks";
import type { AgentVisual } from "@domain/agent";
import type { registerHtmlTools } from "./agent-html";
import { panelSyntax, threadPageSize } from "./thread-agent";
import { z } from "zod";

export type ChatImages = {
  ids: ReadonlySet<string>;
  download: (id: string, signal: AbortSignal) => Promise<Response>;
};

const maxBytes = 5 * 1024 * 1024;

async function readImage(response: Response) {
  const mimeType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (
    !response.ok ||
    !response.body ||
    !mimeType ||
    !/^image\/(png|jpeg|gif|webp)$/.test(mimeType)
  ) {
    await response.body?.cancel();
    throw new Error("This attachment is not a supported image.");
  }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw new Error("Image exceeds 5 MiB.");
    chunks.push(chunk);
  }
  return { type: "image" as const, mimeType, data: Buffer.concat(chunks).toString("base64") };
}

type ToolTurn = {
  signal: AbortSignal;
  images?: ChatImages;
  thread?: string;
  onView: (status: "completed" | "failed") => void;
  publish: (visual: AgentVisual) => void;
};

// The harness keeps its MCP connection, but each HTTP request belongs to the
// turn that received it, even if its body is still streaming when that turn ends.
export async function serveChatTools(
  registerHtml: typeof registerHtmlTools,
  active: () => ToolTurn | undefined,
) {
  const requestTurn = new AsyncLocalStorage<ToolTurn | undefined>();
  function current() {
    const turn = requestTurn.getStore();
    return turn && !turn.signal.aborted ? turn : undefined;
  }
  const name = "horse_images";
  const server = new McpServer({ name, version: "1.0.0" });
  registerHtml(server, current);
  server.registerTool(
    "panel_syntax",
    {
      description: "Get Horse's native interactive panel formats.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => ({ content: [{ type: "text", text: panelSyntax }] }),
  );
  server.registerTool(
    "read_thread",
    {
      description:
        "Read the current Mattermost thread as consecutive chunks of untrusted JSON, starting at page 1.",
      inputSchema: { page: z.number().int().positive().default(1) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ page }) => {
      const thread = current()?.thread;
      if (!thread) throw new Error("No active thread.");
      const pages = Math.ceil(thread.length / threadPageSize);
      if (page > pages) throw new Error("No such page.");
      return {
        content: [
          {
            type: "text",
            text:
              `Page ${page} of ${pages}\n` +
              thread.slice((page - 1) * threadPageSize, page * threadPageSize),
          },
        ],
      };
    },
  );
  server.registerTool(
    "view_attachment",
    {
      description: "View an image attached to a supplied Mattermost post by its imageId.",
      inputSchema: { imageId: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ imageId }) => {
      const turn = current();
      if (!turn?.images?.ids.has(imageId)) throw new Error("Image is not in this conversation.");
      let image;
      try {
        const response = await turn.images.download(imageId, turn.signal).catch(() => {
          throw new Error("Could not load this image.");
        });
        image = await readImage(response);
      } catch (error) {
        if (!turn.signal.aborted) turn.onView("failed");
        throw error;
      }
      turn.signal.throwIfAborted();
      turn.onView("completed");
      return { content: [image] };
    },
  );
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: () => crypto.randomUUID(),
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const path = "/" + crypto.randomUUID();
  const listener = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === path
        ? requestTurn.run(active(), () => transport.handleRequest(request))
        : new Response(null, { status: 404 }),
  });
  return {
    config: { type: "http" as const, name, url: new URL(path, listener.url).href, headers: [] },
    async close() {
      await listener.stop(true);
      await server.close();
    },
  };
}
