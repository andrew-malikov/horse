import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I press Shift twice", async ({ page }) => {
  await page.keyboard.press("Shift");
  await page.keyboard.press("Shift");
});

When("I run the command {string}", async ({ page }, name: string) => {
  await page.getByRole("option", { name }).click();
});

Then("I see the settings {string}", async ({ page }, section: string) => {
  await expect(page.getByRole("dialog", { name: `Settings / ${section}` })).toBeVisible();
});

When("I choose the {string} theme", async ({ page }, theme: string) => {
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: theme }).click();
});

Then("the app is light", async ({ page }) => {
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

When(
  "I connect to {string} with the token {string}",
  async ({ page }, server: string, token: string) => {
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Mattermost" }).click();
    await dialog.getByLabel("Server").fill(server);
    await dialog.getByLabel("Token").fill(token);
    await dialog.getByRole("button", { name: "Connect" }).click();
    await expect(dialog.getByRole("button", { name: "Connect" })).toBeEnabled();
  },
);

When("I reopen the settings", async ({ page }) => {
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Shift");
  await page.keyboard.press("Shift");
  await page.getByRole("option", { name: "Settings" }).click();
});

Then("the Mattermost server is {string}", async ({ page }, server: string) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Mattermost" }).click();
  await expect(dialog.getByLabel("Server")).toHaveValue(server);
});

When("I click {string}", async ({ page }, name: string) => {
  await page.getByRole("button", { name }).click();
});

When("I turn on debug logging", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Advanced" }).click();
  await dialog.getByLabel("Debug logging").check();
});

Then("debug logging is on", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Advanced" }).click();
  await expect(dialog.getByLabel("Debug logging")).toBeChecked();
});

Then("the settings say {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(text);
});
