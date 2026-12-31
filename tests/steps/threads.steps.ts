import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { activePane, messageMenu, messageRow, open, threadButton, threadSheet } from "./chat";

const { Given, When, Then } = createBdd();

When("I hover over the thread reply box", async ({ page }) => {
  await threadSheet(page).getByRole("textbox", { name: "Reply in thread" }).hover();
});

When("I hover over the text {string}", async ({ page }, text: string) => {
  await page.getByText(text, { exact: true }).hover();
});

Then("the joined reply {string} hides its message menu button", async ({ page }, text: string) => {
  await expect(messageMenu(page, text)).toHaveCSS("opacity", "0");
});

Then("the joined reply {string} shows its message menu button", async ({ page }, text: string) => {
  await expect(messageMenu(page, text)).toHaveCSS("opacity", "1");
});

Given("the app is open with the design thread outside the loaded sidebar lists", ({ page }) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    threads: async (query) => {
      const result = await backend.threads(query);
      return { ...result, threads: result.threads.filter((thread) => thread.channel !== "design") };
    },
  });
});

Given("a direct message has consecutive replies by the same author", ({ page }) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    messages: async (params) => {
      const result = await backend.messages(params);
      const last = result.messages.find((post) => post.text === "deploy-fix");
      if (!last) return result;
      return {
        ...result,
        messages: result.messages.map((post) => {
          if (post.id === last.id)
            return Object.assign({}, post, { text: "```text\ndeploy-fix\n```" });
          if (post.text !== "Sure, which branch?") return post;
          return Object.assign({}, last, {
            id: post.id,
            at: last.at - 1000,
            text: "It's on this branch:",
          });
        }),
      };
    },
  });
});

When("I open the thread {string}", async ({ page }, text: string) => {
  await page
    .getByRole("navigation", { name: "Threads" })
    .getByRole("button", { name: text })
    .click();
});

When("I reply {string}", async ({ page }, text: string) => {
  const reply = activePane(page).getByRole("textbox", { name: "Reply" });
  await reply.fill(text);
  await reply.press("Enter");
});

Then("there is no new messages divider", async ({ page }) => {
  await expect(activePane(page).getByRole("separator", { name: "New messages" })).toHaveCount(0);
});

Then(
  "the thread header shows {string} and {string}",
  async ({ page }, name: string, count: string) => {
    const header = activePane(page).locator(":scope > header");
    await expect(header.getByText(name, { exact: true })).toBeVisible();
    await expect(header.getByText(count, { exact: true })).toBeVisible();
  },
);

async function threadAction(page: Page, name: string) {
  const header = activePane(page).locator(":scope > header");
  const button = header.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button;
  // Let the previous dropdown finish closing before reopening it.
  await expect(page.getByRole("menu", { includeHidden: true })).toHaveCount(0);
  await header.getByRole("button", { name: /^Manage / }).click();
  return page.getByRole("menuitem", { name, exact: true });
}

When("I click the thread header button {string}", async ({ page }, name: string) => {
  await (await threadAction(page, name)).click();
});

Then("the thread header has an {string} button", async ({ page }, name: string) => {
  await expect(await threadAction(page, name)).toBeVisible();
  if (await page.getByRole("menu").isVisible()) await page.keyboard.press("Escape");
});

When("I start a thread from the message menu on {string}", async ({ page }, text: string) => {
  await messageMenu(page, text).click();
  await page.getByRole("menuitem", { name: "Reply", exact: true }).click();
});

Then("I see the thread {string}", async ({ page }, text: string) => {
  await expect(threadButton(page, text)).toBeVisible();
});

Then("I do not see the thread {string}", async ({ page }, text: string) => {
  await expect(threadButton(page, text)).toHaveCount(0);
});

When("I show more threads in the {string} space", async ({ page }, name: string) => {
  await page.getByRole("radio", { name, exact: true }).click();
  await page.getByRole("button", { name: "More threads" }).click();
});

When("I dismiss the emoji picker with Escape", async ({ page }) => {
  await expect(page.getByRole("combobox", { name: "Search emoji" })).toBeFocused();
  await page.keyboard.press("Escape");
});

Then("the thread reply box has focus", async ({ page }) => {
  await expect(threadSheet(page).getByRole("textbox", { name: "Reply in thread" })).toBeFocused();
});

When("I dismiss mention suggestions with Escape", async ({ page }) => {
  await page.keyboard.type("@al");
  const suggestions = page.getByRole("listbox", { name: "Mention" });
  await expect(suggestions).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(suggestions).toBeHidden();
});

When("I reply with a link to {string}", async ({ page }, text) => {
  await messageRow(page, text).getByRole("button", { name: "Reply with message link" }).click();
});

When(/^I (?:show|hide) the settled threads$/, async ({ page }) => {
  await page.getByRole("button", { name: "Settled", exact: true }).click();
});
