import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { Given, Then } = createBdd();

Given("the meeting has a linked thread that fails to load once", async ({ page }) => {
  await page.evaluate(() => {
    const room = window.horseMeetingRoom;
    const action = window.horseMeetingAction;
    window.horseMeetingRoom = async (href) => ({
      ...(await room(href)),
      chat: { channel: "team", thread: "release", name: "Release replies" },
    });
    let offline = true;
    window.horseMeetingAction = async (request) => {
      if (request.type !== "chat") return action(request);
      if (request.channel !== "team" || request.thread !== "release")
        throw new Error("Wrong chat destination");
      if (offline) {
        offline = false;
        throw new Error("Offline");
      }
      return {
        messages: [
          {
            id: "reply",
            user: "Alice",
            username: "alice",
            at: Date.now(),
            text: "Ready for release",
          },
        ],
      };
    };
  });
});

Then(
  "the meeting reports the refresh failure and recovers the linked replies",
  async ({ page }) => {
    await expect(
      page.getByText("Could not refresh the meeting chat.", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Meeting controls" })
        .getByLabel("Release replies", { exact: true }),
    ).toContainText("Ready for release", { timeout: 10000 });
  },
);
