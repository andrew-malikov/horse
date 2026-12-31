import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { activePane, open, threadSheet } from "./chat";

const { Given, When, Then } = createBdd();

const reconnect = new WeakMap<Page, () => void>();

Given("a direct message has {int} earlier messages", ({ page }, count: number) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const oldest = result.messages[0];
      if (params.channelId !== "dm-alice" || !oldest) return result;
      const history = Array.from({ length: count }, (_, i) => ({
        ...oldest,
        id: `history-${i}`,
        at: oldest.at - (count - i) * 60_000,
        text: i === 15 ? `[Design reply](/team/pl/${"f".repeat(26)})` : `Earlier message ${i}`,
      }));
      return { ...result, messages: [...history, ...result.messages] };
    },
  });
});

Given("a direct message has a mix of short and tall messages", ({ page }) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const first = result.messages[0];
      if (params.channelId !== "dm-alice" || !first) return result;
      const messages = Array.from({ length: 120 }, (_, i) => ({
        ...first,
        id: `mixed-${i}`,
        at: first.at + i * 600_000,
        text: i % 5 === 0 ? "A long message.\n\n".repeat(24) : `Short message ${i}`,
      }));
      return { messages };
    },
  });
});

Then("visible messages follow my scroll through bursts and pauses", async ({ page }) => {
  const main = activePane(page);
  await expect(main.getByText("Short message 119", { exact: true })).toBeInViewport();
  const drift = await main.locator("[data-history]").evaluate(async (list) => {
    const frame = () => new Promise(requestAnimationFrame);
    const center = list.getBoundingClientRect().top + list.clientHeight / 2;
    let worst = 0;
    for (const direction of [-1, -1, 1, 1]) {
      for (const speed of [50, 150, 270, 340, 310, 260, 180, 120, 60, 20, 0, 0, 0, 0]) {
        list.scrollTop += direction * speed;
        const anchor = Array.from(list.querySelectorAll("[data-message-id]")).find(
          (row) => row.getBoundingClientRect().bottom > center,
        );
        if (!anchor) throw new Error("No message at the reading position");
        const top = anchor.getBoundingClientRect().top;
        // oxlint-disable-next-line no-await-in-loop -- one input per animation frame
        await frame();
        if (!anchor.isConnected) throw new Error("Lost the visible message");
        worst = Math.max(worst, Math.abs(anchor.getBoundingClientRect().top - top));
      }
    }
    return worst;
  });
  expect(drift).toBeLessThanOrEqual(2);
});

When("I scroll to the oldest message", async ({ page }) => {
  const main = activePane(page);
  await main.locator("[data-history]").evaluate((list) => {
    list.scrollTop = -list.scrollHeight;
  });
  await expect(main.getByText("Earlier message 0", { exact: true })).toBeInViewport();
});

When("Alice sends {string}", async ({ page }, body: string) => {
  await page.evaluate((text) => {
    const message = {
      id: crypto.randomUUID(),
      user: "Alice",
      username: "alice",
      at: Date.now(),
      text,
    };
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: { type: "message", threadId: "dm-alice", message },
      }),
    );
  }, body);
});

When("I scroll to the newest message", async ({ page }) => {
  await activePane(page)
    .locator("[data-history]")
    .evaluate((list) => {
      list.scrollTop = 0;
    });
});

Then("the message {string} is in view", async ({ page }, text: string) => {
  await expect(page.getByRole("main").getByText(text, { exact: true })).toBeInViewport();
});

