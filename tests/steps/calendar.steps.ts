import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { Given, When, Then } = createBdd();

Given("{string} is on today's calendar", async ({ page }, title: string) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.evaluate((meetingTitle) => {
    const date = new Date();
    const start = date.setHours(10, 0, 0, 0);
    const end = date.setHours(10, 30);
    const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    window.horseCalendarEvents = async () => [
      {
        id,
        start,
        end,
        title: meetingTitle,
        meeting: { id, href: `https://chatzone.o3t.ru/meet/${id}` },
      },
    ];
  }, title);
});

When("I prepare to join the meeting from the daily agenda", async ({ page }) => {
  await page
    .getByRole("region", { name: "Daily agenda" })
    .getByRole("link", { name: "Join meeting" })
    .click();
});

When("I close the scheduling popover", async ({ page }) => {
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await popover.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Schedule a meeting" })).toBeFocused();
});

const mondaySlot = (page: Page, time: string) =>
  page
    .getByLabel("Weekly calendar")
    .getByRole("button", { name: new RegExp(`^Schedule Monday, .+ at ${time}$`) });

When("I click Monday at {string} on the weekly grid", async ({ page }, time: string) => {
  await mondaySlot(page, time).click();
});

Then("the scheduling popover is closed", async ({ page }) => {
  await expect(page.getByRole("dialog", { name: "Schedule a meeting" })).toBeHidden();
});

When("I drag Monday from {string} to {string}", async ({ page }, start: string, end: string) => {
  await mondaySlot(page, start).hover();
  await page.mouse.down();
  const target = await mondaySlot(page, end).boundingBox();
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, {
    steps: 5,
  });
  const preview = page.getByLabel("Weekly calendar").getByText([start, end].sort().join(" – "));
  await expect(preview).toBeVisible();
  const selection = await preview.boundingBox();
  await page.mouse.up();
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await expect(popover.getByLabel("Meeting title")).toBeFocused();
  await expect
    .poll(async () => (await popover.boundingBox())!.x)
    .toBeGreaterThanOrEqual(selection!.x + selection!.width);
});

Then(
  "the scheduling popover starts at {string} and ends at {string}",
  async ({ page }, start: string, end: string) => {
    const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
    await expect(popover.getByLabel("Starts")).toHaveValue(new RegExp(`T${start}$`));
    await expect(popover.getByLabel("Ends")).toHaveValue(new RegExp(`T${end}$`));
  },
);

Then("the scheduling popover focuses the title", async ({ page }) => {
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await expect(popover.getByLabel("Meeting title")).toBeFocused();
});

When("I schedule {string} with {string}", async ({ page }, title: string, name: string) => {
  const popover = page.getByRole("dialog", { name: "Schedule a meeting" });
  await popover.getByLabel("Meeting title").fill(title);
  await popover.getByLabel("Guests").fill(name);
  await popover.getByRole("button", { name }).click();
  await popover.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(popover).toBeHidden();
});

Then("{string} appears in the week and daily agenda", async ({ page }, title: string) => {
  await expect(
    page.getByLabel("Weekly calendar").getByRole("button", { name: title }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Daily agenda" })).toContainText(title);
});

Then("the daily agenda has no meetings", async ({ page }) => {
  await expect(page.getByRole("region", { name: "Daily agenda" })).toContainText("No meetings");
});

Then("I can scroll down to the earlier meeting without moving the agenda", async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 640 });
  const meetings = page.getByRole("region", { name: "Meetings", exact: true });
  const agenda = page.getByRole("region", { name: "Daily agenda" });
  const earlier = meetings.getByRole("listitem").filter({ hasText: "Release planning" });
  const devices = earlier.getByRole("group", { name: "Meeting devices" });
  await expect(devices).not.toBeInViewport();
  const before = await agenda.boundingBox();
  await meetings.hover();
  await page.mouse.wheel(0, 300);
  await expect(devices).toBeInViewport({ ratio: 1 });
  expect((await agenda.boundingBox())!.y).toBeCloseTo(before!.y);
});

Then("the pending meeting appears below the daily agenda in the sidebar", async ({ page }) => {
  const agenda = page.getByRole("region", { name: "Daily agenda" });
  const pending = page.getByRole("region", { name: "Meetings", exact: true });
  await expect(pending.getByRole("button", { name: "Connect" })).toBeVisible();
  const [agendaBounds, pendingBounds] = await Promise.all([
    agenda.boundingBox(),
    pending.boundingBox(),
  ]);
  expect(pendingBounds!.x).toBeCloseTo(agendaBounds!.x);
  expect(pendingBounds!.y).toBeGreaterThanOrEqual(agendaBounds!.y + agendaBounds!.height);
  expect(pendingBounds!.y + pendingBounds!.height).toBeCloseTo(page.viewportSize()!.height);
});
