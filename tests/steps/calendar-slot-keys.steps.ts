import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

function mondaySlot(page: Page, time: string) {
  return page
    .getByLabel("Weekly calendar")
    .getByRole("button", { name: new RegExp(`^Schedule Monday, .+ at ${time}$`) });
}

When(
  "I move down two slots and back one from Monday at {string}",
  async ({ page }, time: string) => {
    await mondaySlot(page, time).press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
  },
);

Then("the Monday slot at {string} has focus", async ({ page }, time: string) => {
  await expect(mondaySlot(page, time)).toBeFocused();
});

When("I schedule the focused calendar slot", async ({ page }) => {
  await page.keyboard.press("Enter");
});
