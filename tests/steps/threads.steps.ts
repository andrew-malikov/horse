import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

import { mockBackend } from "@bun/mock";
import type { Backend } from "@view/backend";

const { Given, When, Then } = createBdd();

const open = async (page: Page, backend: Omit<Backend, "subscribe">) => {
  await Promise.all(
    Object.entries(backend).map(([name, call]) =>
      page.exposeFunction(`horse${name[0]!.toUpperCase()}${name.slice(1)}`, call),
    ),
  );
  await page.goto("/");
};

Given("the app is open", ({ page }) => open(page, mockBackend()));

const reconnect = new WeakMap<Page, () => void>();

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

When("I draft the reply {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).fill(text);
});

Given("the first reply fails", ({ page }) => {
  const backend = mockBackend();
  let fail = true;
  return open(page, {
    ...backend,
    reply: (input) => {
      if (fail) {
        fail = false;
        throw new Error("Temporarily offline");
      }
      return backend.reply(input);
    },
  });
});

Given("Mattermost supports scheduling", ({ page }) => {
  const backend = mockBackend();
  return open(page, {
    ...backend,
    canSchedule: async () => true,
    reply: async (input) => {
      if (input.scheduledAt === undefined) return backend.reply(input);
      if (input.scheduledAt <= Date.now()) throw new Error("Expected a future send time");
      return null;
    },
  });
});

Given("the server rejects the token", ({ page }) =>
  open(page, {
    ...mockBackend(),
    connect: async () => {
      throw new Error("Invalid token");
    },
  }),
);

Given("Mattermost is not set up", ({ page }) => open(page, mockBackend({ server: "", token: "" })));

When("I open the thread {string}", async ({ page }, text: string) => {
  await page
    .getByRole("navigation", { name: "Threads" })
    .getByRole("button", { name: text })
    .click();
});

When("I reply {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).fill(text);
  await page.getByRole("textbox", { name: "Reply" }).press("Enter");
});

When("I mention {string} in a reply", async ({ page }, name: string) => {
  const reply = page.getByRole("textbox", { name: "Reply" });
  await reply.pressSequentially("@" + name.slice(0, 2));
  await page.getByRole("option", { name }).click();
  await reply.press("Enter");
});

Then("I see the message {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("listitem").filter({ hasText: text })).toBeVisible();
});

Then("I do not see the message {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("listitem").filter({ hasText: text })).toHaveCount(0);
});

Then("the replies show the message {string}", async ({ page }, text: string) => {
  await expect(
    page
      .getByRole("list", { name: /^Replies to/ })
      .getByRole("listitem")
      .filter({ hasText: text }),
  ).toBeVisible();
});

Then(
  "the message {string} shows the image {string}",
  async ({ page }, text: string, name: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByRole("img", { name })).toBeVisible();
  },
);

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

When(
  "I copy {string}'s message link from {string}",
  async ({ page }, handle: string, text: string) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await message(page, text)
      .getByRole("group", { name: "Linked message" })
      .filter({ has: page.getByText(handle, { exact: true }) })
      .getByRole("button", { name: "Copy message link" })
      .click();
  },
);

Then(
  "the message {string} shows the file {string}",
  async ({ page }, text: string, name: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByText(name, { exact: true })).toBeVisible();
  },
);

const messageRow = (page: Page, text: string) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: text }).last();

Then(
  "the message {string} has {int} {string} reactions",
  async ({ page }, text: string, count: number, emoji: string) => {
    await expect(messageRow(page, text).getByLabel("Reactions")).toContainText(`${emoji} ${count}`);
  },
);

Then(
  "hovering the reactions on {string} lists {string}",
  async ({ page }, text: string, users: string) => {
    await messageRow(page, text).getByLabel("Reactions").hover();
    await expect(page.getByRole("tooltip")).toContainText(users);
  },
);

When("I add the reaction {string} to {string}", async ({ page }, name, text) => {
  await messageRow(page, text).getByRole("button", { name: "Add reaction", exact: true }).click();
  const search = page.getByRole("combobox", { name: "Search emoji" });
  await search.fill(name);
  await search.press("Enter");
});

