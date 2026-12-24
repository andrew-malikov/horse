import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I try to save an insecure GitLab address", async ({ page }) => {
  await page.getByRole("contentinfo").getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "GitLab", exact: true }).click();
  await page.getByLabel("GitLab server").fill("http://git.example");
  await page.getByRole("button", { name: "Save", exact: true }).click();
});

Then("GitLab settings explain the HTTPS requirement", async ({ page }) => {
  await expect(page.getByText(/Enter an HTTPS server URL/)).toBeVisible();
});

When("I correct the GitLab address and supply a token", async ({ page }) => {
  await page.getByLabel("GitLab server").fill("https://git.example/forge/");
  await page.getByLabel("Access token (optional)").fill("fixture-token");
  await page.getByRole("button", { name: "Save", exact: true }).click();
});

Then("the GitLab address is saved without displaying the token", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Settings / GitLab" });
  await expect(dialog.getByRole("status")).toHaveText("Saved");
  await expect(dialog.getByLabel("GitLab server")).toHaveValue("https://git.example/forge");
  await expect(dialog.getByLabel("Access token (optional)")).toHaveValue("");
  await expect(dialog.getByLabel("Remove saved token")).toBeEnabled();
});

When("I choose a second reviewer using the arrow keys", async ({ page }) => {
  await page.getByRole("option", { name: "New review preset" }).click();
  const mentions = page.getByRole("combobox", { name: /Mentions/ });
  await mentions.fill("@carol, @");
  const people = page.getByRole("listbox", { name: "Mention", exact: true });
  await expect(people.getByRole("option", { name: /@alice/ })).toBeVisible();
  await mentions.press("ArrowUp");
  await mentions.press("ArrowDown");
  await mentions.press("ArrowDown");
  await expect(people.getByRole("option", { selected: true })).toContainText("@bob");
  await mentions.press("Enter");
});

Then("both reviewers remain in the preset editor", async ({ page }) => {
  await expect(page.getByRole("combobox", { name: /Mentions/ })).toHaveValue("@carol, @bob, ");
  await expect(page.getByRole("listbox", { name: "Mention", exact: true })).toBeHidden();
});

When("I add a review group by typing an underscored prefix", async ({ page }) => {
  await page.getByRole("option", { name: "New review preset" }).click();
  await page.getByRole("combobox", { name: "Channel" }).selectOption("design");
  const mentions = page.getByRole("combobox", { name: /Mentions/ });
  await mentions.fill("@carol @release_");
  await page.getByRole("option", { name: /@release_duty/ }).click();
});

Then("the preset mentions both the reviewer and the group", async ({ page }) => {
  await expect(page.getByRole("combobox", { name: /Mentions/ })).toHaveValue(
    "@carol @release_duty, ",
  );
});
