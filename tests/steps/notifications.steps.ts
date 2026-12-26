import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

Then("Dave's notification shows the emoji", async ({ page }) => {
  const notice = page.getByRole("button", { name: /Dave mentioned you/ });
  await expect(notice).toContainText("Feels odd at first");
  await expect(notice).not.toContainText("####");
  await expect(notice.getByRole("img", { name: ":ship_it:" })).toBeVisible();
  await expect(notice).toContainText("⚡ :unknown_emoji:");
});

When("Dave mentions me in the design thread", async ({ page }) => {
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: {
          type: "notification",
          notification: {
            sender: "Dave",
            senderId: "dave",
            kind: "mention",
            at: Date.now(),
            text: "#### Feels **odd** at first :ship_it: :zap: :unknown_emoji:",
            conversationId: "e".repeat(26),
            postId: "f".repeat(26),
          },
        },
      }),
    );
  });
});

Then("the daily timeline is in view", async ({ page }) => {
  await expect(page.getByRole("region", { name: "Daily timeline" })).toBeInViewport();
});

Then("picture-in-picture is disabled and the sidebar is out of view", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Picture-in-picture" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.getByRole("region", { name: "Daily timeline" })).not.toBeInViewport();
});

Then("the notification bell has no new activity", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
});

Then("the notification center is empty", async ({ page }) => {
  await expect(page.getByText("No notifications yet")).toBeVisible();
});
