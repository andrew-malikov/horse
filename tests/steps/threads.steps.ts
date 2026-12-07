import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

import { mockBackend } from "@bun/mock";

const { Given, When, Then } = createBdd();

const open = async (page: Page, backend: ReturnType<typeof mockBackend>) => {
  await Promise.all(
    Object.entries(backend).map(([name, call]) =>
      page.exposeFunction(`horse${name[0]!.toUpperCase()}${name.slice(1)}`, call),
    ),
  );
  await page.goto("/");
};

Given("the app is open", ({ page }) => open(page, mockBackend()));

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

When("I open the person {string}", async ({ page }, name: string) => {
  await page.getByRole("region", { name: "People" }).getByRole("button", { name }).click();
});

Then(
  "the message {string} shows the image {string}",
  async ({ page }, text: string, name: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByRole("img", { name })).toBeVisible();
  },
);

Then(
  "the message {string} quotes {string} saying {string}",
  async ({ page }, text: string, user: string, quoted: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    const quote = message
      .getByRole("group", { name: "Linked messages" })
      .getByLabel(`${user}'s message`);
    await expect(quote).toContainText(quoted);
  },
);

Then(
  "the message {string} shows the file {string}",
  async ({ page }, text: string, name: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByText(name, { exact: true })).toBeVisible();
  },
);

Then(
  "the message {string} has {int} {string} reactions",
  async ({ page }, text: string, count: number, emoji: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await expect(message.getByLabel("Reactions")).toContainText(`${emoji} ${count}`);
  },
);

Then(
  "hovering the reactions on {string} lists {string}",
  async ({ page }, text: string, users: string) => {
    const message = page.getByRole("listitem").filter({ hasText: text });
    await message.getByLabel("Reactions").hover();
    await expect(page.getByRole("tooltip")).toContainText(users);
  },
);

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

Then("I see the channel {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("navigation", { name: "Channels" }).getByText(name)).toBeVisible();
});

When("I open the channel {string}", async ({ page }, name: string) => {
  await page.getByRole("navigation", { name: "Channels" }).getByRole("button", { name }).click();
});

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

Then("the conversation shows the file {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("listitem").getByText(name, { exact: true })).toBeVisible();
});

Then("the conversation does not show the image {string}", async ({ page }, name: string) => {
  await expect(page.locator("main").getByRole("img", { name })).toHaveCount(0);
});

When(
  "I type {string} in a reply and pick {string}",
  async ({ page }, typed: string, name: string) => {
    await page.getByRole("textbox", { name: "Reply" }).pressSequentially(typed);
    await page
      .getByRole("listbox", { name: "Emoji" })
      .getByRole("option", { name })
      .first()
      .click();
  },
);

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
  await expect(space(page, name).getByRole("button", { name: text })).toBeVisible();
});

Then("the {string} space does not list {string}", async ({ page }, name: string, text: string) => {
  await expect(space(page, name).getByRole("button", { name: text })).toHaveCount(0);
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
