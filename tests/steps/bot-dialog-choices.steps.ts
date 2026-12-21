import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("the bot requests delivery options", async ({ page }) => {
  await page.evaluate(() => {
    window.horseSubmitDialog = async ({ submission }) => {
      if (submission.destination !== "team")
        return { errors: { destination: "Choose a team destination" } };
      if (
        !Array.isArray(submission.formats) ||
        submission.formats.join(",") !== "html,pdf" ||
        submission.notify !== "false"
      )
        return { error: "Incorrect delivery options" };
      return {};
    };
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: {
          type: "botDialog",
          request: {
            trigger_id: "delivery-options",
            channelId: "town-square",
            url: "callback",
            dialog: {
              title: "Delivery options",
              elements: [
                {
                  name: "destination",
                  display_name: "Destination",
                  type: "select",
                  default: "personal",
                  options: [
                    { text: "Personal", value: "personal" },
                    { text: "Team", value: "team" },
                  ],
                },
                {
                  name: "formats",
                  display_name: "Formats",
                  type: "select",
                  multiselect: true,
                  default: "html",
                  help_text: "Choose one or more",
                  options: [
                    { text: "HTML", value: "html" },
                    { text: "PDF", value: "pdf" },
                  ],
                },
                { name: "notify", display_name: "Notify", type: "bool" },
              ],
            },
          },
        },
      }),
    );
  });
});

Then("I can correct the destination without losing my selected formats", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Delivery options" });
  const formats = dialog.getByRole("listbox");
  await expect(formats).toHaveValues(["html"]);
  await formats.selectOption(["html", "pdf"]);
  const submit = dialog.getByRole("button", { name: "Submit" });
  await submit.click();
  await expect(dialog.getByRole("alert")).toHaveText("Choose a team destination");
  await expect(formats).toHaveValues(["html", "pdf"]);
  await dialog.getByRole("combobox").selectOption("team");
  await submit.click();
  await expect(dialog).toBeHidden();
});
