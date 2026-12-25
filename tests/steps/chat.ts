import { expect, type Locator, type Page } from "@playwright/test";
import type { Backend } from "@view/backend";

export async function expectPaneWidth(row: Locator) {
  const [left, right] = await row.evaluate((element) => {
    const pane = element.closest("section")!.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    return [bounds.left - pane.left, pane.right - bounds.right];
  });
  expect(left).toBeCloseTo(0);
  expect(right).toBeCloseTo(0);
}

export const open = async (page: Page, backend: Omit<Backend, "subscribe">) => {
  await Promise.all(
    Object.entries(backend).map(([name, call]) =>
      page.exposeFunction(`horse${name[0]!.toUpperCase()}${name.slice(1)}`, call),
    ),
  );
  await page.goto("/");
};

export const threadSheet = (page: Page) =>
  page.getByRole("dialog", { name: "Thread", exact: true });

export const messageRow = (page: Page, text: string) =>
  page
    .getByRole("main")
    .or(threadSheet(page))
    .getByRole("listitem")
    .filter({ hasText: text })
    .last();

export const messageMenu = (page: Page, text: string) =>
  messageRow(page, text).getByRole("button", { name: "Message actions" });

export const editBox = (page: Page) =>
  page.getByRole("textbox", { name: "Edit message", exact: true });

export const message = (page: Page, text: string) =>
  page.getByRole("main").or(threadSheet(page)).getByRole("listitem").filter({ hasText: text });

export const threadButton = (page: Page, text: string) =>
  page.getByRole("navigation", { name: "Threads" }).getByRole("button", { name: text });

export const space = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

export const activePane = (page: Page) => page.locator("main [data-pane][data-active=true]");
