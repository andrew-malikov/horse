import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { editBox, message as findMessage, messageMenu, messageRow, open } from "./chat";
import { pendingMeetings } from "./meeting-fixture";

const { Given, When, Then } = createBdd();

const reaction = (page: Page, text: string, name: string) =>
  messageRow(page, text).getByRole("button", { name: new RegExp(`^:${name}:`) });

const jumpToOriginal = (page: Page) =>
  page.getByRole("button", { name: "Jump to original message" });

Then(
  "the message {string} shows the image {string}",
  async ({ page }, text: string, name: string) => {
    const message = messageRow(page, text);
    await expect(message.getByRole("img", { name })).toBeVisible();
  },
);

Then(
  "the message {string} shows the file {string}",
  async ({ page }, text: string, name: string) => {
    const message = messageRow(page, text);
    await expect(message.getByText(name, { exact: true })).toBeVisible();
  },
);

When("I copy the link to the message {string}", async ({ page }, text) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await messageMenu(page, text).click();
  await page.getByRole("menuitem", { name: "Copy message link" }).click();
});

Then(
  "the message {string} has {int} {string} reactions",
  async ({ page }, text: string, count: number, emoji: string) => {
    const button = messageRow(page, text)
      .getByRole("group", { name: "Reactions" })
      .getByRole("button", { name: new RegExp(`, ${count} ${count === 1 ? "person" : "people"}$`) })
      .filter({ hasText: emoji });
    await expect(button).toHaveText(emoji);
  },
);

Then(
  "hovering the reactions on {string} lists {string}",
  async ({ page }, text: string, users: string) => {
    await messageRow(page, text).getByLabel("Reactions").hover();
    await expect(page.getByRole("tooltip")).toContainText(users);
  },
);

When(
  "I add the reaction {string} from the message menu on {string}",
  async ({ page }, name, text) => {
    await messageMenu(page, text).press("Enter");
    await page.getByRole("menuitem", { name: "Add reaction" }).press("Enter");
    const search = page.getByRole("combobox", { name: "Search emoji" });
    await expect(search).toBeFocused();
    await search.fill(name);
    await search.press("Enter");
    await expect(messageMenu(page, text)).toBeFocused();
  },
);

When("I pick the custom reaction {string} for {string}", async ({ page }, name, text) => {
  await messageRow(page, text).getByRole("button", { name: "Add reaction", exact: true }).click();
  const search = page.getByRole("combobox", { name: "Search emoji" });
  const option = page.getByRole("option", { name, exact: true });
  await expect(option.locator("img")).toBeVisible();
  await search.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await search.fill(name.slice(0, 3));
  await expect(option.locator("img")).toBeVisible();
  await search.press("Enter");
});

Then("{string} shows the custom reaction {string}", async ({ page }, text, name) => {
  await expect(reaction(page, text, name)).toBeVisible();
  await expect(reaction(page, text, name).getByRole("img", { name: `:${name}:` })).toBeVisible();
});

When("I toggle the reaction {string} on {string}", async ({ page }, name, text) => {
  await reaction(page, text, name).click();
});

Then("the message {string} has no {string} reaction", async ({ page }, text, name) => {
  await expect(reaction(page, text, name)).toHaveCount(0);
});

When("I start editing the message {string}", async ({ page }, original) => {
  await messageMenu(page, original).click();
  await page.getByRole("menuitem", { name: "Edit message" }).click();
  await expect(editBox(page)).toBeFocused();
  await expect(editBox(page)).toHaveText(original);
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
});

Then("I can jump to the original message {string}", async ({ page }, original) => {
  const jump = jumpToOriginal(page);
  const message = messageRow(page, original);
  await expect(jump).toContainText(original);
  await message.hover();
  await page.mouse.wheel(0, -2000);
  await expect(message).not.toBeInViewport();
  await jump.click();
  await expect(message).toBeInViewport();
  await expect(editBox(page)).toBeFocused();
});

When("I change the message to {string}", async ({ page }, text) => {
  await editBox(page).fill(text);
});

When("I add a mention of {string} to the edit", async ({ page }, name: string) => {
  const box = editBox(page);
  await box.press("End");
  await box.pressSequentially(" @" + name.slice(0, 2));
  const mentions = page.getByRole("listbox", { name: "Mention" });
  const meetingList = pendingMeetings(page);
  await expect(mentions.getByRole("option", { name })).toBeVisible();
  await expect
    .poll(async () => {
      const menu = await mentions.boundingBox();
      const preview = await jumpToOriginal(page).boundingBox();
      const meetings = (await meetingList.isVisible()) ? await meetingList.boundingBox() : null;
      return (
        !!menu &&
        !!preview &&
        preview.y + preview.height <= menu.y &&
        (!meetings || meetings.x + meetings.width <= preview.x)
      );
    })
    .toBe(true);
  await box.press("Enter");
  await expect(jumpToOriginal(page)).toBeVisible();
  await expect(mentions).toBeHidden();
});

When("I save the edit with Enter", async ({ page }) => {
  await editBox(page).press("Enter");
  await expect(editBox(page)).toBeHidden();
});

When("I delete the message {string}", async ({ page }, text) => {
  await messageMenu(page, text).click();
  await page.getByRole("menuitem", { name: "Delete message" }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: text });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Delete message" }).click();
});

