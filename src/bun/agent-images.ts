import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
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

// One private endpoint per ACP turn. Never expose Mattermost credentials or preview URLs.
export async function serveChatImages({ ids, download }: ChatImages, signal: AbortSignal) {
  const name = "horse_images";
  const server = new McpServer({ name, version: "1.0.0" });
  server.registerTool(
    "view_attachment",
    {
      description: "View an image attached to a supplied Mattermost post by its imageId.",
      inputSchema: { imageId: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ imageId }) => {
      signal.throwIfAborted();
      if (!ids.has(imageId)) throw new Error("Image is not in this conversation.");
      const response = await download(imageId, signal).catch(() => {
        throw new Error("Could not load this image.");
      });
      return { content: [await readImage(response)] };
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
      new URL(request.url).pathname === path && !signal.aborted
        ? transport.handleRequest(request)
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
