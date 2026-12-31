import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { activePane, chooseFiles, editBox, message, messageRow, open, threadSheet } from "./chat";
import { chooseTime } from "./date-time-picker";

const { Given, When, Then } = createBdd();

// A 1×1 PNG, so the preview has something to draw.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const delayedReply = new WeakMap<Page, () => void>();

When("I draft the reply {string}", async ({ page }, text: string) => {
  await activePane(page).getByRole("textbox", { name: "Reply" }).fill(text);
});

When("I select the whole reply with Ctrl+A and type {string}", async ({ page }, text: string) => {
  await activePane(page).getByRole("textbox", { name: "Reply" }).press("Control+a");
  await page.keyboard.insertText(text);
});

async function showUpload(page: Page, uploadId: string | undefined) {
  await page.evaluate((id) => {
    const progress = { sent: 36_000_000, total: 60_000_000, secondsLeft: 5 };
    window.dispatchEvent(
      new CustomEvent("horse:update", { detail: { type: "upload", id, progress } }),
    );
  }, uploadId);
}

Given("the first upload pauses at 60 percent", ({ page }) => {
  const backend = mockBackend();
  const cancelled = Promise.withResolvers<void>();
  let paused: string | undefined;
  return open(page, {
    ...backend,
    reply: async (input) => {
      if (paused) return backend.reply(input);
      paused = input.uploadId;
      await showUpload(page, paused);
      await cancelled.promise;
      return "cancelled";
    },
    cancelUpload: (id) => {
      if (id === paused) cancelled.resolve();
    },
  });
});

Then("I see the upload progress for {string}", async ({ page }, name: string) => {
  const pane = activePane(page);
  await expect(pane.getByRole("progressbar", { name: "Uploading " + name })).toHaveAttribute(
    "aria-valuenow",
    "60",
  );
  await expect(pane.getByText("36.0 of 60 MB", { exact: false })).toBeVisible();
});

When("I cancel the upload", async ({ page }) => {
  await activePane(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(activePane(page).getByRole("textbox", { name: "Reply" })).toBeEditable();
});

Given("the first reply is delayed", ({ page }) => {
  const backend = mockBackend();
  const gate = Promise.withResolvers<void>();
  return open(page, {
    ...backend,
    reply: async (input) => {
      if (delayedReply.has(page)) return backend.reply(input);
      await showUpload(page, input.uploadId);
      delayedReply.set(page, gate.resolve);
      await gate.promise;
      throw new Error("Temporarily offline");
    },
  });
});

When("the delayed reply fails", async ({ page }) => {
  await expect.poll(() => delayedReply.has(page)).toBe(true);
  delayedReply.get(page)!();
  await expect(activePane(page).getByRole("textbox", { name: "Reply" })).toBeEditable();
});

Then("the composer has no send error", async ({ page }) => {
  await expect(activePane(page).getByRole("alert")).toHaveCount(0);
});

Given("clearing the sent draft fails once", ({ page }) => {
  const backend = mockBackend();
  let fail = true;
  return open(page, {
    ...backend,
    draft: (request) => {
      if (fail && request.patch?.state === null) {
        fail = false;
        throw new Error("Disk unavailable");
      }
      return backend.draft(request);
    },
  });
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
      return backend.reply(input);
    },
  });
});

When("I complete {string} in a reply", async ({ page }, handle: string) => {
  const reply = activePane(page).getByRole("textbox", { name: "Reply" });
  await reply.pressSequentially(handle);
  await page.getByRole("option", { name: "Release rotation" }).click();
  await reply.press("Enter");
});

When("I mention {string} in a reply", async ({ page }, name: string) => {
  const reply = activePane(page).getByRole("textbox", { name: "Reply" });
  await reply.pressSequentially("@" + name.slice(0, 2));
  await page.getByRole("option", { name }).click();
  await reply.press("Enter");
});

When("I cancel the edit with Escape", async ({ page }) => {
  await editBox(page).press("Escape");
  await expect(editBox(page)).toBeHidden();
});

Then("the only collection result contains {string}", async ({ page }, text: string) => {
  await expect(page.getByRole("dialog").getByRole("option")).toContainText(text);
});

Then("Drafts is empty", async ({ page }) => {
  await expect(page.getByRole("dialog").getByText("No drafts.")).toBeVisible();
});

When("I paste the text {string} into the reply", async ({ page }, text: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await activePane(page).getByRole("textbox", { name: "Reply" }).press("ControlOrMeta+v");
});

When(
  /^I (paste|drop) the file "([^"]+)" into the reply$/,
  async ({ page }, action: string, name: string) => {
    await activePane(page)
      .getByRole("textbox", { name: "Reply" })
      .evaluate(
        (element, payload) => {
          const data = new DataTransfer();
          data.items.add(new File(["content"], payload.name, { type: "text/plain" }));
          const init = { bubbles: true, cancelable: true };
          element.dispatchEvent(
            payload.action === "paste"
              ? new ClipboardEvent("paste", { ...init, clipboardData: data })
              : new DragEvent("drop", { ...init, dataTransfer: data }),
          );
        },
        { action, name },
      );
    await expect(activePane(page).getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  },
);

When("I paste a screenshot into the reply", async ({ page }) => {
  await page.evaluate(
    async (bytes) => {
      const image = new Blob([new Uint8Array(bytes)], { type: "image/png" });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": image })]);
    },
    [...png],
  );
  await activePane(page).getByRole("textbox", { name: "Reply" }).press("ControlOrMeta+v");
});

When("I attach the image {string}", async ({ page }, name: string) => {
  const chooser = await chooseFiles(page);
  await chooser.setFiles({ name, mimeType: "image/png", buffer: png });
});

