import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

import { mockBackend } from "@bun/mock";

const { Given, When, Then } = createBdd();

const open = async (page: Page, backend: ReturnType<typeof mockBackend>) => {
  await Promise.all(
    Object.entries(backend).map(([name, call]) =>
      page.exposeFunction(`horse${name[0]!.toUpperCase()}${name.slice(1)}`, call),
    ),
  );
  await page.goto("/");
};

Given("the app is open", ({ page }) => open(page, mockBackend()));

Given("Mattermost is not set up", ({ page }) => open(page, mockBackend({ server: "", token: "" })));

When("I open the thread {string}", async ({ page }, text: string) => {
  await page
    .getByRole("navigation", { name: "Threads" })
    .getByRole("button", { name: text })
    .click();
});

When("I reply {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).fill(text);
  await page.getByRole("textbox", { name: "Reply" }).press("Enter");
});

Then("I see the message {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("listitem").filter({ hasText: text })).toBeVisible();
});

Then(
  "the message {string} shows the image {string}",
  async ({ page }, text: string, name: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByRole("img", { name })).toBeVisible();
  },
);

Then(
  "the message {string} has {int} {string} reactions",
  async ({ page }, text: string, count: number, emoji: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByLabel("Reactions")).toContainText(`${emoji} ${count}`);
  },
);

When(
  "I ask the agent {string} about the message {string}",
  async ({ page }, question: string, text: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await message.hover();
    await message.getByRole("button", { name: /Ask agent/ }).click();
    await message.getByRole("textbox", { name: "Ask agent" }).fill(question);
    await message.getByRole("textbox", { name: "Ask agent" }).press("Enter");
  },
);

Then("the agent answers below that message", async ({ page }) => {
  const area = page.getByRole("region", { name: /Agent on/ });
  await expect(area).toHaveAttribute("aria-busy", "true");
  await expect(area).toContainText("A real agent would answer here");
});

Then("the thread still has {int} messages", async ({ page }, count: number) => {
  await expect(page.locator("main").getByRole("listitem")).toHaveCount(count);
});

When("I follow up with {string}", async ({ page }, question: string) => {
  const input = page.getByRole("region", { name: /Agent on/ }).getByRole("textbox");
  await expect(input).toBeEnabled();
  await input.fill(question);
  await input.press("Enter");
});

Then(
  "the agent conversation shows {string} and {string}",
  async ({ page }, first: string, second: string) => {
    const area = page.getByRole("region", { name: /Agent on/ });
    await expect(area).toHaveAttribute("aria-busy", "false");
    await expect(area).toContainText(`You asked "${first}"`);
    await expect(area).toContainText(`You asked "${second}"`);
  },
);

When("I toggle the agent conversation", async ({ page }) => {
  await page.getByRole("button", { name: /Agent conversation/ }).click();
});

Then("I do not see the agent conversation", async ({ page }) => {
  await expect(page.getByRole("region", { name: /Agent on/ })).toHaveCount(0);
});

Then("the agent conversation shows {string}", async ({ page }, question: string) => {
  await expect(page.getByRole("region", { name: /Agent on/ })).toContainText(question);
});

When("I show the {string} list", async ({ page }, name: string) => {
  await page.getByRole("radio", { name }).click();
});

Then("I see the channel {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("navigation", { name: "Channels" }).getByText(name)).toBeVisible();
});
