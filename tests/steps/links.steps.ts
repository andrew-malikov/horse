import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { message, open } from "./chat";

const { Given, When, Then } = createBdd();

Given("the app is open with the design thread unfollowed", ({ page }) =>
  open(page, mockBackend(undefined, { followDesign: false })),
);

Given("an unavailable thread becomes available on the second retry", ({ page }) => {
  const backend = mockBackend();
  let failed = false;
  return open(page, {
    ...backend,
    retryQuote: async (href) => {
      const quote = await backend.retryQuote(href);
      if (!failed) {
        failed = true;
        return quote;
      }
      return {
        id: quote.id,
        origin: quote.origin,
        user: "Mira",
        username: "mira",
        text: "Available again",
        channel: "dev",
      };
    },
  });
});

When("I follow the message link {string}", async ({ page }, name: string) => {
  await page.getByRole("main").getByRole("link", { name }).click();
});

Then(
  "the message {string} previews {string} on one line saying {string}",
  async ({ page }, text: string, handle: string, quoted: string) => {
    const link = message(page, text)
      .getByRole("link")
      .filter({ has: page.getByText(handle, { exact: true }) });
    await expect(link).toBeVisible();
    await expect(link).toContainText(quoted);
    const { height, lineHeight } = await link.evaluate((anchor) => {
      const paragraph = anchor.closest("p")!;
      return {
        height: paragraph.getBoundingClientRect().height,
        lineHeight: Number.parseFloat(getComputedStyle(paragraph).lineHeight),
      };
    });
    expect(height).toBeCloseTo(lineHeight);
  },
);

Then(
  "{string} in {string} previews {string} on hover or focus",
  async ({ page }, label: string, text: string, quoted: string) => {
    const link = message(page, text).getByRole("link", { name: label, exact: true });
    const preview = page.getByRole("tooltip");
    await expect(link).toBeVisible();
    await expect(preview).toHaveCount(0);
    await link.hover();
    await expect(preview).toContainText(quoted);
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
    await link.focus();
    await expect(preview).toContainText(quoted);
  },
);

When(
  "I copy the message link for {string} in {string}",
  async ({ page }, label: string, text: string) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await message(page, text)
      .getByRole("group", { name: "Linked message" })
      .filter({ has: page.getByText(label, { exact: true }) })
      .getByRole("button", { name: "Copy message link" })
      .click();
  },
);

Then("the unavailable thread's copy button briefly shows a crying face", async ({ page }) => {
  const group = page.getByRole("group", { name: "Linked message" }).filter({
    has: page.getByRole("button", { name: "thread unavailable", exact: true }),
  });
  await expect(group.getByRole("button", { name: "Copy message link" })).toHaveText("😢");
  await expect(group.getByRole("status")).toHaveText("Thread still unavailable");
});
