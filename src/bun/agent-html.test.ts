import { expect, it } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import type { AgentVisual } from "@domain/agent";
import { registerHtmlTools } from "./agent-html";

async function tools() {
  const identity = { name: "test", version: "1" };
  const server = new McpServer(identity);
  const client = new Client(identity);
  const visuals: AgentVisual[] = [];
  let turn = new AbortController();
  registerHtmlTools(server, () => ({
    signal: turn.signal,
    publish: (visual) => visuals.push(visual),
  }));
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  return {
    visuals,
    stop: () => turn.abort(),
    next: () => {
      turn = new AbortController();
    },
    async call(name: string, args: Record<string, unknown>) {
      const result = await client.callTool({ name, arguments: args }, undefined, {
        timeout: 120000,
      });
      return CallToolResultSchema.parse(result);
    },
    async [Symbol.asyncDispose]() {
      await client.close();
      await server.close();
    },
  };
}

it("previews responsive HTML offline, reporting layout and script errors without publishing", async () => {
  await using session = await tools();
  let requests = 0;
  const host = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => {
      requests++;
      return new Response();
    },
  });
  try {
    const reply = await session.call("html_preview", {
      width: 360,
      theme: "light",
      html: `<style>body{margin:0}div{height:99px;width:450px}
        @media (max-width:400px) and (prefers-color-scheme:light){div{height:173px}}</style>
        <div>Fixture</div><script>
        fetch("${host.url}").catch(()=>{});
        try { top.document.body; console.warn("host exposed"); } catch {}
        try { localStorage.length; console.warn("storage exposed"); } catch {}
        throw new Error("fixture error")
        </script>`,
    });
    const [report, image] = reply.content;
    if (report?.type !== "text" || image?.type !== "image") throw Error(JSON.stringify(reply));
    const data = JSON.parse(report.text);
    expect(data).toMatchObject({ width: 360, contentHeight: 173, capturedHeight: 173 });
    expect(data.diagnostics.join(" ")).toMatch(/fixture error/);
    expect(data.diagnostics.join(" ")).toMatch(/overflow/);
    expect(data.diagnostics.join(" ")).not.toMatch(/exposed/);
    expect(requests).toBe(0);
    expect(Buffer.from(image.data, "base64").subarray(0, 3).toString("hex")).toBe("ffd8ff");
    expect(session.visuals).toEqual([]);
  } finally {
    await host.stop(true);
  }
}, 125000);

it("publishes in order, rejects oversized HTML and scopes publication limits to the live turn", async () => {
  await using session = await tools();
  const first = { title: "A", html: "<b>A</b>", height: 200 };
  const second = { title: "B", html: "<b>B</b>", height: 380 };
  const publish = (visual: AgentVisual) => session.call("html_render", visual);
  await publish(first);
  await publish(second);
  expect((await publish({ ...first, html: "語".repeat(100000) })).isError).toBe(true);
  expect(session.visuals).toEqual([first, second]);
  const large = { ...first, html: "b".repeat(250000) };
  await publish(large);
  await publish(large);
  expect((await publish(large)).isError).toBe(true);
  session.stop();
  expect((await publish(first)).isError).toBe(true);
  expect(session.visuals).toHaveLength(4);
  session.next();
  await publish(large);
  expect(session.visuals).toHaveLength(5);
});
