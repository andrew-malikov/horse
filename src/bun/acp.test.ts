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