const reaction = (page: Page, text: string, name: string) =>
  messageRow(page, text).getByRole("button", { name: new RegExp(`^:${name}:`) });

When("I toggle the reaction {string} on {string}", async ({ page }, name, text) => {
  await reaction(page, text, name).click();
});

Then("the message {string} has no {string} reaction", async ({ page }, text, name) => {
  await expect(reaction(page, text, name)).toHaveCount(0);
});

When("I edit the message {string} to {string}", async ({ page }, original, edited) => {
  await messageRow(page, original).getByRole("button", { name: "Message actions" }).click();
  await page.getByRole("menuitem", { name: "Edit message" }).click();
  await page.getByRole("textbox", { name: "Message text" }).fill(edited);
  await page.getByRole("button", { name: "Save changes" }).click();
});

When("I delete the message {string}", async ({ page }, text) => {
  await messageRow(page, text).getByRole("button", { name: "Message actions" }).click();
  await page.getByRole("menuitem", { name: "Delete message" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete message" }).click();
});

When("I download {string}", async ({ page }, name) => {
  await page.getByRole("button", { name: `Download ${name}`, exact: true }).click();
});

Then("I see {string} was saved to Downloads", async ({ page }, name) => {
  await expect(page.getByText(`Saved to Downloads as ${name}.`)).toBeVisible();
});

When(
  "I ask the agent {string} about the message {string}",
  async ({ page }, question: string, text: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await message.hover();
    await message.getByRole("button", { name: /Ask agent/ }).click();
    await message.getByRole("textbox", { name: "Ask agent" }).fill(question);
    await message.getByRole("textbox", { name: "Ask agent" }).press("Enter");
  },
);

Then("the agent answers below that message", async ({ page }) => {
  const area = page.getByRole("region", { name: /Agent on/ });
  await expect(area).toHaveAttribute("aria-busy", "true");
  await expect(area).toContainText("A real agent would answer here");
});

Then("the thread still has {int} messages", async ({ page }, count: number) => {
  await expect(page.locator("main").getByRole("listitem")).toHaveCount(count);
});

When("I follow up with {string}", async ({ page }, question: string) => {
  const input = page.getByRole("region", { name: /Agent on/ }).getByRole("textbox");
  await expect(input).toBeEnabled();
  await input.fill(question);
  await input.press("Enter");
});

Then(
  "the agent conversation shows {string} and {string}",
  async ({ page }, first: string, second: string) => {
    const area = page.getByRole("region", { name: /Agent on/ });
    await expect(area).toHaveAttribute("aria-busy", "false");
    await expect(area).toContainText(`You asked "${first}"`);
    await expect(area).toContainText(`You asked "${second}"`);
  },
);

When("I toggle the agent conversation", async ({ page }) => {
  await page.getByRole("button", { name: /Agent conversation/ }).click();
});

Then("I do not see the agent conversation", async ({ page }) => {
  await expect(page.getByRole("region", { name: /Agent on/ })).toHaveCount(0);
});

Then("the agent conversation shows {string}", async ({ page }, question: string) => {
  await expect(page.getByRole("region", { name: /Agent on/ })).toContainText(question);
});

When("I show the {string} list", async ({ page }, name: string) => {
  await page.getByRole("radio", { name }).click();
});

const channelList = (page: Page) => page.getByRole("navigation", { name: "Channels" });
const channelRow = (page: Page, name: string) =>
  channelList(page).getByRole("button", { name, exact: true });

Then("I see the channel {string}", async ({ page }, name: string) => {
  await expect(channelRow(page, name)).toBeVisible();
});

When("I open the channel {string}", async ({ page }, name: string) => {
  await channelRow(page, name).click();
});

Then("I do not see the channel {string}", async ({ page }, name: string) => {
  await expect(channelRow(page, name)).toBeHidden();
});

When("I toggle the {string} category", async ({ page }, name: string) => {
  await channelRow(page, name).click();
});

Then(
  "the {string} category is collapsed with {int} unread mentions",
  async ({ page }, name: string, count: number) => {
    const header = channelRow(page, name);
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await expect(header).toHaveAccessibleDescription(`${count} unread mentions`);
  },
);

When("I filter channels for {string}", async ({ page }, query: string) => {
  await channelList(page).getByRole("textbox", { name: "Filter channels" }).fill(query);
});

When("I clear the channel filter", async ({ page }) => {
  await channelList(page).getByRole("button", { name: "Clear filter" }).click();
});

Then("I see {string} in the channel list", async ({ page }, message: string) => {
  await expect(channelList(page).getByRole("status")).toHaveText(message);
});

Then("{string} has the channel status {string}", async ({ page }, name: string, status: string) => {
  await expect(channelRow(page, name)).toHaveAccessibleDescription(status);
});

When(
  "I run the channel action {string} for {string}",
  async ({ page }, action: string, name: string) => {
    await channelRow(page, name).hover();
    await channelList(page)
      .getByRole("button", { name: `${name} actions` })
      .click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
  },
);

const message = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text });

