import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When } = createBdd();

When(
  "I choose {string} from the palette menu for {string}",
  async ({ page }, action: string, text: string) => {
    if (action.startsWith("Copy"))
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const row = page.getByRole("option").filter({ hasText: text });
    await row.click({ button: "right" });
    await expect(row).toBeVisible();
    await page.evaluate((label) => window.horseSelectMenu([label]), action);
  },
);