Then("I can scroll through the entire history without mounting every message", async ({ page }) => {
  const main = activePane(page);
  const rows = main.locator("[data-message-id]");
  const latest = main.getByText("Earlier message 999", { exact: true });
  const first = main.getByText("Earlier message 0", { exact: true });
  await expect(latest).toBeInViewport();
  const scroll = async (fraction: number) =>
    rows.first().evaluate((row, part) => {
      const list = row.closest("ol")!.parentElement!;
      list.scrollTop = -part * (list.scrollHeight - list.clientHeight);
    }, fraction);
  await scroll(0.5);
  await expect(main.getByText(/^Earlier message 5[0-9]{2}$/).first()).toBeAttached();
  expect(await rows.count()).toBeLessThan(100);
  await scroll(1);
  await expect(first).toBeInViewport();
  expect(await rows.count()).toBeLessThan(100);
  await scroll(0);
  await expect(latest).toBeInViewport();
});

Given("a direct message is edited and receives a reply while Horse is offline", ({ page }) => {
  const backend = mockBackend();
  let caughtUp = false;
  let rootId: string | undefined;
  reconnect.set(page, () => (caughtUp = true));
  return open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      if (params.channelId !== "dm-alice") return result;
      rootId = result.messages.find((post) => post.replies)?.id;
      return caughtUp
        ? {
            messages: result.messages.map((post) =>
              post.id === rootId
                ? { ...post, text: "Review my deployment script", replies: 3 }
                : post,
            ),
          }
        : result;
    },
    messages: async (params) => {
      const result = await backend.messages(params);
      if (!caughtUp || params.threadId !== rootId) return result;
      return {
        messages: [
          ...result.messages,
          {
            id: "while-offline",
            user: "Alice",
            username: "alice",
            at: Date.now(),
            text: "The deployment is ready",
          },
        ],
      };
    },
  });
});

When("Horse reconnects", async ({ page }) => {
  reconnect.get(page)!();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("horse:update", { detail: { type: "postsChanged" } })),
  );
});

Then("the reply destination includes {string}", async ({ page }, destination: string) => {
  const reply = page.getByRole("textbox", { name: "Reply" });
  await expect.poll(() => reply.getAttribute("aria-description")).toContain(destination);
});

Then("the new messages start at {string}", async ({ page }, text: string) => {
  const divider = activePane(page).getByRole("separator", { name: "New messages" });
  await expect(divider.locator("xpath=following-sibling::*[1]")).toContainText(text);
});

Given("the window is short", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 380 });
});

Then(
  "scrolling halfway up loads {string} without moving {string}",
  async ({ page }, older: string, current: string) => {
    const messages = activePane(page).getByRole("listitem");
    const reply = messages.filter({ hasText: current });
    const top = await reply.evaluate((item) => {
      const scroller = item.closest("ol")!.parentElement!;
      scroller.scrollTop = -Math.ceil((scroller.scrollHeight - scroller.clientHeight) / 2);
      return item.getBoundingClientRect().top;
    });
    await expect(messages.filter({ hasText: older })).toBeVisible();
    expect(await reply.evaluate((item) => item.getBoundingClientRect().top)).toBeCloseTo(top, 0);
  },
);

Then("I see the message {string}", async ({ page }, text: string) => {
  await expect(activePane(page).getByRole("listitem").filter({ hasText: text })).toBeVisible();
});

