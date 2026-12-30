import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "@bun/mock";
import { open, space, threadButton } from "./chat";

const { Given, When, Then } = createBdd();

async function chooseSpaceAction(page: Page, name: string, action: string) {
  await space(page, name).click({ button: "right" });
  await page.evaluate((label) => window.horseSelectMenu([label]), action);
}

async function openSpaceDescription(page: Page, name: string) {
  await chooseSpaceAction(page, name, "Description & AI…");
  return page.getByRole("dialog", { name });
}

Given(
  /^the app starts with one open thread( and unavailable previews)?$/,
  async ({ page }, unavailable?: string) => {
    const backend = mockBackend(undefined, { followDesign: false });
    await backend.place({ threadId: "t3", space: "guest", settled: true });
    if (unavailable) backend.recentlySettled = async () => [];
    await open(page, backend);
    await expect(threadButton(page, "Anyone looked at why")).toBeVisible();
  },
);

Given("the app starts with an older settled thread beyond the first page", async ({ page }) => {
  const backend = mockBackend();
  await backend.place({ threadId: "e".repeat(26), space: "guest", settled: true });
  await backend.place({ threadId: "t3", space: "guest", settled: true });
  await open(page, backend);
  await expect(threadButton(page, "Anyone looked at why")).toBeVisible();
});

Then("I am caught up in {string}", async ({ page }, name: string) => {
  await expect(page.getByRole("button", { name: "Punch your break pass" })).toBeVisible();
  await expect(space(page, name)).toBeChecked();
  await expect(page.getByRole("textbox", { name: "Filter threads" })).toBeHidden();
});

When("I revisit {string} from the recently settled threads", async ({ page }, text: string) => {
  await page
    .getByRole("region", { name: "Recently settled" })
    .getByRole("button")
    .filter({ hasText: text })
    .click();
});

When("I show settled threads from the spaces menu", async ({ page }) => {
  await page.getByRole("button", { name: "Spaces", exact: true }).click();
  await page.getByRole("menuitem", { name: "Show settled threads" }).click();
});

Given("the app is open without providers", async ({ page }) => {
  const backend = mockBackend();
  await open(page, {
    ...backend,
    settings: async () => ({
      ...(await backend.settings()),
      adapters: { codex: false, claude: false },
    }),
  });
});

Then("I can edit channel rules without AI controls", async ({ page }) => {
  await expect(page.getByRole("button", { name: "AI routing" })).toHaveCount(0);
  await page.getByRole("button", { name: "Space rules" }).click();
  await expect(page.getByText("No channel rules yet.")).toBeVisible();
  await expect(page.getByText(/AI routing/)).toHaveCount(0);
});

Then("the thread {string} previews {string}", async ({ page }, root: string, preview: string) => {
  const row = threadButton(page, root);
  await row.scrollIntoViewIfNeeded();
  await expect(row).toContainText(preview);
});

When("I open {string} from the {string} space", async ({ page }, channel, name) => {
  await page
    .getByRole("navigation", { name })
    .getByRole("button", { name: channel, exact: true })
    .click();
});

Then(
  "the {string} space lists the thread {string}",
  async ({ page }, name: string, text: string) => {
    await space(page, name).click();
    await expect(threadButton(page, text)).toBeVisible();
  },
);

Then(
  "the {string} space does not list the thread {string}",
  async ({ page }, name: string, text: string) => {
    await space(page, name).click();
    await expect(threadButton(page, text)).toHaveCount(0);
  },
);

Then("the {string} space shows {string} items", async ({ page }, name: string, count: string) => {
  const label = count.endsWith("+") ? " or more items" : " total";
  const header = space(page, name);
  await expect(header).toContainText(`${count}${label}`);
});

Then(
  "the {string} space has {int} unread thread(s)",
  async ({ page }, name: string, count: number) => {
    await expect(space(page, name)).toContainText(`${count} unread`);
  },
);

When(
  "I create the space {string} with routing for {string} and tags {string}",
  async ({ page }, name: string, description: string, tags: string) => {
    await page.getByRole("button", { name: "New space" }).click();
    const sheet = page.getByRole("dialog", { name: "New space" });
    const create = sheet.getByRole("button", { name: "Create space" });
    const input = sheet.getByLabel("Space name");
    await expect(input).toBeFocused();
    await input.fill("   ");
    await expect(create).toBeDisabled();
    await input.fill(name);
    await sheet.getByLabel("Space description").fill(description);
    await sheet.getByLabel("Tags").fill(tags);
    await sheet.getByLabel("Include in AI routing").check();
    await create.click();
  },
);

