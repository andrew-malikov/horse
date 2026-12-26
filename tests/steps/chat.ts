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

export const activePane = (page: Page) => page.locator("main [data-pane][data-active=true]");

export const threadSheet = (page: Page) =>
  activePane(page).getByRole("dialog", { name: "Thread", exact: true });

export const message = (page: Page, text: string) =>
  activePane(page).getByRole("listitem").filter({ hasText: text });

export const messageRow = (page: Page, text: string) => message(page, text).last();

export async function chooseFiles(page: Page) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    activePane(page).getByRole("button", { name: "Attach files" }).click(),
  ]);
  return chooser;
}

export const messageMenu = (page: Page, text: string) =>
  messageRow(page, text).getByRole("button", { name: "Message actions" });

export const editBox = (page: Page) =>
  page.getByRole("textbox", { name: "Edit message", exact: true });

export const threadButton = (page: Page, text: string) =>
  page.getByRole("navigation", { name: "Threads" }).getByRole("button", { name: text });

export const space = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });

export async function openCommandPalette(page: Page) {
  await expect(page.getByRole("contentinfo")).toBeVisible();
  // Browser round trips can outlast the 400 ms shortcut under load.
  await page.clock.setFixedTime(Date.now());
  await page.keyboard.press("Shift");
  await page.keyboard.press("Shift");
  await page.clock.setSystemTime(Date.now());
  await expect(page.getByPlaceholder("Type a command…")).toBeVisible();
}