Given("a long report is in the channel history", async ({ page }) => {
  const backend = mockBackend();
  const report = Array.from(
    { length: 10 },
    (_, i) =>
      `**Report section ${i + 1}**\n\n| Severity | Count |\n|---|---|\n| Critical | 5 |\n| Warning | 60 |`,
  ).join("\n\n");
  await open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const post = result.messages[0];
      if (!post || params.channelId !== "design") return result;
      const messages = Array.from({ length: 30 }, (_, i) => ({
        ...post,
        id: `post-${i}`,
        replies: 0,
        at: post.at + i * 600_000,
        text: i === 25 ? report : `Post ${i}`,
      }));
      return { messages };
    },
  });
});

When("I scroll to the report", async ({ page }) => {
  await messageRow(page, "Post 24").evaluate((row) => row.scrollIntoView({ block: "start" }));
  await expect(page.getByText("Report section 4", { exact: true })).not.toBeInViewport();
});

Given("a channel post has a tall attachment", async ({ page }) => {
  const backend = mockBackend();
  await open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const [post, ...rest] = result.messages;
      if (!post || params.channelId !== "design") return result;
      const attachments = [{ text: "Passed\n".repeat(30) }];
      return { ...result, messages: [{ ...post, text: "Build report", attachments }, ...rest] };
    },
  });
});

When("I copy the {word} from the card", async ({ page }, field: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy " + field, exact: true }).click();
});

Then("the mention {string} shows a profile picture", async ({ page }, mention: string) => {
  const handle = page.locator("main").getByRole("button", { name: mention, exact: true });
  await expect(handle.locator("img")).toBeVisible();
});

Then("the mention {string} has no avatar", async ({ page }, mention: string) => {
  const handle = page.locator("main").getByRole("button", { name: mention, exact: true });
  await expect(handle).toHaveText(mention);
  await expect(handle.locator("img")).toHaveCount(0);
});

When("I click the mention {string}", async ({ page }, mention: string) => {
  await page.locator("main").getByRole("button", { name: mention, exact: true }).click();
});

When("I open the main group", async ({ page }) => {
  await page.getByRole("button", { name: /Main group/ }).click();
});

When("I click the name {string}", async ({ page }, name: string) => {
  await page.locator("main").getByRole("button", { name, exact: true }).first().click();
});

Then("the card for {string} shows {string}", async ({ page }, mention: string, text: string) => {
  await expect(page.getByRole("dialog", { name: mention })).toContainText(text);
});

Then(
  "the card for {string} shows the status emoji {string}",
  async ({ page }, mention: string, name: string) => {
    const card = page.getByRole("dialog", { name: mention });
    await expect(card.getByRole("img", { name: `:${name}:` })).toBeVisible();
  },
);

Then(
  "the code in the message {string} is labelled {string}",
  async ({ page }, text: string, language: string) => {
    await expect(findMessage(page, text).getByText(language, { exact: true })).toBeVisible();
  },
);

When("I copy the code in the message {string}", async ({ page }, text: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await findMessage(page, text).getByRole("button", { name: "Copy code" }).click();
});

Then("the clipboard has {string}", async ({ page }, code: string) => {
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(code);
});

When("I turn on soft wrap in the message {string}", async ({ page }, text: string) => {
  await findMessage(page, text).getByRole("button", { name: "Soft wrap" }).click();
});

Then("the code in the message {string} fits without scrolling", async ({ page }, text: string) => {
  const pre = findMessage(page, text).locator("pre");
  await expect.poll(() => pre.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

Then("the message {string} is folded", async ({ page }, text: string) => {
  await expect(findMessage(page, text).getByRole("button", { name: "Show more" })).toBeVisible();
});

Then("the message {string} is unfolded", async ({ page }, text: string) => {
  await expect(findMessage(page, text).getByRole("button", { name: "Show less" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

Then(
  "I see the status {string} on a message from {string}",
  async ({ page }, text: string, name: string) => {
    const messages = page
      .getByRole("main")
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name, exact: true }) });
    await expect(messages.getByTitle(text).first()).toBeVisible();
  },
);

Then(
  /^the first reaction on "([^"]+)" is (mine|from others) with emoji "([^"]+)"$/,
  async ({ page }, text, owner, emoji) => {
    const first = messageRow(page, text).getByLabel("Reactions").getByRole("button").first();
    await expect(first).toHaveAccessibleName(new RegExp(`^:${emoji}:`));
    await expect(first).toHaveAttribute("aria-pressed", String(owner === "mine"));
  },
);

When("the clipboard rejects writes", async ({ page }) => {
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error("Denied");
    };
  });
});

Then("the code copy status is {string}", async ({ page }, status: string) => {
  await expect(page.getByRole("status").filter({ hasText: status })).toHaveText(status);
});

Then("{string} comes first when I reopen reactions on {string}", async ({ page }, name, text) => {
  await messageRow(page, text).getByRole("button", { name: "Add reaction", exact: true }).click();
  const first = page.getByRole("listbox", { name: "Emoji" }).getByRole("option").first();
  await expect(first).toHaveAccessibleName(name);
  await expect(first.locator("img")).toBeVisible();
});

Then(
  "I can return to my only favorite from another column with the arrow keys",
  async ({ page }) => {
    const search = page.getByRole("combobox", { name: "Search emoji" });
    const grid = page.getByRole("listbox", { name: "Emoji" });
    await expect(grid.getByText("Favorites", { exact: true })).toBeVisible();
    const options = grid.getByRole("option");
    await search.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await search.press("ArrowRight");
    await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
    await search.press("ArrowUp");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
  },
);
