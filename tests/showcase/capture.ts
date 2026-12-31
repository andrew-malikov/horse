import { chromium, type Locator } from "@playwright/test";
import { createServer } from "vite";
import { activePane, open, threadButton } from "../steps/chat";
import { now, workspace } from "./workspace";

const server = await createServer({
  root: "tests/harness",
  configFile: "vite.config.ts",
  server: { host: "127.0.0.1", port: 0 },
});
const browser = await chromium.launch();
try {
  await server.listen();
  await Promise.all([capture("dark"), capture("light")]);
} finally {
  await browser.close();
  await server.close();
}

async function capture(theme: "dark" | "light") {
  const page = await browser.newPage({
    baseURL: server.resolvedUrls!.local[0],
    viewport: { width: 1176, height: 744 },
    deviceScaleFactor: 2,
    timezoneId: "UTC",
    locale: "en-US",
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (err) => console.error(err));
  await page.clock.setFixedTime(now);
  await open(page, await workspace(theme));

  await page.getByRole("radio", { name: "Launch" }).click();
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("horse:update", { detail: { type: "online", online: true } }),
    ),
  );
  await threadButton(page, "Cover for offline").click();
  await page.getByRole("button", { name: "More threads" }).click();
  await page.getByRole("button", { name: "More threads" }).click();
  await page.getByRole("button", { name: "View Sunrise at the lake.svg" }).waitFor();
  await page.getByTitle("Limit offline tiles to the trail corridor").waitFor();
  await page.locator("pre code span").first().waitFor();
  await save(page.locator("body"), "threads", theme);

  await threadButton(page, "Offline maps are ready").click();
  await activePane(page)
    .getByRole("button", { name: /Trim offline/ })
    .click();
  await page.getByRole("button", { name: "Blindprove" }).waitFor();
  await save(page.getByLabel("GitLab merge request"), "review", theme);
  await page.keyboard.press("Escape");

  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  const input = page.getByRole("textbox", { name: "Private question" });
  await input.fill("Compare pack sizes");
  await input.press("Enter");
  await page
    .frameLocator('iframe[title="Offline map size"]')
    .frameLocator("iframe")
    .getByText("North Fork")
    .waitFor();
  await page.getByRole("button", { name: "Insert into reply" }).waitFor();
  await save(activePane(page), "agent", theme);

  await page.keyboard.press("Shift");
  await page.keyboard.press("Shift");
  const palette = page.getByPlaceholder("Type a command…");
  await palette.fill("offline");
  await palette.press("Tab");
  await page.getByRole("option").filter({ hasText: "Offline map feedback" }).waitFor();
  await save(page.getByRole("dialog"), "search", theme);
  await page.keyboard.press("Escape");
  await palette.waitFor();
  await page.keyboard.press("Escape");

  await page
    .getByRole("navigation", { name: "Modes" })
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await page.setViewportSize({ width: 1100, height: 792 });
  await page.getByLabel("Work week", { exact: true }).click();
  await page.getByTitle("Offline maps · 12:00 – 13:00", { exact: true }).click();
  await page.getByRole("link", { name: "Join meeting" }).waitFor();
  await page.getByRole("group", { name: "Offline maps" }).locator("img").last().waitFor();
  await page.getByLabel("Weekly calendar").evaluate((grid) => grid.scrollBy(0, 64));
  await save(page.locator("body"), "calendar", theme);
  await page.close();
}

async function save(subject: Locator, name: string, theme: string) {
  const page = subject.page();
  await page.mouse.move(0, 0);
  const png = await subject.screenshot({ animations: "disabled", caret: "hide" });
  // Frame the captured pixels in a separate page so the app layout stays untouched.
  const frame = await browser.newPage({
    deviceScaleFactor: 2,
    viewport: { width: 1280, height: 900 },
  });
  const background =
    theme === "dark" ? "#233b4c, #51425b 55%, #a46355" : "#c4e1e6, #d9d7ee 55%, #ffd2ac";
  await frame.setContent(`<style>
    body{margin:0}
    main{width:fit-content;padding:36px;background:linear-gradient(125deg,${background})}
    img{display:block;border-radius:14px;box-shadow:0 12px 28px -6px #11132455,0 2px 5px #11132422}
  </style><main><img srcset="data:image/png;base64,${png.toString("base64")} 2x"></main>`);
  await frame
    .locator("main")
    .screenshot({ path: `assets/screenshots/${name}${theme === "dark" ? "" : "-light"}.png` });
  await frame.close();
  console.log(name, theme);
}
