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

When("the bot requests a deployment review", async ({ page }) => {
  await page.evaluate(() => {
    window.horseSubmitDialog = async ({ submission }) =>
      submission.target === "prod" && submission.reviewer === "alice"
        ? {}
        : { error: "Incorrect deployment request" };
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: {
          type: "botDialog",
          request: {
            trigger_id: "deploy",
            channelId: "town-square",
            url: "callback",
            dialog: {
              title: "Request deployment",
              submit_label: "Request approval",
              elements: [
                {
                  name: "target",
                  display_name: "Environment",
                  type: "radio",
                  default: "staging",
                  options: [
                    { text: "Staging", value: "staging" },
                    { text: "Production", value: "prod" },
                  ],
                },
                {
                  name: "reviewer",
                  display_name: "Reviewer",
                  type: "select",
                  data_source: "users",
                  placeholder: "Choose a reviewer",
                },
              ],
            },
          },
        },
      }),
    );
  });
});

Then("I can choose a missing reviewer without losing the deployment target", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Request deployment" });
  const submit = dialog.getByRole("button", { name: "Request approval" });
  await dialog.getByRole("radio", { name: /Staging/ }).press("ArrowRight");
  await submit.click();
  await expect(dialog.getByRole("alert")).toHaveText("Select an option.");
  await expect(dialog.getByRole("button", { name: "Reviewer" })).toBeFocused();
  await page.keyboard.press("Enter");
  const search = page.getByRole("combobox", { name: "Reviewer" });
  await search.fill("alice");
  await expect(page.getByRole("option", { name: /Alice Liddell/ })).toBeVisible();
  await search.press("Enter");
  await expect(dialog.getByRole("alert")).toBeHidden();
  await submit.click();
  await expect(dialog).toBeHidden();
});
