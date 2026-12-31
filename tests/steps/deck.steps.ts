import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { activePane, open, space } from "./chat";

const { Given, When, Then } = createBdd();

const list = (page: Page) => page.getByRole("complementary", { name: "Conversation list" });
const mode = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Modes" }).getByRole("button", { name, exact: true });

When("I write a draft and revisit Alice in Recent", async ({ page }) => {
  const draft = activePane(page).getByRole("textbox", { name: "Reply" });
  await draft.fill("First draft");
  await space(page, "Recent").click();
  await list(page).getByRole("button", { name: "alice", exact: true }).click();
  await expect(draft).toHaveText("First draft");
  await expect(activePane(page).getByText("Earlier message 999")).toBeInViewport();
  await draft.fill("Shared draft");
});
Then("the Channels deck still shows the oldest message and the shared draft", async ({ page }) => {
  await space(page, "Channels").click();
  await expect(activePane(page).getByText("Earlier message 0", { exact: true })).toBeInViewport();
  await expect(activePane(page).getByRole("textbox", { name: "Reply" })).toHaveText("Shared draft");
});
Given("the app has 500 channels", async ({ page }) => {
  const backend = mockBackend();
  const template = (await backend.channels())[0]!.channels[0]!;
  await open(page, {
    ...backend,
    channels: async () => [
      {
        name: "Channels",
        channels: Array.from({ length: 500 }, (_, i) => ({
          ...template,
          id: "room" + i,
          name: "room" + i,
        })),
      },
    ],
    posts: async () => ({ messages: [] }),
  });
});
Then("the list stays in place while I reveal and rearrange distant channels", async ({ page }) => {
  await space(page, "Channels").click();
  const before = await list(page).boundingBox();
  const find = list(page).getByRole("textbox");
  await find.fill("room49");
  const select = async (name: string) =>
    list(page).getByRole("button", { name, exact: true }).click();
  await select("room49");
  const pane = activePane(page);
  // The pane's rightmost edge now includes its resize grip.
  const rightEdge = () =>
    pane
      .locator("+ [role=separator]")
      .evaluate((el) =>
        Math.round(
          el.closest("main")!.getBoundingClientRect().right - el.getBoundingClientRect().right,
        ),
      );
  await expect.poll(rightEdge).toBe(0);
  await page.setViewportSize({ width: 1270, height: 720 });
  await expect.poll(rightEdge).toBe(0);
  await select("room499");
  const deck = page.getByRole("main");
  const left = () => deck.evaluate((el) => el.scrollLeft);
  await expect(activePane(page)).toBeInViewport({ ratio: 0.99 });
  await expect(
    activePane(page).getByRole("button", { name: "~room499", exact: true }),
  ).toBeFocused();
  const end = await left();
  expect(end).toBeGreaterThan(10000);
  await select("room498");
  expect(await left()).toBe(end);
  expect(await list(page).boundingBox()).toEqual(before);
  expect(await deck.locator("[data-pane]").count()).toBeLessThan(6);
  await activePane(page)
    .getByRole("button", { name: "~room498", exact: true })
    .dragTo(deck.getByRole("button", { name: "~room499", exact: true }));
  await space(page, "Recent").click();
  await space(page, "Channels").click();
  await expect(find).toHaveValue("room49");
  await expect(
    activePane(page).getByRole("button", { name: "~room498", exact: true }),
  ).toBeVisible();
  await expect.poll(rightEdge).toBe(0);
  await page.setViewportSize({ width: 470, height: 660 });
  await select("room49");
  await expect(activePane(page)).toBeInViewport({ ratio: 0.99 });
  await expect(list(page)).toBeInViewport({ ratio: 0.99 });
});
Then("the pending meeting stays below the list across spaces", async ({ page }) => {
  async function verify(name: string) {
    await space(page, name).click();
    const pending = list(page).getByRole("list", { name: "Pending meetings" });
    await expect(pending).toBeInViewport();
    const directory = (await list(page).getByRole("navigation").boundingBox())!;
    expect((await pending.boundingBox())!.y).toBeGreaterThanOrEqual(directory.y + directory.height);
    await expect(mode(page, "Meeting")).toHaveCount(0);
  }
  await verify("Recent");
  await verify("Channels");
  await verify("Guest");
});
Then("I am back in Chat without a Meeting mode", async ({ page }) => {
  await expect(mode(page, "Chat")).toHaveAttribute("aria-pressed", "true");
  await expect(mode(page, "Meeting")).toHaveCount(0);
  await expect(list(page)).toBeVisible();
});

Then("the meeting is waiting for admission", async ({ page }) => {
  await expect(list(page).getByText("Waiting to join…")).toBeVisible();
});

const divider = (page: Page, kind: string) =>
  page.getByRole("separator", { name: "Resize " + kind + " 1", exact: true });
async function paneWidths(page: Page) {
  return page
    .locator("[data-pane]:visible")
    .evaluateAll((panes) => panes.slice(0, 2).map((pane) => pane.getBoundingClientRect().width));
}
When("I widen the first {word} by dragging its divider", async ({ page }, kind: string) => {
  const grip = divider(page, kind);
  await expect(grip).toBeVisible();
  const [first, second] = await paneWidths(page);
  const { x, y, height } = (await grip.boundingBox())!;
  // Start just outside the gap, within reach of the grip.
  await page.mouse.move(x - 6, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + 94, y + height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => paneWidths(page)).toEqual([Math.round(first! + 100), second]);
});
Then("the first pane is still wider than its neighbor", async ({ page }) => {
  await expect
    .poll(async () => {
      const [first, second] = await paneWidths(page);
      return Math.round(first! - second!);
    })
    .toBe(100);
});
Then("I can restore equal widths with a double-click", async ({ page }) => {
  await divider(page, "thread").dblclick();
  await expect
    .poll(async () => {
      const [first, second] = await paneWidths(page);
      return first! - second!;
    })
    .toBe(0);
});

Then("I can widen the first thread with the keyboard and reset it with Enter", async ({ page }) => {
  const grip = divider(page, "thread");
  await expect(grip).toBeVisible();
  const original = await paneWidths(page);
  await grip.press("ArrowRight");
  await expect.poll(async () => (await paneWidths(page))[0]).toBeGreaterThan(original[0]!);
  await grip.press("Enter");
  await expect.poll(() => paneWidths(page)).toEqual(original);
});
