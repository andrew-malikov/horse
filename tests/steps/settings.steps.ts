import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { open, openCommandPalette } from "./chat";

const { Given, When, Then } = createBdd();

When("I press Shift twice", ({ page }) => openCommandPalette(page));

When("I run the command {string}", async ({ page }, name: string) => {
  await page.getByRole("option", { name }).click();
});

When("I run the command {string} with the keyboard", async ({ page }, name: string) => {
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("combobox");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await search.fill(name);
  await expect(dialog.getByRole("option", { name, exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await search.press("Enter");
});

Then("the command bar excludes {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("dialog").getByRole("option", { name, exact: true })).toHaveCount(0);
});

Then("the move picker shows {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("dialog", { name: "Move thread" }).getByText(text)).toBeVisible();
});

Then("I see the settings {string}", async ({ page }, section: string) => {
  await expect(page.getByRole("dialog", { name: `Settings / ${section}` })).toBeVisible();
});

const settingsSearch = (page: Page) => page.getByRole("combobox", { name: "Search settings" });

When("I open settings in a narrow window", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.getByRole("contentinfo").getByRole("button", { name: "Settings" }).click();
});

Then("I can search settings", async ({ page }) => {
  await expect(settingsSearch(page)).toBeFocused();
});

When("I search settings for {string} and press Enter", async ({ page }, query: string) => {
  await settingsSearch(page).fill(query);
  await settingsSearch(page).press("Enter");
});

When("I go back to the settings index", async ({ page }) => {
  await page.getByRole("dialog").getByRole("button", { name: "Settings", exact: true }).click();
});

When("I press Escape in settings", async ({ page }) => {
  await page.keyboard.press("Escape");
});

When("I close settings", async ({ page }) => {
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
});

When("I open the settings section {string}", async ({ page }, section: string) => {
  await page.getByRole("option", { name: section }).click();
});

When("I choose the {string} theme", async ({ page }, theme: string) => {
  await page.getByRole("button", { name: theme, exact: true }).click();
});

Then("the app is light", async ({ page }) => {
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

When(
  "I connect to {string} with the token {string}",
  async ({ page }, server: string, token: string) => {
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("option", { name: "Mattermost" }).click();
    await dialog.getByLabel("Server").fill(server);
    await dialog.getByRole("button", { name: "Use a token" }).click();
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
  await dialog.getByRole("option", { name: "Mattermost" }).click();
  await expect(dialog.getByLabel("Server")).toHaveValue(server);
});

When("I click {string}", async ({ page }, name: string) => {
  await page.getByRole("button", { name }).click();
});

When("I turn on debug logging", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("option", { name: "Advanced" }).click();
  await dialog.getByLabel("Debug logging").check();
});

Then("debug logging is on", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("option", { name: "Advanced" }).click();
  await expect(dialog.getByLabel("Debug logging")).toBeChecked();
});

Then("the settings say {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(text);
});

When("I sign in through {string}", async ({ page }, server: string) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Server").fill(server);
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(dialog.getByText(/Signed in as @/)).toContainText(server);
});

Then("the connection settings show a signed-in account without errors", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Settings / Mattermost" });
  await expect(dialog.getByText(/Signed in as @/)).toBeVisible();
  await expect(dialog.getByRole("status")).toBeEmpty();
});

Then(
  "the {string} command shows a shortcut containing {string}",
  async ({ page }, command: string, key: string) => {
    const option = page.getByRole("option", { name: command, exact: true });
    await expect(option.locator("kbd")).toContainText(key);
  },
);

Given("the server rejects the token", ({ page }) =>
  open(page, {
    ...mockBackend(),
    connect: async () => {
      throw new Error("Invalid token");
    },
  }),
);

Given("Mattermost is not set up", ({ page }) => open(page, mockBackend({ server: "", token: "" })));
