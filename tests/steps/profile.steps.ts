import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { setTimeFields } from "./date-time-picker";

const { Given, When, Then } = createBdd();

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
});

Then("the status message has focus", async ({ page }) => {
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
    await page.getByRole("combobox", { name: "Duration" }).click();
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
  await page.getByRole("combobox", { name: "Duration" }).click();
  await page.getByRole("option", { name: "1 hour" }).click();
  await page.getByRole("button", { name: "Save as preset" }).click();
  await expect(page.getByRole("button", { name: "Preset saved" })).toBeDisabled();
});

When("I use the {string} preset at noon", async ({ page }, text: string) => {
  await page.clock.setFixedTime(new Date(2026, 5, 15, 12));
  await page.getByRole("button", { name: `Use ${text} preset` }).click();
});

Then("my custom status expires at {int}:{int}", async ({ page }, hour: number, minute: number) => {
  const time = await page.evaluate(
    ([h, m]) => new Date(2026, 5, 15, h, m).toLocaleTimeString(undefined, { timeStyle: "short" }),
    [hour, minute] as const,
  );
  await expect(page.getByRole("combobox", { name: "Duration" })).toContainText("Until " + time);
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
  await page.getByRole("combobox", { name: "Duration" }).click();
  await page.getByRole("option", { name: "1 hour" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
});

Then("Do Not Disturb ends at {int}:{int}", async ({ page }, hour: number, minute: number) => {
  const time = await page.evaluate(
    ([h, m]) => new Date(2026, 5, 15, h, m).toLocaleTimeString(undefined, { timeStyle: "short" }),
    [hour, minute] as const,
  );
  await expect(page.getByRole("menuitem", { name: /Do Not Disturb/ })).toContainText(
    "Until " + time,
  );
});

Given("it is noon", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 5, 15, 12));
});

When("I choose a custom end time", async ({ page }) => {
  await page.getByRole("combobox", { name: "Duration" }).click();
  await page.getByRole("option", { name: "Custom…" }).click();
});

Then("I cannot save a status that ends in the past", async ({ page }) => {
  await setTimeFields(page, "11:30");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save as preset" })).toBeDisabled();
});

When(
  "I save my custom status until {int}:{int}",
  async ({ page }, hour: number, minute: number) => {
    await setTimeFields(page, `${hour}:${minute}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
  },
);
