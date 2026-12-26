import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { activePane } from "./chat";

const { When, Then } = createBdd();
When(
  "I select {string} from the bot menu {string}",
  async ({ page }, label: string, name: string) => {
    await page.getByRole("button", { name }).click();
    await page.getByRole("combobox").fill(label);
    await page.getByRole("option", { name: label }).click();
  },
);

When("the bot asks for a group", async ({ page }) => {
  await page.evaluate(() => {
    window.horseSubmitDialog = async ({ submission }) =>
      submission.group === "Support" ? {} : { errors: { group: "Unknown group" } };
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: {
          type: "botDialog",
          request: {
            trigger_id: "search",
            channelId: "town-square",
            url: "callback",
            dialog: {
              title: "Поиск группы",
              submit_label: "Найти",
              elements: [
                { name: "group", type: "text", display_name: "Имя группы", min_length: 2 },
              ],
            },
          },
        },
      }),
    );
  });
});

Then("I can correct the group and submit the search", async ({ page }) => {
  const dialog = page.getByRole("form", { name: "Поиск группы" });
  const field = dialog.getByRole("textbox", { name: /Имя группы/ });
  await field.fill("Typo");
  await dialog.getByRole("button", { name: "Найти" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Unknown group");
  await expect(field).toHaveValue("Typo");
  await field.fill("Support");
  await field.press("Enter");
  await expect(dialog).toBeHidden();
});

When("I dismiss the bot prompt", async ({ page }) => {
  const input = page.getByRole("textbox", { name: "Имя группы" });
  await expect(input).toBeFocused();
  await input.press("Escape");
  await expect(activePane(page).getByRole("textbox", { name: "Reply" })).toBeFocused();
});