When("I open the image {string}", async ({ page }, name: string) => {
  await page
    .locator("main")
    .getByRole("button", { name: `View ${name}` })
    .click();
});

When("I toggle the image {string}", async ({ page }, name: string) => {
  await page.locator("main").getByRole("button", { name, exact: true }).click();
});

Then("I do not see the image {string}", async ({ page }, name: string) => {
  await expect(page.locator("main").getByRole("img", { name })).toHaveCount(0);
});

// A 1×1 PNG, so the preview has something to draw.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

When("I attach the image {string}", async ({ page }, name: string) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  await (await chooser).setFiles({ name, mimeType: "image/png", buffer: png });
});

When("I attach the file {string}", async ({ page }, name: string) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  await (await chooser).setFiles({ name, mimeType: "text/plain", buffer: Buffer.from("notes") });
});

When("I remove the attachment {string}", async ({ page }, name: string) => {
  await page.getByRole("button", { name: `Remove ${name}` }).click();
});

Then("the reply box shows the image {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  await expect(page.locator("main").getByRole("img", { name })).toBeVisible();
});

When("I send the reply", async ({ page }) => {
  await page.getByRole("textbox", { name: "Reply" }).press("Enter");
});

When("I make {string} bold in the reply box", async ({ page }, text: string) => {
  const draft = page.getByRole("textbox", { name: "Reply" });
  await draft.fill(text);
  await draft.press("Home");
  await draft.press("Shift+End");
  await page.getByRole("button", { name: "Toggle formatting" }).click();
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  await expect(draft).toHaveText(`**${text}**`);
});

When("I add the emoji {string} at the end of the reply", async ({ page }, emoji: string) => {
  const draft = page.getByRole("textbox", { name: "Reply" });
  await draft.press("End");
  await draft.press("Space");
  await page.getByRole("button", { name: "Pick emoji" }).click();
  await page
    .getByRole("listbox", { name: "Emoji" })
    .getByRole("group", { name: "Emoji results" })
    .getByRole("option", { name: emoji, exact: true })
    .click();
});

Then(
  "the message {string} shows {string} in bold",
  async ({ page }, text: string, bold: string) => {
    await expect(message(page, text).locator("strong")).toHaveText(bold);
  },
);

Then("the reply has no send later control", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Send later" })).toHaveCount(0);
});

Then("I see the send error {string}", async ({ page }, error: string) => {
  await expect(page.getByRole("alert")).toContainText(error);
});

Then("the reply draft is empty", async ({ page }) => {
  await expect(page.getByRole("textbox", { name: "Reply" })).toHaveText("");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
});

Then("the reply draft contains {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("textbox", { name: "Reply" })).toHaveText(text);
});

When("I schedule the reply {string}", async ({ page }, text: string) => {
  await page.getByRole("textbox", { name: "Reply" }).fill(text);
  await page.getByRole("button", { name: "Send later" }).click();
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: text })).toHaveCount(0);
});

Then("I see the scheduling confirmation", async ({ page }) => {
  await expect(page.getByRole("status").filter({ hasText: "Scheduled for" })).toBeVisible();
});

Then("the conversation shows the file {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("listitem").getByText(name, { exact: true })).toBeVisible();
});

