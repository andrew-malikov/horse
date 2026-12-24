import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

const channelList = (page: Page) => page.getByRole("navigation", { name: "Channels" });

const channelRow = (page: Page, name: string) =>
  channelList(page).getByRole("button", { name, exact: true });

Then("the {string} tab reports {string}", async ({ page }, name: string, description: string) => {
  await expect(page.getByRole("radio", { name, exact: true })).toHaveAccessibleDescription(
    description,
  );
});

When("I show the {string} list", async ({ page }, name: string) => {
  await page.getByRole("radio", { name }).click();
});

When("I filter the collection by {string}", ({ page }, query: string) =>
  page.getByRole("dialog").getByRole("combobox").fill(query),
);

When(
  "I drag the channel {string} above {string}",
  async ({ page }, name: string, target: string) => {
    await channelRow(page, name).dragTo(channelRow(page, target), {
      targetPosition: { x: 80, y: 5 },
    });
  },
);

Then(
  "{string} appears before {string} in the channel list",
  async ({ page }, first: string, second: string) => {
    await expect(channelRow(page, first).or(channelRow(page, second))).toContainText([
      first,
      second,
    ]);
  },
);

Then(
  "the sidebar shows channel ID {string} and URL name {string}",
  async ({ page }, id: string, slug: string) => {
    const details = channelList(page).getByRole("dialog");
    await expect(details.getByText(id, { exact: true }).and(details.locator("dd"))).toBeVisible();
    await expect(details.getByText(slug, { exact: true })).toBeVisible();
  },
);

Then("I see the channel {string}", async ({ page }, name: string) => {
  await expect(channelRow(page, name)).toBeVisible();
});

When("I unmute the selected channels", async ({ page }) => {
  await page.getByRole("button", { name: "Unmute", exact: true }).click();
});

When("I select the channel {string}", async ({ page }, name: string) => {
  const row = channelRow(page, name);
  await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
});

When("I Shift-click the channel {string}", async ({ page }, name: string) => {
  await channelRow(page, name).click({ modifiers: ["Shift"] });
});

When("I open the channel {string}", async ({ page }, name: string) => {
  await channelRow(page, name).click();
});

Then("I do not see the channel {string}", async ({ page }, name: string) => {
  await expect(channelRow(page, name)).toBeHidden();
});

When(
  "I drag the category {string} above {string}",
  async ({ page }, name: string, target: string) => {
    await channelRow(page, name).dragTo(channelRow(page, target), {
      targetPosition: { x: 60, y: 4 },
    });
  },
);

Then("the first channel category is {string}", async ({ page }, name: string) => {
  await expect(
    page.getByRole("navigation", { name: "Channels" }).getByRole("group").first(),
  ).toHaveAccessibleName(name);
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

Then(
  "{string} shows the status emoji {string} for {string} in the channel list",
  async ({ page }, name: string, emoji: string, text: string) => {
    await expect(channelRow(page, name).getByTitle(text).getByRole("img")).toHaveAttribute(
      "alt",
      `:${emoji}:`,
    );
  },
);