Then("following {string} and going back restores its position", async ({ page }, name: string) => {
  // Chromium reports resize loops as window errors that Playwright's pageErrors misses.
  const errors = await page.evaluateHandle(() => {
    const messages: string[] = [];
    window.addEventListener("error", (event) => messages.push(event.message), { once: true });
    return messages;
  });
  const link = page.getByRole("main").getByRole("link", { name });
  await link.scrollIntoViewIfNeeded();
  const top = await link.evaluate((element) => element.getBoundingClientRect().top);
  await link.click();
  await expect(
    activePane(page).getByRole("listitem").filter({ hasText: "Feels odd at first" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Go back" }).click();
  await expect.poll(async () => (await link.boundingBox())?.y).toBeCloseTo(top, 0);
  expect(await errors.jsonValue()).toEqual([]);
});

Then("the message {string} has focus", async ({ page }, text: string) => {
  await expect(activePane(page).getByRole("listitem").filter({ hasText: text })).toBeFocused();
});

Then("the {string} button is disabled", async ({ page }, name: string) => {
  await expect(page.getByRole("button", { name, exact: true })).toBeDisabled();
});

Then("I do not see the message {string}", async ({ page }, text: string) => {
  await expect(activePane(page).getByRole("listitem").filter({ hasText: text })).toHaveCount(0);
});

Then("the replies show the message {string}", async ({ page }, text: string) => {
  await expect(
    page
      .getByRole("list", { name: /^Replies to/ })
      .getByRole("listitem")
      .filter({ hasText: text }),
  ).toBeVisible();
});

Then("the thread sheet shows the original message {string}", async ({ page }, text: string) => {
  const sheet = threadSheet(page);
  await expect(sheet.getByRole("list", { name: "Original message" })).toContainText(text);
  await expect
    .poll(() =>
      sheet.evaluate((panel) => {
        const pane = panel.closest("[data-pane]")?.getBoundingClientRect();
        const { left, right, top, bottom } = panel.getBoundingClientRect();
        return pane
          ? Math.max(
              Math.abs(pane.left - left),
              Math.abs(pane.right - right),
              Math.abs(pane.top - top),
              Math.abs(pane.bottom - bottom),
            )
          : Infinity;
      }),
    )
    .toBeLessThan(1);
});

Then("only the thread reply box is visible", async ({ page }) => {
  await expect(threadSheet(page).getByRole("textbox", { name: "Reply in thread" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Reply", exact: true })).toBeHidden();
});

When("I dismiss the thread with Escape", async ({ page }) => {
  await page.keyboard.press("Escape");
});

Then("only the channel reply box is visible", async ({ page }) => {
  await expect(threadSheet(page)).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Reply", exact: true })).toBeVisible();
});

When("Alice is typing in the build thread and Dave in the design thread", async ({ page }) => {
  await page.evaluate(() => {
    window.dispatchEvent(
      new CustomEvent("horse:update", {
        detail: { type: "typing", typing: { t1: ["Alice"], ["e".repeat(26)]: ["Dave"] } },
      }),
    );
  });
});

Then("the composer in {string} shows {string}", async ({ page }, title: string, text: string) => {
  const pane = page.locator("main [data-pane]").filter({ hasText: title });
  await expect(
    pane.locator('[data-slot="reply-composer"]').getByRole("status").filter({ hasText: "typing" }),
  ).toHaveText(text);
});

Then(
  "the channel draft {string} is beside the thread containing {string}",
  async ({ page }, draft: string, text: string) => {
    const panes = page.locator("main section[aria-label]");
    const channel = panes.filter({ hasText: draft });
    const thread = panes.filter({ hasText: text });
    await expect(channel).toBeInViewport({ ratio: 0.95 });
    await expect(thread).toBeInViewport({ ratio: 0.95 });
    expect((await channel.boundingBox())!.x).toBeLessThan((await thread.boundingBox())!.x);
  },
);

Then("only the conversation containing {string} is open", async ({ page }, text: string) => {
  const panes = page.locator("main section[aria-label]");
  await expect(panes).toHaveCount(1);
  await expect(panes).toContainText(text);
});

When("I scroll left through the conversations", async ({ page }) => {
  const deck = page.getByRole("main");
  await deck.hover();
  await page.mouse.wheel(-(await deck.evaluate((node) => node.scrollWidth)), 0);
});

Then("the conversation containing {string} is in view", async ({ page }, text: string) => {
  await expect(page.locator("main section[aria-label]").filter({ hasText: text })).toBeInViewport({
    ratio: 0.95,
  });
});

When("I click {string} in the active conversation", async ({ page }, name: string) => {
  await activePane(page).getByRole("button", { name, exact: true }).click();
});

When("I refocus the open conversation", async ({ page }) => {
  await activePane(page).locator("header button").first().click();
});