Then("the {string} space has tags {string}", async ({ page }, name: string, tags: string) => {
  const sheet = await openSpaceDescription(page, name);
  await expect(sheet.getByLabel("Tags")).toHaveValue(tags);
  await sheet.getByRole("button", { name: "Cancel" }).click();
});

When("I switch to {string} from the space picker", async ({ page }, name: string) => {
  await page.getByRole("button", { name: /^(Switch space, |All spaces$)/ }).click();
  await page
    .getByRole("dialog", { name: "Switch space" })
    .getByRole("radio", { name, exact: true })
    .click();
});

When("I add the space {string}", async ({ page }, name: string) => {
  await page.getByRole("button", { name: "New space" }).click();
  await page.getByRole("textbox", { name: "Space name" }).fill(name);
  await page.getByRole("textbox", { name: "Space name" }).press("Enter");
});

When("I rename the {string} space to {string}", async ({ page }, name: string, renamed: string) => {
  await chooseSpaceAction(page, name, "Rename");
  await page.getByRole("textbox", { name: "Space name" }).fill(renamed);
  await page.getByRole("textbox", { name: "Space name" }).press("Enter");
});

When("I delete the {string} space", async ({ page }, name: string) => {
  await chooseSpaceAction(page, name, "Delete");
  const dialog = page.getByRole("dialog").filter({ hasText: name });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Delete space" }).click();
});

When(
  "I drag the thread {string} to the {string} space",
  async ({ page }, text: string, name: string) => {
    await threadButton(page, text).dragTo(space(page, name));
  },
);

When("I choose {string} in the spaces menu", async ({ page }, name: string) => {
  await page.getByRole("button", { name: "Spaces" }).click();
  await page.getByRole("menuitemcheckbox", { name, exact: true }).click();
  await page.keyboard.press("Escape");
});

When("I hide the {string} space", async ({ page }, name: string) => {
  await chooseSpaceAction(page, name, "Hide");
});

Then("the {string} space lists {string}", async ({ page }, name: string, text: string) => {
  await expect(
    page.getByRole("navigation", { name }).getByRole("button", { name: text, exact: true }),
  ).toBeVisible();
});

Then("the {string} space does not list {string}", async ({ page }, name: string, text: string) => {
  await expect(
    page.getByRole("navigation", { name }).getByRole("button", { name: text, exact: true }),
  ).toHaveCount(0);
});

Then("I see the space {string}", async ({ page }, name: string) => {
  await expect(space(page, name)).toBeVisible();
});

Then("I do not see the space {string}", async ({ page }, name: string) => {
  await expect(space(page, name)).toHaveCount(0);
});

When("I choose the destination space {string}", async ({ page }, name) => {
  await page.getByRole("menuitem", { name, exact: true }).click();
});

When("I open space rules", async ({ page }) => {
  await page.getByRole("button", { name: "Space rules" }).click();
});

When(
  "I route mentions in {string} to {string}",
  async ({ page }, channels: string, destination: string) => {
    await page.getByRole("button", { name: "Add rule" }).click();
    for (const name of channels.split(", ")) {
      // oxlint-disable-next-line no-await-in-loop -- select each channel in the same picker
      await page.getByRole("option", { name, exact: true }).click();
    }
    await page.keyboard.press("Escape");
    await expect(page.getByPlaceholder("Search channels…")).toBeHidden();
    await page.getByRole("combobox", { name: "Move to" }).last().click();
    await page
      .getByRole("option", { name: destination.replace(/ \(hidden\)$/, " Hidden"), exact: true })
      .click();
  },
);

When("I move the second rule up and save", async ({ page }) => {
  await page.getByRole("button", { name: "Rule 2 actions" }).click();
  await page.getByRole("menuitem", { name: "Move up" }).click();
  await page.getByRole("button", { name: "Save rules" }).click();
  await expect(page.getByRole("dialog", { name: "Space rules" })).toBeHidden();
});

Then(
  "the first rule routes {string} to {string}",
  async ({ page }, channels: string, destination: string) => {
    const rule = page.getByRole("listitem", { name: "Rule 1", exact: true });
    await expect(
      rule.getByRole("button", { name: `Channels for rule 1: ${channels}` }),
    ).toBeVisible();
    await expect(rule.getByRole("combobox", { name: "Move to" })).toHaveText(destination);
  },
);