Then("the conversation does not show the image {string}", async ({ page }, name: string) => {
  await expect(page.locator("main").getByRole("img", { name })).toHaveCount(0);
});

When(
  "I type {string} in a reply and pick {string}",
  async ({ page }, typed: string, name: string) => {
    const reply = page.getByRole("textbox", { name: "Reply" });
    await reply.pressSequentially(typed);
    await expect(
      page
        .getByRole("listbox", { name: "Emoji" })
        .getByRole("group", { name: "Emoji results" })
        .getByRole("option", { name, exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await reply.press("Enter");
  },
);

When("I open the emoji picker and type {string} in the reply", async ({ page }, text: string) => {
  const reply = page.getByRole("textbox", { name: "Reply" });
  await page.getByRole("button", { name: "Pick emoji" }).click();
  const picker = page.getByRole("listbox", { name: "Emoji" });
  await expect(picker).toBeVisible();
  await expect(reply).toHaveText("");
  await reply.pressSequentially(text);
});

Then(
  "the emoji results show {string} and exclude {string}",
  async ({ page }, name: string, excluded: string) => {
    const results = page.getByRole("group", { name: "Emoji results" });
    await expect(results.getByRole("option", { name, exact: true })).toBeVisible();
    await expect(results.getByRole("option", { name: excluded, exact: true })).toHaveCount(0);
  },
);

When("I pick {string} from my emoji favorites", async ({ page }, name: string) => {
  const favorites = page.getByRole("listbox", { name: "Emoji" }).getByRole("group", {
    name: "Favorites",
  });
  await favorites.getByRole("option", { name, exact: true }).click();
});

When("I click the mention {string}", async ({ page }, mention: string) => {
  await page.locator("main").getByRole("button", { name: mention, exact: true }).click();
});

When("I click the name {string}", async ({ page }, name: string) => {
  await page.locator("main").getByRole("button", { name, exact: true }).first().click();
});

Then("the card for {string} shows {string}", async ({ page }, mention: string, text: string) => {
  await expect(page.getByRole("dialog", { name: mention })).toContainText(text);
});

Then("I see the image {string} full size", async ({ page }, name: string) => {
  await expect(page.getByRole("dialog", { name }).getByRole("img", { name })).toBeVisible();
});

Then(
  "the code in the message {string} is labelled {string}",
  async ({ page }, text: string, language: string) => {
    await expect(message(page, text).getByText(language, { exact: true })).toBeVisible();
  },
);

When("I copy the code in the message {string}", async ({ page }, text: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await message(page, text).getByRole("button", { name: "Copy code" }).click();
});

Then("the clipboard has {string}", async ({ page }, code: string) => {
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(code);
});

When("I turn on soft wrap in the message {string}", async ({ page }, text: string) => {
  await message(page, text).getByRole("button", { name: "Soft wrap" }).click();
});

Then("the code in the message {string} fits without scrolling", async ({ page }, text: string) => {
  const pre = message(page, text).locator("pre");
  await expect.poll(() => pre.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

Then("the message {string} is folded", async ({ page }, text: string) => {
  await expect(message(page, text).getByRole("button", { name: "Show more" })).toBeVisible();
});

Then("the message {string} is unfolded", async ({ page }, text: string) => {
  await expect(message(page, text).getByRole("button", { name: "Show less" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
});

const threadButton = (page: Page, text: string) =>
  page.getByRole("navigation", { name: "Threads" }).getByRole("button", { name: text });

Then("I see the thread {string}", async ({ page }, text: string) => {
  await expect(threadButton(page, text)).toBeVisible();
});

Then("I do not see the thread {string}", async ({ page }, text: string) => {
  await expect(threadButton(page, text)).toHaveCount(0);
});

const space = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const channelPicker = (page: Page) => page.getByRole("dialog", { name: /^Pin a channel to / });
const channelOption = (page: Page, name: string) =>
  channelPicker(page)
    .getByRole("option")
    .filter({ has: page.getByText(name, { exact: true }) });

When("I open the channel picker for the {string} space", async ({ page }, name: string) => {
  const actions = space(page, name).getByRole("button", { name: `${name} actions` });
  await actions.focus();
  await actions.press("Enter");
  await page.getByRole("menuitem", { name: "Pin a channel…" }).click();
});

When(
  "I choose {string} in the channel picker with the keyboard",
  async ({ page }, name: string) => {
    const search = channelPicker(page).getByRole("combobox");
    await expect(search).toBeFocused();
    await search.fill(name);
    await expect(channelOption(page, name)).toHaveAttribute("aria-selected", "true");
    await search.press("Enter");
  },
);

Then("the picker offers to move {string} from {string}", async ({ page }, channel, source) => {
  await expect(channelOption(page, channel)).toContainText(`Move pin here from ${source}`);
});

When("I open {string} from the {string} space", async ({ page }, channel, name) => {
  await space(page, name).getByRole("button", { name: channel, exact: true }).click();
});

When("I unpin {string} from the {string} space", async ({ page }, channel, name) => {
  const item = space(page, name);
  await item.getByRole("button", { name: channel, exact: true }).hover();
  await item.getByRole("button", { name: `${channel} pin actions` }).click();
  await page.getByRole("menuitem", { name: "Unpin" }).click();
});

When("I reload the app", async ({ page }) => {
  await page.reload();
});

Then(
  "the {string} space lists the thread {string}",
  async ({ page }, name: string, text: string) => {
    await expect(space(page, name).getByRole("button", { name: text })).toBeVisible();
  },
);

Then(
  "the {string} space does not list the thread {string}",
  async ({ page }, name: string, text: string) => {
    await expect(space(page, name).getByRole("button", { name: text })).toHaveCount(0);
  },
);

When("I show more threads in the {string} space", async ({ page }, name: string) => {
  await space(page, name).getByRole("button", { name: "More threads" }).click();
});

When("I collapse the {string} space", async ({ page }, name: string) => {
  await space(page, name).getByRole("button", { expanded: true }).click();
});

Then(
  "the {string} space has {int} unread thread(s)",
  async ({ page }, name: string, count: number) => {
    await expect(space(page, name)).toContainText(`${count} unread`);
  },
);

When("I add the space {string}", async ({ page }, name: string) => {
  await page.getByRole("button", { name: "New space" }).click();
  await page.getByRole("textbox", { name: "New space" }).fill(name);
  await page.getByRole("textbox", { name: "New space" }).press("Enter");
});

When("I rename the {string} space to {string}", async ({ page }, name: string, renamed: string) => {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: `${name} actions` })
    .click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByRole("textbox", { name: "Space name" }).fill(renamed);
  await page.getByRole("textbox", { name: "Space name" }).press("Enter");
});

When("I delete the {string} space", async ({ page }, name: string) => {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: `${name} actions` })
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
});

When(
  "I drag the thread {string} to the {string} space",
  async ({ page }, text: string, name: string) => {
    await threadButton(page, text).dragTo(space(page, name));
  },
);

When("I choose {string} in the spaces menu", async ({ page }, name: string) => {
  await page.getByRole("button", { name: "Spaces" }).click();
  await page.getByRole("menuitemcheckbox", { name }).click();
  await page.keyboard.press("Escape");
});

When("I hide the {string} space", async ({ page }, name: string) => {
  await space(page, name).hover();
  await space(page, name)
    .getByRole("button", { name: `${name} actions` })
    .click();
  await page.getByRole("menuitem", { name: "Hide" }).click();
});

Then("the {string} space lists {string}", async ({ page }, name: string, text: string) => {
  await expect(space(page, name).getByRole("button", { name: text, exact: true })).toBeVisible();
});

Then("the {string} space does not list {string}", async ({ page }, name: string, text: string) => {
  await expect(space(page, name).getByRole("button", { name: text, exact: true })).toHaveCount(0);
});

Then("I see the space {string}", async ({ page }, name: string) => {
  await expect(space(page, name)).toBeVisible();
});

Then("I do not see the space {string}", async ({ page }, name: string) => {
  await expect(space(page, name)).toHaveCount(0);
});

When("I show the settled threads", async ({ page }) => {
  await page.getByRole("button", { name: "Settled" }).click();
});
