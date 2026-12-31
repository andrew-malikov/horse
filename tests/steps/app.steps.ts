import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { open } from "./chat";

const { Given, When, Then } = createBdd();

Given("the app is open", ({ page }) => open(page, mockBackend()));

Then("focus returns to {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("button", { name, exact: true })).toBeFocused();
});

When("I reload the app", async ({ page }) => {
  await page.reload();
});

When("I press Escape", ({ page }) => page.keyboard.press("Escape"));

When("I set the window width to {int}", async ({ page }, width: number) => {
  await page.setViewportSize({ width, height: 850 });
});