When("I attach the file {string}", async ({ page }, name: string) => {
  const chooser = await chooseFiles(page);
  await chooser.setFiles({ name, mimeType: "text/plain", buffer: Buffer.from("notes") });
});

When("I remove the attachment {string}", async ({ page }, name: string) => {
  await activePane(page)
    .getByRole("button", { name: `Remove ${name}` })
    .click();
});

Then("the reply box shows the image {string}", async ({ page }, name: string) => {
  await expect(activePane(page).getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  await expect(activePane(page).getByRole("img", { name })).toBeVisible();
});

When("I send the reply", async ({ page }) => {
  await activePane(page).getByRole("textbox", { name: "Reply" }).press("Enter");
});

When("I make {string} bold in the reply box", async ({ page }, text: string) => {
  const draft = activePane(page).getByRole("textbox", { name: "Reply" });
  await draft.fill(text);
  await draft.press("Home");
  await draft.press("Shift+End");
  await activePane(page).getByRole("button", { name: "Toggle formatting" }).click();
  await activePane(page).getByRole("button", { name: "Bold", exact: true }).click();
  await expect(draft).toHaveText(`**${text}**`);
});

When("I add the emoji {string} at the end of the reply", async ({ page }, emoji: string) => {
  const draft = activePane(page).getByRole("textbox", { name: "Reply" });
  await draft.press("End");
  await draft.press("Space");
  await activePane(page).getByRole("button", { name: "Pick emoji" }).click();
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
  await expect(activePane(page).getByRole("button", { name: "Send later" })).toHaveCount(0);
});

Then("I see the send error {string}", async ({ page }, error: string) => {
  await expect(activePane(page).getByRole("alert")).toContainText(error);
});

Then("the reply draft is empty", async ({ page }) => {
  await expect(activePane(page).getByRole("textbox", { name: "Reply" })).toHaveText("");
  await expect(activePane(page).getByRole("button", { name: "Send", exact: true })).toBeDisabled();
});

Then("the reply draft contains {string}", async ({ page }, text: string) => {
  await expect(activePane(page).getByRole("textbox", { name: "Reply" })).toHaveText(text);
});

When(
  "I schedule the reply {string} for tomorrow at {string}",
  async ({ page }, text: string, time: string) => {
    await activePane(page).getByRole("textbox", { name: "Reply" }).fill(text);
    await activePane(page).getByRole("button", { name: "Send later" }).click();
    const delivery = page.getByRole("dialog", { name: "Delivery options" });
    await delivery.getByRole("button", { name: /Tomorrow/ }).click();
    await delivery.getByRole("button", { name: "Pick date and time" }).click();
    await delivery.getByLabel("Send time").fill(time);
    await delivery.getByRole("button", { name: "Schedule send" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: text })).toHaveCount(0);
  },
);

Then("I see the scheduling confirmation", async ({ page }) => {
  await expect(page.getByRole("status").filter({ hasText: "Scheduled for" })).toBeVisible();
});

Then("the conversation shows the file {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("listitem").getByText(name, { exact: true })).toBeVisible();
});

Then("the conversation does not show the image {string}", async ({ page }, name: string) => {
  await expect(activePane(page).getByRole("img", { name })).toHaveCount(0);
});

When(
  "I type {string} in a reply and pick {string}",
  async ({ page }, typed: string, name: string) => {
    const reply = activePane(page).getByRole("textbox", { name: "Reply" });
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
  const reply = activePane(page).getByRole("textbox", { name: "Reply" });
  await activePane(page).getByRole("button", { name: "Pick emoji" }).click();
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

When("I search the emoji picker for {string} and pick {string}", async ({ page }, term, name) => {
  const input = page.getByRole("combobox", { name: "Search emoji" });
  await expect(input).toBeFocused();
  await input.fill(term);
  await expect(page.getByRole("option", { name, exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await input.press("Enter");
});

Then("the link to {string} precedes {string} in the draft", async ({ page }, text, draft) => {
  const id = await messageRow(page, text).getAttribute("data-message-id");
  await expect(threadSheet(page).getByRole("textbox", { name: "Reply in thread" })).toHaveText(
    `https://mock.example.com/team/pl/${id}\n${draft}`,
    { useInnerText: true },
  );
});

When(
  "I edit the {string} reply {string} to {string} at {string}",
  async ({ page }, originalTime: string, before: string, after: string, newTime: string) => {
    await page.getByRole("option", { name: "Scheduled", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByPlaceholder("Search scheduled messages…").fill(before);
    await dialog.getByRole("option").filter({ hasText: before }).click();
    await dialog.getByLabel("Message", { exact: true }).fill(after);
    await expect(dialog.getByLabel("Send at (local time)")).toContainText(originalTime);
    await chooseTime(page, "Send at (local time)", newTime);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await dialog.getByPlaceholder("Search scheduled messages…").fill(after);
  },
);
Then("I can cancel the {string} reply {string}", async ({ page }, time: string, text: string) => {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("option").filter({ hasText: text }).click();
  await expect(dialog.getByLabel("Send at (local time)")).toContainText(time);
  await dialog.getByRole("button", { name: "Cancel message" }).click();
  await dialog.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(dialog.getByRole("status")).toContainText("Scheduled message cancelled.");
  await dialog.getByPlaceholder("Search scheduled messages…").clear();
  await expect(dialog.getByRole("status")).toContainText("No scheduled messages.");
});

When("I complete the channel in {string} with Enter", async ({ page }, text: string) => {
  const reply = activePane(page).getByRole("textbox", { name: "Reply" });
  await reply.pressSequentially(text);
  await expect(page.getByRole("option", { name: /~design-team/ })).toBeVisible();
  await reply.press("Enter");
  await reply.press("Enter");
});
