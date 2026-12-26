import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { activePane, messageMenu, messageRow, threadSheet } from "./chat";

const { When, Then } = createBdd();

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

When("I open the agent panel from the message menu on {string}", async ({ page }, text: string) => {
  await messageMenu(page, text).press("Enter");
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.type("ask");
  await expect(page.getByRole("menuitem", { name: "Ask the agent" })).toBeFocused();
  await page.keyboard.press("Enter");
});

Then("the agent input in {string} has focus", async ({ page }, text: string) => {
  await expect(messageRow(page, text).getByRole("textbox", { name: "Ask agent" })).toBeFocused();
});

When(
  "I ask the agent {string} about the message {string}",
  async ({ page }, question: string, text: string) => {
    const message = messageRow(page, text);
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
  await expect(activePane(page).locator("[data-message-id]")).toHaveCount(count);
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

Then("focus returns to the message menu on {string}", async ({ page }, text: string) => {
  await expect(messageRow(page, text).getByRole("textbox", { name: "Ask agent" })).toHaveCount(0);
  await expect(messageMenu(page, text)).toBeFocused();
});
