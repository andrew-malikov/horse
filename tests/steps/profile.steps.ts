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
  await page.getByRole("menu").getByRole("button", { name: "Clear status" }).click();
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
