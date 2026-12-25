import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "@bun/mock";
import { activePane, open } from "./chat";

const { Given, When, Then } = createBdd();

const searchInput = (page: Page) => page.getByRole("combobox", { name: "Search Mattermost" });

const commandInput = (page: Page) => page.getByPlaceholder("Type a command…");

const frequentThreads = (page: Page) =>
  page.getByRole("group", { name: "Most opened threads" }).getByRole("option");

const filterSuggestion = (page: Page, label: string, group: string) =>
  page.getByRole("group", { name: group }).getByRole("option").filter({ hasText: label });

When("I press {string} in the command bar", ({ page }, key: string) =>
  commandInput(page).press(key),
);

When(
  "I replace {string} with {string} using Ctrl+A in the {word} bar",
  async ({ page }, original: string, replacement: string, bar: string) => {
    const input = bar === "search" ? searchInput(page) : commandInput(page);
    await input.fill(original);
    await input.press("Control+a");
    await page.keyboard.insertText(replacement);
    await expect(input).toHaveValue(replacement);
  },
);

Then(
  "the most opened threads show {string} before {string}",
  async ({ page }, first: string, second: string) => {
    await expect(frequentThreads(page)).toContainText([first, second]);
  },
);

When("I reopen the thread containing {string}", ({ page }, text: string) =>
  frequentThreads(page).filter({ hasText: text }).click(),
);

When("I type {string} in the command palette and press Tab", async ({ page }, query: string) => {
  await commandInput(page).fill(query);
  await commandInput(page).press("Tab");
});

Then("the search input contains {string}", async ({ page }, query: string) => {
  await expect(searchInput(page)).toBeFocused();
  await expect(searchInput(page)).toHaveValue(query);
});

When("I press {string} in the search input", ({ page }, key: string) =>
  searchInput(page).press(key),
);

When("I enter {string} in the search input", ({ page }, query: string) =>
  searchInput(page).fill(query),
);

Then(
  "I see the filter suggestion {string} under {string}",
  async ({ page }, label: string, group: string) => {
    await expect(filterSuggestion(page, label, group)).toBeVisible();
  },
);

When(
  "I choose the filter suggestion {string} under {string}",
  ({ page }, label: string, group: string) => filterSuggestion(page, label, group).click(),
);

Then("the search input contains a date after {string}", async ({ page }, prefix: string) => {
  await expect(searchInput(page)).toBeFocused();
  const input = await searchInput(page).inputValue();
  expect(input.startsWith(prefix)).toBe(true);
  expect(input.slice(prefix.length)).toMatch(/^\d{4}-\d{2}-\d{2} $/);
});

Then("the search groups are {string}", async ({ page }, groups: string) => {
  await expect(page.getByRole("listbox").getByRole("group")).toHaveCount(groups.split(", ").length);
  await expect(page.locator("[cmdk-group-heading]")).toHaveText(groups.split(", "));
});

Then(
  "{string} has a search avatar under {string}",
  async ({ page }, label: string, group: string) => {
    const result = page
      .getByRole("group", { name: group })
      .getByRole("option")
      .filter({ hasText: label });
    await expect(result.locator("[data-slot=avatar-image]")).toBeVisible();
  },
);

Then(
  "the search preview highlights {string} in {string}",
  async ({ page }, match: string, text: string) => {
    const result = page.getByRole("option").filter({ hasText: text });
    await expect(result.locator("mark").filter({ hasText: match }).first()).toBeVisible();
    await expect(result).not.toContainText("**");
  },
);

When(
  "I open the search result {string} under {string}",
  async ({ page }, result: string, group: string) => {
    const option = page
      .getByRole("group", { name: group })
      .getByRole("option")
      .filter({ hasText: result });
    await expect(option).toBeVisible();
    await option.click();
    await expect(page.getByRole("dialog", { name: "Search Mattermost" })).toBeHidden();
  },
);

Then("the conversation is titled {string}", async ({ page }, title: string) => {
  await expect(
    activePane(page).locator(":scope > header").getByText(title, { exact: true }),
  ).toBeVisible();
});

When("I refine a search while its first request is still running", async ({ page }) => {
  const requests: string[] = [];
  const first = Promise.withResolvers<void>();
  const backend = mockBackend();
  await open(page, {
    ...backend,
    search: async (query) => {
      requests.push(query);
      if (query === "agents") await first.promise;
      return backend.search(query);
    },
  });
  await expect(page.getByRole("button", { name: "Go back" })).toBeVisible();
  await page.clock.install();
  await page.keyboard.press("Shift");
  await page.keyboard.press("Shift");
  await commandInput(page).fill("agents");
  await commandInput(page).press("Tab");
  await expect.poll(() => requests).toEqual(["agents"]);
  await searchInput(page).fill("bo");
  await page.clock.runFor(300);
  await searchInput(page).fill("@bob");
  await page.clock.runFor(300);
  expect(requests).toEqual(["agents"]);
  await page.clock.runFor(550);
  await expect.poll(() => requests).toEqual(["agents", "@bob"]);
  await expect(page.getByRole("option", { name: /Bob Builder/ })).toBeVisible();
  first.resolve();
});

Then("I see the results for the refined search", async ({ page }) => {
  await expect(page.getByRole("option", { name: /Bob Builder/ })).toBeVisible();
  await expect(page.getByRole("option", { name: "agents" })).toHaveCount(0);
});

Then("Escape returns me to the original command text", async ({ page }) => {
  await searchInput(page).press("Escape");
  await expect(commandInput(page)).toHaveValue("agents");
  await expect(commandInput(page)).toBeFocused();
});

Given("the first request for most opened threads fails", ({ page }) => {
  const backend = mockBackend();
  let first = true;
  return open(page, {
    ...backend,
    frequentThreads: async () => {
      if (first) {
        first = false;
        throw new Error("Offline");
      }
      return backend.frequentThreads();
    },
  });
});

When("I retry most opened threads with the keyboard", async ({ page }) => {
  const retry = frequentThreads(page).filter({ hasText: "Retry" });
  await expect(retry).toBeVisible();
  await commandInput(page).press("Home");
  await expect(retry).toHaveAttribute("aria-selected", "true");
  await commandInput(page).press("Enter");
});

Then("I can reopen {string} from the command bar", async ({ page }, text: string) => {
  await expect(frequentThreads(page).filter({ hasText: text })).toBeVisible();
  await expect(commandInput(page)).toBeFocused();
});
