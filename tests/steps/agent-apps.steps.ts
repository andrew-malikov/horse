import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { activePane, open } from "./chat";

const { Given, When, Then } = createBdd();
const content = (page: Page) => page.frameLocator('iframe[title="weather"]').frameLocator("iframe");

const html = `<button>Refresh</button><button>Ask</button><output></output>
<script>
const post = (method, params, id) => parent.postMessage({ jsonrpc:'2.0', method, params, id }, '*');
const out = document.querySelector('output');
if (Object.getOwnPropertyNames(window).some(name=>name.startsWith("__electrobun"))) throw Error("Exposed host bridge");
let city;
onmessage = ({data}) => {
  if (data.id === 1) {
    post("ui/notifications/initialized");
    post("ui/notifications/size-changed", {height: 190});
    post("horse/logout", {}, 2);
  }
  if (data.method === "ui/notifications/tool-input") city = data.params.arguments.city;
  if (data.method === "ui/notifications/tool-result") out.value = city + " " + data.params.structuredContent.degrees;
  if (data.id === 2 && data.error?.code === -32601) out.value += " isolated";
  if (data.id === 3) out.value = data.error ? "Declined" : data.result.content[0].text;
};
document.querySelector('button').onclick = () => post("tools/call", {name:"refresh",arguments:{city}}, 3);
document.querySelectorAll('button')[1].onclick = () => post("ui/message", {role:"user",content:[{type:"text",text:"What about tomorrow?"}]}, 4);
try { top.document.title; } catch {
  post("ui/initialize", {protocolVersion:"2026-01-26",appInfo:{name:"test",version:"1"},appCapabilities:{}}, 1);
}
</script>`;

async function openChat(page: Page, expired: boolean) {
  let chatId = "";
  let calls = 0;
  await open(page, {
    ...mockBackend(),
    ask: async ({ messageId, text }) => {
      if (chatId)
        return {
          answer:
            messageId === chatId && text === "What about tomorrow?"
              ? "Sunny tomorrow."
              : "Wrong chat",
        };
      chatId = messageId;
      return {
        answer: expired ? "" : "Today's weather",
        work: {
          startedAt: 1,
          finishedAt: 2,
          steps: [{ kind: "tool", id: "1", app: "widget", title: "Weather", status: "completed" }],
        },
      };
    },
    openAgentApp: async (ref) =>
      !expired && ref.chatId === chatId && ref.id === "widget"
        ? {
            server: "example",
            tool: "weather",
            html,
            input: { city: "London" },
            result: { content: [], structuredContent: { degrees: 20 } },
            tools: ["refresh"],
          }
        : undefined,
    callAgentApp: async (call) => {
      calls++;
      return { content: [{ type: "text", text: `${call.name} ${call.arguments.city} #${calls}` }] };
    },
  });
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  await page.getByRole("button", { name: "Summarize the discussion" }).click();
}
Given("a private agent tool returned an MCP App", async ({ page }) => openChat(page, false));
Given("a private chat has only an expired app result", async ({ page }) => openChat(page, true));
Then("the completed tool is visible without an app", async ({ page }) => {
  await expect(page.getByText(/Weather\s*Completed/)).toBeVisible();
  await expect(page.getByText("Completed", { exact: true })).toBeVisible();
  await expect(page.locator('iframe[title="weather"]')).toHaveCount(0);
});
Then("the app receives its inputs and result in isolation", async ({ page }) => {
  await expect(content(page).locator("output")).toHaveText("London 20 isolated");
  await expect(page.locator('iframe[title="weather"]')).toHaveCSS("height", "190px");
});
When("I expand the app and return", async ({ page }) => {
  await page.getByRole("button", { name: "Full screen", exact: true }).click();
  await page.getByRole("button", { name: "Exit full screen" }).click();
  await expect(content(page).locator("output")).toHaveText("London 20 isolated");
});
When("I decline its first tool request and allow the second", async ({ page }) => {
  const refresh = content(page).getByRole("button", { name: "Refresh" });
  await refresh.click();
  await expect(page.getByRole("alert")).toContainText("London");
  await page.getByRole("button", { name: "Decline", exact: true }).click();
  await expect(content(page).locator("output")).toHaveText("Declined");
  await refresh.click();
  await page.getByRole("button", { name: "Allow once" }).click();
});
Then("the app receives only the approved result", async ({ page }) => {
  await expect(content(page).locator("output")).toHaveText("refresh London #1");
});
Then("the app can send a message to this chat after approval", async ({ page }) => {
  await content(page).getByRole("button", { name: "Ask" }).click();
  await expect(page.getByRole("alert")).toContainText("What about tomorrow?");
  await expect(page.getByText("Sunny tomorrow.")).toHaveCount(0);
  await page.getByRole("button", { name: "Allow once" }).click();
  await expect(page.getByText("Sunny tomorrow.")).toBeVisible();
});
