import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { activePane, open } from "./chat";

const { Given, When, Then } = createBdd();

const reviewUrl = "https://gitlab.example/team/horse/-/merge_requests/7";

Given("a merge request with a write-only approval token", async ({ page }) => {
  const backend = mockBackend();
  await backend.gitlab({ server: "https://gitlab.example" });
  let sha = "first";
  await open(page, {
    ...backend,
    messages: async (params) => {
      const result = await backend.messages(params);
      if (params.threadId !== "t1" || params.cursor) return result;
      const last = result.messages.at(-1)!;
      return {
        ...result,
        messages: [
          ...result.messages,
          { ...last, id: "review", at: last.at + 1, text: `[Review Horse](${reviewUrl})` },
        ],
      };
    },
    previewMR: async (href) => ({
      ...(await backend.previewMR(href)),
      state: "opened",
      approvalSha: sha,
    }),
    setMRApproval: async (request) => {
      expect(request.href).toBe(reviewUrl);
      expect(request.sha).toBe(sha);
      if (!request.approved) {
        sha = "next";
        throw new Error("Forbidden");
      }
    },
  });
});

When("I approve the linked merge request", async ({ page }) => {
  await activePane(page)
    .getByRole("button", { name: /Review Horse/ })
    .click();
  await expect(page.getByLabel("GitLab merge request")).toContainText("Pipeline success");
  await page.getByRole("button", { name: "Blindprove" }).click();
});

Then("the refreshed preview lets me rethink my approval", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Rethink" })).toBeEnabled();
});

When("GitLab refuses to remove my approval", async ({ page }) => {
  await page.getByRole("button", { name: "Rethink" }).click();
  await expect(page.getByRole("alert")).toContainText("Couldn’t unapprove");
});

Then("refreshing after a push offers approval for the new revision", async ({ page }) => {
  await page.getByRole("button", { name: "Refresh MR preview" }).click();
  await expect(page.getByRole("button", { name: "Blindprove" })).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

When("I create a design review preset", async ({ page }) => {
  await page.getByRole("option", { name: "New review preset" }).click();
  await page.getByLabel("Preset name").fill("Design review");
  await page.getByRole("combobox", { name: "Channel" }).selectOption("design");
  await page.getByLabel("Message template").fill("Review {{repo}} change {{title}}");
  await page.getByRole("button", { name: "Create preset" }).click();
});

Then("a link from another GitLab server keeps the preset in edit mode", async ({ page }) => {
  await page.getByPlaceholder("Paste a GitLab").fill(reviewUrl.replace("gitlab.", "other."));
  await expect(page.getByRole("option", { name: /Design review/ })).toContainText("Edit");
});

When("I select the preset with the configured merge request link", async ({ page }) => {
  await page.getByPlaceholder("Paste a GitLab").fill(reviewUrl);
  await page.getByRole("option", { name: /Design review.*Draft/ }).click();
});

Then("the design composer contains the prepared review", async ({ page }) => {
  const design = activePane(page).getByRole("region", { name: "~design", exact: true });
  await expect(design.getByRole("textbox", { name: "Reply" })).toContainText(
    "Review horse change Example merge request",
  );
});
