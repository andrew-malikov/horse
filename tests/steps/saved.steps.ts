import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { messageMenu } from "./chat";

const { When, Then } = createBdd();

const savedList = (page: Page) => page.getByRole("dialog", { name: "Saved" });

const paneAction = (page: Page, title: string, name: string) =>
  page.locator("main header").filter({ hasText: title }).getByRole("button", { name, exact: true });

When("I load more saved messages", ({ page }) =>
  savedList(page).getByRole("button", { name: "More saved messages" }).click(),
);

Then(
  "the saved messages show {string} before {string}",
  async ({ page }, first: string, second: string) => {
    await expect(savedList(page).getByRole("option")).toContainText([first, second]);
  },
);

When("I open the saved message {string}", ({ page }, name: string) =>
  savedList(page).getByRole("option", { name }).click(),
);

When("I choose {string} on {string}", async ({ page }, action, text) => {
  await messageMenu(page, text).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
});

When("I unsave {string} from Saved", async ({ page }, text) => {
  const row = savedList(page).getByRole("option").filter({ hasText: text }).locator("..");
  await row.getByRole("button", { name: "Unsave message" }).click();
  await expect(row).toHaveCount(0);
});

When("I select {string} in Saved", async ({ page }, text) => {
  await savedList(page).getByRole("option", { name: text }).click();
});

When("I Shift-click {string} in Saved", async ({ page }, text) => {
  await savedList(page)
    .getByRole("option", { name: text })
    .click({ modifiers: ["Shift"] });
});

Then("Saved is empty", async ({ page }) => {
  await expect(savedList(page).getByText("No saved messages.")).toBeVisible();
});

Then("I can see all three conversation panes", async ({ page }) => {
  const panes = page.locator("main section[aria-label]");
  await expect(panes).toHaveCount(3);
  await Promise.all(
    (await panes.all()).map((pane) => expect(pane).toBeInViewport({ ratio: 0.95 })),
  );
});

When(
  "I click {string} in the pane titled {string}",
  async ({ page }, name: string, title: string) => {
    await paneAction(page, title, name).click();
  },
);

Then("the pane titled {string} offers {string}", async ({ page }, title: string, name: string) => {
  await expect(paneAction(page, title, name)).toBeVisible();
});
