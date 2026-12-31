import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import type { Ask } from "@domain/thread";
import { open, activePane } from "./chat";

const { Given, When, Then } = createBdd();
const chart = (page: Page) => page.getByRole("region", { name: "Breakdown" });
const content = (page: Page) => chart(page).frameLocator("iframe").frameLocator("iframe");

Given("the desktop browser adds its native bridges to child frames", async ({ page }) => {
  await page.addInitScript(() => {
    if (window === top) return;
    for (const bridge of ["Event", "Host", "Bun", "Internal"]) {
      Object.defineProperty(window, "__electrobun" + bridge + "Bridge", {
        value: {},
        configurable: true,
      });
    }
  });
});

Given("the host injects a locked Electrobun bridge into child frames", async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== top) Object.defineProperty(window, "__electrobunHostBridge", { value: {} });
  });
});

Given("the agent publishes two visuals in a private chat", async ({ page }) => {
  // Let frames inherit Horse's color-scheme instead of overriding every frame with Playwright's light default.
  await page.emulateMedia({ colorScheme: null });
  await page.setViewportSize({ width: 780, height: 850 });
  const history: Record<string, Ask[]> = {};
  await open(page, {
    ...mockBackend(),
    asks: async () => history,
    ask: async ({ messageId, text, chat }) => {
      const reply = {
        answer: "Sales doubled.",
        visuals: [
          {
            title: "Breakdown",
            height: 500,
            html: `<style>body{height:132px;margin:0}@media(min-width:650px){body{height:300px}}</style>
              <button>More</button><output>0</output><p></p><script>
              const count = document.querySelector("output");
              document.querySelector("button").onclick = () => count.value++;
              try { top.document.title; count.value = "host access"; } catch {}
              try { localStorage.getItem("key"); count.value = "storage access"; } catch {}
              if (Object.getOwnPropertyNames(window).some(name=>name.startsWith("__electrobun"))) count.value="bridge access";
              document.querySelector("p").innerHTML = matchMedia("(prefers-color-scheme:dark)").matches ? "Dark" : "Light";
              fetch("https://example.invalid/visual").then(()=>count.value="network access").catch(()=>{});
              </script>`,
          },
          { title: "Forecast", height: 160, html: "<b>Up 12%</b>" },
        ],
      };
      history[messageId] = [{ question: text, chat, ...reply }];
      return reply;
    },
  });
  await activePane(page).getByRole("button", { name: "Ask about this thread" }).click();
  await page.getByRole("button", { name: "Summarize the discussion" }).click();
});

Then("both visuals appear in order and work in isolation", async ({ page }) => {
  const chat = page.getByRole("complementary", { name: "Private thread chat" });
  await expect(chat.getByRole("heading")).toHaveText(["Breakdown", "Forecast"]);
  await expect(
    chat.frameLocator('iframe[title="Forecast"]').frameLocator("iframe").getByText("Up 12%"),
  ).toBeVisible();
  const frame = content(page);
  await expect(frame.getByText("Dark")).toBeVisible();
  await frame.getByRole("button", { name: "More" }).click();
  await expect(frame.locator("output")).toHaveText("1");
});

When("I expand the first visual and return", async ({ page }) => {
  await chart(page).getByRole("button", { name: "Full screen" }).click();
  await expect
    .poll(async () => (await chart(page).locator("iframe").boundingBox())!.height)
    .toBeGreaterThan(600);
  await chart(page).getByRole("button", { name: "Exit full screen" }).click();
});

Then("its state survives and it fits the narrow chat", async ({ page }) => {
  await expect(content(page).locator("output")).toHaveText("1");
  await expect
    .poll(async () => (await chart(page).locator("iframe").boundingBox())!.height)
    .toBeLessThan(150);
  expect(await chart(page).evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
});

Then("the reply draft contains only the visual summary", async ({ page }) => {
  await expect(activePane(page).locator("[contenteditable=true]")).toHaveText("Sales doubled.");
});

Then("the visual refuses to run", async ({ page }) => {
  await expect(content(page).getByText("Preview unavailable in this window.")).toBeVisible();
  await expect(content(page).getByRole("button", { name: "More" })).toHaveCount(0);
});
