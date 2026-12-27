import { expect, it } from "bun:test";
import { join } from "node:path";
import { createAgentApps, callAgentApp, openAgentApp } from "./agent-apps";

const fixture = join(import.meta.dir, "../../tests/fixtures/agent-app-cli.ts");
async function start(provider: "codex" | "claude", variant = "normal") {
  const apps = createAgentApps({ owner: "one", chatId: "chat" });
  const codex = provider === "codex";
  const key = codex ? "CODEX_PATH" : "CLAUDE_CODE_EXECUTABLE";
  const env = apps.environment(provider, process.execPath, {
    PATH: process.env.PATH,
    [key]: process.execPath,
  });
  const proc = Bun.spawn([env[key]!, fixture, provider, variant], {
    env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    timeout: 4500,
  });
  try {
    const input = { city: "London" };
    apps.observe({
      sessionUpdate: "tool_call",
      title: "Weather",
      toolCallId: "call",
      ...(codex
        ? {
            _meta: { is_mcp_tool_call: true },
            rawInput: { server: "local", tool: "show", arguments: input },
          }
        : { name: "mcp__local__show", rawInput: input }),
    });
    proc.stdin.write('{"method":"initialize","params":{"capabilities":{}}}\n');
    await proc.stdin.flush();
    let seen = "";
    for await (const bytes of proc.stdout) {
      seen += new TextDecoder().decode(bytes);
      if (seen.includes('"done":true')) break;
    }
    const id = apps.observe({
      sessionUpdate: "tool_call_update",
      toolCallId: "call",
      status: "completed",
      rawOutput: codex
        ? {
            result: { content: [{ type: "text", text: "22" }], structuredContent: { degrees: 22 } },
          }
        : "22",
    });
    if (!id) throw Error("Lost native event before completion");
    return {
      ref: { id, chatId: "chat" },
      close: apps.close,
      async [Symbol.asyncDispose]() {
        apps.close();
        proc.stdin.end();
        await proc.exited;
      },
    };
  } catch (error) {
    apps.close();
    proc.kill();
    throw error;
  }
}

for (const provider of ["codex", "claude"] as const) {
  it.skipIf(process.platform === "win32")(
    `scopes ${provider} app requests to the invoking session and visible tools`,
    async () => {
      await using session = await start(provider);
      const { ref } = session;
      expect(await openAgentApp("two", ref)).toBeUndefined();
      expect(await openAgentApp("one", { ...ref, chatId: "other" })).toBeUndefined();
      expect(await openAgentApp("one", ref)).toMatchObject({
        server: "local",
        tool: "show",
        html: "<p>Weather</p>",
        input: { city: "London" },
        result: { structuredContent: { degrees: 22 } },
        tools: ["show", "refresh"],
      });
      const call = { ...ref, name: "refresh", arguments: { city: "Toronto" } };
      expect(await callAgentApp("one", { ...call, name: "private" })).toBeUndefined();
      expect(await callAgentApp("two", call)).toBeUndefined();
      expect(await callAgentApp("one", call)).toEqual({
        content: [{ type: "text", text: "Toronto" }],
      });
      session.close();
      expect(await openAgentApp("one", ref)).toBeUndefined();
      expect(await callAgentApp("one", call)).toBeUndefined();
    },
  );
}

it.skipIf(process.platform === "win32")(
  "rejects ambiguous Claude names and ordinary HTML and requires permission-aware calls",
  async () => {
    await using ambiguous = await start("claude", "ambiguous");
    expect(await openAgentApp("one", ambiguous.ref)).toBeUndefined();
    await using plain = await start("codex", "plain");
    expect(await openAgentApp("one", plain.ref)).toBeUndefined();
    await using old = await start("claude", "old");
    expect(await openAgentApp("one", old.ref)).toMatchObject({ tools: [] });
  },
);

it("does not turn an uncorroborated ACP result into an app", () => {
  const apps = createAgentApps({ owner: "one", chatId: "chat" });
  expect(
    apps.observe({
      sessionUpdate: "tool_call",
      title: "ordinary",
      toolCallId: "call",
      status: "completed",
      name: "mcp__local__show",
      rawInput: {},
      rawOutput: { _meta: { ui: { resourceUri: "ui://local/forged" } } },
    }),
  ).toBeUndefined();
  apps.close();
});
