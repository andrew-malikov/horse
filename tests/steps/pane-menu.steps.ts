import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { activePane } from "./chat";

const { When, Then } = createBdd();

When("I choose {string} from the pane menu for {string}", async ({ page }, action, title) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator("main header").getByTitle(title).click({ button: "right" });
  await page.evaluate((label) => window.horseSelectMenu([label]), action);
});

Then("the pane titled {string} is active", async ({ page }, title) => {
  await expect(activePane(page).locator(":scope > header").getByTitle(title)).toBeVisible();
});

Then("the pane {string} is closed", async ({ page }, title) => {
  await expect(page.locator("main header").getByTitle(title)).toHaveCount(0);
});