Given("the first Guest request fails with empty spaces hidden", ({ page }) => {
  const backend = mockBackend();
  let first = true;
  return open(page, {
    ...backend,
    settings: async () => ({ ...(await backend.settings()), hideEmpty: true }),
    threads: async (query) => {
      if (first && query.space === "guest") {
        first = false;
        throw new Error("Offline");
      }
      return backend.threads(query);
    },
  });
});

Then("rule 1 takes priority for {string}", async ({ page }, channel: string) => {
  await expect(page.getByText(`Rule 1 already handles ${channel}.`)).toBeVisible();
});

When("I drag the space {string} onto {string}", async ({ page }, from: string, to: string) => {
  await space(page, from).dragTo(space(page, to));
});

Then(
  "the space {string} appears before {string}",
  async ({ page }, first: string, second: string) => {
    await expect(space(page, first)).toBeVisible();
    await expect(space(page, second)).toBeVisible();
    await expect
      .poll(
        async () =>
          (await space(page, first).boundingBox())!.x <
          (await space(page, second).boundingBox())!.x,
      )
      .toBe(true);
  },
);

When(
  "I include {string} in AI routing for {string}",
  async ({ page }, name: string, description: string) => {
    const dialog = await openSpaceDescription(page, name);
    await dialog.getByLabel("Space description").fill(description);
    await dialog.getByLabel("Include in AI routing").check();
    await dialog.getByRole("button", { name: "Save" }).click();
  },
);

Then(
  "{string} still accepts AI routing for {string}",
  async ({ page }, name: string, description: string) => {
    const dialog = await openSpaceDescription(page, name);
    await expect(dialog.getByLabel("Space description")).toHaveValue(description);
    await expect(dialog.getByLabel("Include in AI routing")).toBeChecked();
    await dialog.getByRole("button", { name: "Cancel" }).click();
  },
);

When(
  "I select the routing model {string} for {string}",
  async ({ page }, model: string, provider: string) => {
    const dialog = page.getByRole("dialog", { name: "Settings / Models" });
    const picker = dialog
      .getByRole("region", { name: "AI routing" })
      .getByRole("button", { name: "Provider and model" });
    await picker.click();
    await page.getByRole("menuitem", { name: provider, exact: true }).click();
    await picker.click();
    await page.getByRole("menuitem", { name: model }).click();
    await dialog.getByRole("button", { name: "Close" }).click();
  },
);

Then(
  "the routing model is {string} for {string}",
  async ({ page }, model: string, provider: string) => {
    const dialog = page.getByRole("dialog", { name: "Settings / Models" });
    const routing = dialog.getByRole("region", { name: "AI routing" });
    await expect(routing.getByRole("button", { name: "Provider and model" })).toHaveAttribute(
      "title",
      provider + " · " + model,
    );
    await dialog.getByRole("button", { name: "Close" }).click();
  },
);

When("I toggle AI routing", async ({ page }) => {
  await page.getByRole("button", { name: "AI routing" }).click();
});

Then(/^AI routing is (enabled|disabled)$/, async ({ page }, state: string) => {
  await expect(page.getByRole("button", { name: "AI routing" })).toHaveAttribute(
    "aria-pressed",
    String(state === "enabled"),
  );
});

for (const action of ["Pin", "Unpin"]) {
  When(`I ${action.toLowerCase()} the thread {string}`, async ({ page }, text: string) => {
    const row = threadButton(page, text).locator("..");
    await threadButton(page, text).hover();
    await row.getByRole("button", { name: action + " thread", exact: true }).click();
  });
}
Then("{string} precedes {string} in spaces", async ({ page }, first: string, second: string) => {
  await expect(threadButton(page, first).or(threadButton(page, second))).toContainText([
    first,
    second,
  ]);
});

When("I Shift-click {string} in Spaces", async ({ page }, text) => {
  await threadButton(page, text).click({ modifiers: ["Shift"] });
});

Given("a channel rule routed the design thread to Imbox", async ({ page }) => {
  await page.evaluate(() => {
    const event = {
      id: "rule",
      at: Date.now(),
      threadId: "e".repeat(26),
      title: "Design discussion",
      status: "rule",
      space: "imbox",
    };
    window.dispatchEvent(new CustomEvent("horse:update", { detail: { type: "routing", event } }));
  });
});

When("I open the design thread from its routing entry", async ({ page }) => {
  await page
    .getByRole("button", { name: /Design discussion.*Guest → Imbox · Channel rule/ })
    .click();
});
