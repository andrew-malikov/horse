import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I open my profile", async ({ page }) => {
  await page.getByRole("button", { name: "Profile" }).click();
});

When("I choose {string} in my profile", async ({ page }, name: string) => {
  await page
    .getByRole("menu")
    .getByRole("menuitem", { name })
    .or(page.getByRole("menu").getByRole("menuitemcheckbox", { name }))
    .click();
});

When("I clear my custom status", async ({ page }) => {
  await page.getByRole("button", { name: "Edit custom status" }).click();
  await page.getByRole("button", { name: "Clear status" }).click();
});

Then("my profile shows {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("menu")).toContainText(text);
});

Then("my profile does not show {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("menu")).not.toContainText(text);
});

Then("my status is {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("menuitemcheckbox", { name, checked: true })).toBeVisible();
});

When("I open my custom status with the keyboard", async ({ page }) => {
  await page.getByRole("button", { name: "Edit custom status" }).press("Enter");
  await expect(page.getByLabel("Status message")).toBeFocused();
});

When(
  "I save {string} with the {string} emoji for one hour",
  async ({ page }, text: string, emoji: string) => {
    const message = page.getByLabel("Status message");
    await expect(message).toBeFocused();
    await message.pressSequentially(text);
    await page.getByRole("button", { name: "Choose status emoji" }).click();
    await page.getByRole("combobox", { name: "Search emoji" }).fill(emoji);
    await page.getByRole("option", { name: emoji, exact: true }).click();
    await page.getByRole("combobox", { name: "Clear after" }).click();
    await page.getByRole("option", { name: "1 hour" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
  },
);

When(
  "I change my status message from {string} to {string}",
  async ({ page }, before: string, after: string) => {
    const input = page.getByLabel("Status message");
    await expect(input).toHaveValue(before);
    await input.fill(after);
    await input.press("Enter");
  },
);

When("I add a one-hour {string} preset", async ({ page }, text: string) => {
  await page.getByLabel("Status message").fill(text);
  await page.getByRole("combobox", { name: "Clear after" }).click();
  await page.getByRole("option", { name: "1 hour" }).click();
  await page.getByRole("button", { name: "Save as preset" }).click();
  await expect(page.getByRole("button", { name: "Preset saved" })).toBeDisabled();
});

When("I use the {string} preset at noon", async ({ page }, text: string) => {
  await page.clock.setFixedTime(new Date(2026, 5, 15, 12));
  await page.getByRole("button", { name: `Use ${text} preset` }).click();
});

Then("my custom status expires at one in the afternoon", async ({ page }) => {
  const time = await page.evaluate(() =>
    new Date(2026, 5, 15, 13).toLocaleTimeString(undefined, { timeStyle: "short" }),
  );
  await expect(page.getByRole("combobox", { name: "Clear after" })).toContainText("Until " + time);
});

When("I remove the {string} preset", async ({ page }, text: string) => {
  await page.getByRole("button", { name: `Remove ${text} preset` }).click();
  await expect(page.getByRole("button", { name: `Use ${text} preset` })).toHaveCount(0);
});

Then("the status editor shows {string}", async ({ page }, text: string) => {
  await expect(
    page.getByRole("dialog", { name: "Custom status" }).getByLabel("Status message"),
  ).toHaveValue(text);
});

When("I select {string} for custom status availability", async ({ page }, name: string) => {
  await page.getByRole("combobox", { name: "Availability" }).click();
  await page.getByRole("option", { name, exact: true }).click();
});

When("I save my custom status for one hour at noon", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 5, 15, 12));
  await page.getByRole("combobox", { name: "Clear after" }).click();
  await page.getByRole("option", { name: "1 hour" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
});

Then("Do Not Disturb ends at one in the afternoon", async ({ page }) => {
  const time = await page.evaluate(() =>
    new Date(2026, 5, 15, 13).toLocaleTimeString(undefined, { timeStyle: "short" }),
  );
  await expect(page.getByRole("menuitem", { name: /Do Not Disturb/ })).toContainText(
    "Until " + time,
  );
});
