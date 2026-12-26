import { expect, type Locator } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

async function choose(target: Locator, action: string) {
  const page = target.page();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await target.click({ button: "right" });
  await page.evaluate((label) => window.horseSelectMenu([label]), action);
}

When("I use {string} on the inbox row {string}", ({ page }, action, subject) =>
  choose(page.getByRole("region", { name: "Inbox" }).getByText(subject, { exact: true }), action),
);

When("I close {string} from its email header menu", ({ page }, subject) =>
  choose(
    page
      .getByRole("region", { name: "Open emails" })
      .getByRole("button", { name: subject, exact: true }),
    "Close email",
  ),
);

Then("the email {string} is closed", async ({ page }, subject) => {
  await expect(page.getByRole("article", { name: subject })).toHaveCount(0);
});

When("I use {string} on today's event {string}", ({ page }, action, title) =>
  choose(
    page.getByRole("region", { name: "Daily timeline" }).getByRole("button", { name: title }),
    action,
  ),
);

Then("the event {string} is closed", async ({ page }, title) => {
  await expect(page.getByRole("dialog", { name: title })).toHaveCount(0);
});
