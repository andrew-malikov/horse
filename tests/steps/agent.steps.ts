import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "@bun/mock";
import { open, activePane, threadSheet } from "./chat";

const { Given, When, Then } = createBdd();

Then("the thread still has {int} messages", async ({ page }, count: number) => {
  await expect(activePane(page).locator("[data-message-id]")).toHaveCount(count);
});

When("I ask about the whole thread", async ({ page }) => {
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  await page.getByRole("button", { name: "List action items" }).click();
  await expect(page.getByRole("checkbox", { name: "Open the PR" })).toBeVisible();
});

Then("the thread and the private chat are side by side", async ({ page }) => {
  const pane = activePane(page);
  const chat = pane.getByRole("complementary", { name: "Private thread chat" });
  const thread = pane.locator("[data-history]").first();
  await expect
    .poll(async () => (await chat.boundingBox())!.x - (await thread.boundingBox())!.x)
    .toBeGreaterThan(300);
});

When("I start a second chat and write a private draft", async ({ page }) => {
  await page.getByRole("button", { name: "New private chat" }).click();
  await page.getByRole("textbox", { name: "Private question" }).fill("A separate question");
});

Then("my second private draft is docked under the thread", async ({ page }) => {
  const pane = activePane(page);
  await expect(pane.getByRole("textbox", { name: "Private question" })).toHaveValue(
    "A separate question",
  );
  await expect
    .poll(
      async () =>
        (await pane.getByRole("complementary", { name: "Private thread chat" }).boundingBox())!.y -
        (await pane.locator("[data-history]").first().boundingBox())!.y,
    )
    .toBeGreaterThan(100);
});
When("I insert one action from the first chat", async ({ page }) => {
  await page.getByRole("button", { name: "List action items" }).first().click();
  await page.getByRole("checkbox", { name: "Check the release" }).uncheck();
  await page.getByRole("button", { name: "Insert into reply" }).click();
});
Then("only that action is in the reply draft", async ({ page }) => {
  await expect(activePane(page).locator("[contenteditable=true]")).toHaveText("- Open the PR");
});

When("I open thread chat from the reply sheet", async ({ page }) => {
  await threadSheet(page).getByRole("button", { name: "Ask about this thread" }).click();
});
Then("the agent sees the deploy thread", async ({ page }) => {
  const chat = activePane(page).getByRole("complementary", { name: "Private thread chat" });
  await expect(activePane(page).getByText("deploy-fix", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "List action items" }).click();
  await expect(chat.getByTitle("Show source message").first()).toHaveText("alice");
});
When("I follow the first action source with a draft", async ({ page }) => {
  await page.getByRole("textbox", { name: "Private question" }).fill("When is this due?");
  await page.getByTitle("Show source message").first().click();
});
Then("I can read the build question alongside my private draft", async ({ page }) => {
  await expect(activePane(page).locator('[data-message-id="t1"]')).toBeInViewport();
  await expect(page.getByRole("textbox", { name: "Private question" })).toHaveValue(
    "When is this due?",
  );
});

Given("the agent can report its model and effort", async ({ page }) => {
  await open(page, {
    ...mockBackend(),
    routingOptions: async (model, provider) => ({
      models: provider === "claude" ? [{ value: "sonnet", name: "Sonnet" }] : [],
      efforts: model === "sonnet" ? [{ value: "high", name: "High" }] : [],
    }),
    ask: async ({ chat }) => [chat.provider, chat.model, chat.effort].filter(Boolean).join(" / "),
  });
});
When("I open two chats with different providers", async ({ page }) => {
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  const input = chat.getByRole("textbox");
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  await input.fill("First question");
  await input.press("Enter");
  await expect(chat.getByText("codex", { exact: true })).toBeVisible();
  await chat.getByRole("button", { name: "New private chat" }).click();
  for (const [button, item] of [
    ["Provider and model", "Claude"],
    ["Provider and model", "Sonnet"],
    ["Reasoning effort", "High"],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- Each choice supplies the next menu.
    await chat.getByRole("button", { name: button }).click();
    // oxlint-disable-next-line no-await-in-loop -- Choose the entry before reopening the menu.
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  }
  await input.fill("Second question");
  await input.press("Enter");
  await expect(chat.getByText("claude / sonnet / high")).toBeVisible();
});
Then("the first chat still uses the original provider", async ({ page }) => {
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  await chat.getByRole("button", { name: "First question" }).click();
  await expect(chat.getByRole("button", { name: "Provider and model" })).toHaveText("Codex");
  await expect(chat.getByText("claude / sonnet / high")).not.toBeVisible();
});
