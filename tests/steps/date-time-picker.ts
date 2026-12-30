import { expect, type Page } from "@playwright/test";

export async function chooseTime(page: Page, label: string, time: string) {
  await page.getByRole("button", { name: label }).click();
  await setTimeFields(page, time);
  await page.keyboard.press("Escape");
}

export async function setTimeFields(page: Page, time: string) {
  const [hour, minute] = time.split(":").map((part) => part.padStart(2, "0"));
  await page.getByRole("combobox", { name: "Hour" }).click();
  await page.getByRole("option", { name: hour, exact: true }).press("Enter");
  const minutes = page.getByRole("combobox", { name: "Minute" });
  await minutes.click();
  await page.getByRole("option", { name: minute, exact: true }).press("Enter");
  await expect(minutes).toBeFocused();
}
