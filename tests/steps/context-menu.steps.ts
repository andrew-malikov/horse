import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { editBox, threadButton } from "./chat";
const { When } = createBdd();

When(
  "I right-click the thread {string} and move it to {string}",
  async ({ page }, thread, space) => {
    await threadButton(page, thread).click({ button: "right" });
    await page.evaluate(
      (destination) => window.horseSelectMenu(["Move to space", destination]),
      space,
    );
  },
);
When("I right-click {string} and choose {string}", async ({ page }, text, action) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("main").getByText(text, { exact: true }).click({ button: "right" });
  await page.evaluate((label) => window.horseSelectMenu([label]), action);
  if (action === "Edit message") await expect(editBox(page)).toBeFocused();
});

When("I select the label {string} and copy it by right-clicking", async ({ page }, text) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const link = page.getByRole("link", { name: text, exact: true });
  await link.evaluate((element) => window.getSelection()?.selectAllChildren(element));
  await link.click({ button: "right" });
  await page.evaluate(() => window.horseSelectMenu(["Copy"]));
});
