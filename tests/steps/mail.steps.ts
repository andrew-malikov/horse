import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "@bun/mock";
import { open } from "./chat";
import { meetingRow, meetingUrl } from "./meeting-fixture";

const { Given, When, Then } = createBdd();

Given("I am connected to ChatZone", ({ page }) =>
  open(page, mockBackend({ server: "https://chatzone.o3t.ru", token: "mock" })),
);

When("I connect my work inbox", async ({ page }) => {
  await page.getByLabel("Work email", { exact: true }).fill("reader@ozon.ru");
  await page.getByLabel("Exchange password").fill("fixture:only");
  await page.getByRole("button", { name: "Connect inbox" }).click();
});

When("I select the email {string}", async ({ page }, subject: string) => {
  await page
    .getByRole("region", { name: "Inbox" })
    .getByRole("button", { name: new RegExp(subject) })
    .click();
});

Then("I see the email preview {string}", async ({ page }, body: string) => {
  await expect(
    page
      .getByRole("region", { name: "Open emails" })
      .getByRole("article")
      .filter({ hasText: body }),
  ).toBeInViewport();
});

Given("the first email contains embedded and external logos", async ({ page }) => {
  const logo = await page.evaluate(() => {
    const image = document.createElement("canvas").toDataURL();
    window.horseMailPreview = async () => ({
      html: true,
      content: `<img src="${image}" alt="Embedded">
        <a href="https://example.org/"><img src="https://example.org/logo.png" alt="logo"></a>
        <a href="https://example.org/"><img src="cid:missing" alt="logo"></a>`,
    });
    return image;
  });
  await page.route("https://example.org/logo.png", (route) =>
    route.fulfill({ contentType: "image/png", body: Buffer.from(logo.split(",")[1]!, "base64") }),
  );
});

Then("only the embedded logo is shown until I load external images", async ({ page }) => {
  const email = page.getByRole("article", { name: "Planning notes" });
  await expect(email.getByRole("img", { name: "Embedded" })).toBeVisible();
  await expect(email.getByRole("link")).toHaveCount(0);
  const request = page.waitForRequest("https://example.org/logo.png");
  await email.getByRole("button", { name: "Load external images" }).click();
  expect((await request).headers().referer).toBeUndefined();
  await expect(email.getByRole("img", { name: "logo" })).toBeVisible();
  await expect(email.getByRole("link")).toHaveCount(1);
});

Given("the first email contains an author and a wide report", async ({ page }) => {
  await page.evaluate(() => {
    const avatar = document.createElement("canvas");
    avatar.width = avatar.height = 256;
    window.horseMailPreview = async () => ({
      html: true,
      images: { avatar: avatar.toDataURL() },
      content: `<table role="presentation">
        <tr><td><img alt="Author" src="cid:avatar"></td><td>Alice edited this page</td></tr>
        <tr><td colspan="2">&nbsp;</td></tr>
        <tr><td colspan="2"><table><tr>
          <th>Команда</th><th>Владельцы</th><th>Сервис</th><th>Ручки</th>
          <th>Предварительный анализ</th><th>Ответ</th><th>Комментарий</th>
          <th>Валидация</th><th>Что сделано</th>
        </tr></table></td></tr>
      </table>`,
    });
  });
});

Then("the author stays compact and I can scroll the report independently", async ({ page }) => {
  const email = page.getByRole("article", { name: "Planning notes" });
  const avatar = email.getByRole("img", { name: "Author" });
  await expect(avatar).toBeVisible();
  expect((await avatar.boundingBox())!.height).toBeLessThanOrEqual(40);
  const first = email.getByRole("columnheader", { name: "Команда" });
  const last = email.getByRole("columnheader", { name: "Что сделано" });
  await expect(first).toBeInViewport();
  expect((await first.boundingBox())!.width).toBeGreaterThan(75);
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await expect(avatar).toBeInViewport();
});

Given(
  "the first email contains a {string} meeting invitation",
  async ({ page }, format: string) => {
    await page.evaluate(
      ({ href, kind }) => {
        window.horseMailPreview = async () => ({
          html: kind !== "plain text",
          content:
            kind === "linked HTML"
              ? `<p>Ссылка на звонок: <a href="${href}"><span>${href}</span></a></p>`
              : kind === "split HTML"
                ? `<p>Встреча в <a href="${href}"></a><span><a href="${href}">${href}</a></span></p>`
                : `Ссылка на звонок: ${href}`,
        });
      },
      { href: meetingUrl, kind: format },
    );
  },
);

When("I open the meeting link in the email", async ({ page }) => {
  const email = page.getByRole("article", { name: "Planning notes" });
  const link = email.getByRole("link", { name: "Chatzone Meet" });
  await expect(link).toHaveAttribute("href", meetingUrl);
  await link.click();
});

Then("I can prepare to join the meeting in mail", async ({ page }) => {
  await expect(meetingRow(page, "Chatzone Meet")).toBeInViewport();
  await expect(page.getByRole("region", { name: "Open emails" })).toBeVisible();
});

Then("I can follow the agenda link", async ({ page }) => {
  await expect(page.getByRole("link", { name: "View agenda" })).toHaveAttribute(
    "href",
    "https://example.org/agenda",
  );
});

Then("I can scroll back to the agenda and compare both emails", async ({ page }) => {
  const strip = page.getByRole("region", { name: "Open emails" });
  const agenda = strip.getByRole("article", { name: "Planning notes" });
  const review = strip.getByRole("article", { name: "Design review" });
  await page.setViewportSize({ width: 980, height: 700 });
  await expect(review).toBeInViewport({ ratio: 0.9 });
  await expect(agenda).not.toBeInViewport();
  await strip.evaluate((row) => (row.scrollLeft = 0));
  await expect(agenda).toBeInViewport({ ratio: 0.9 });
  await expect(
    page.getByRole("region", { name: "Inbox" }).getByRole("button", { name: /Planning notes/ }),
  ).toHaveAttribute("aria-current", "true");
  await page.setViewportSize({ width: 1500, height: 700 });
  await expect(agenda).toBeInViewport({ ratio: 0.9 });
  await expect(review).toBeInViewport({ ratio: 0.9 });
  await page.getByRole("button", { name: "Close Planning notes" }).click();
  await expect(agenda).toHaveCount(0);
  await expect(review).toBeInViewport();
});

Then("the work email mode is unavailable", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Calendar", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Emails", exact: true })).toBeDisabled();
});

When("Exchange returns 502 on the next inbox load", async ({ page }) => {
  await page.evaluate(() => {
    const inbox = window.horseInbox;
    window.horseInbox = async () => {
      window.horseInbox = inbox;
      throw new Error("Exchange returned HTTP 502.");
    };
  });
});

Then("I can retry without signing in again", async ({ page }) => {
  await expect(page.getByRole("alert")).toContainText("502");
  await expect(page.getByLabel("Exchange password")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
});

Given("I am connected to ChatZone with a running clock", async ({ page }) => {
  await page.clock.install();
  await open(page, mockBackend({ server: "https://chatzone.o3t.ru", token: "mock" }));
});

When("a new email arrives and a minute passes", async ({ page }) => {
  await page.evaluate(() => {
    const inbox = window.horseInbox;
    const preview = window.horseMailPreview;
    window.horseInbox = async (params) => {
      const result = await inbox(params);
      if (result)
        result.messages.unshift({
          ...result.messages[0]!,
          id: "budget",
          unread: true,
          subject: "Budget update",
          received: new Date().toISOString(),
        });
      return result;
    };
    window.horseMailPreview = async (id) =>
      id === "budget" ? { html: false, content: "The budget is ready." } : preview(id);
  });
  await page.clock.fastForward(60_000);
});

When("I open the new email notification", async ({ page }) => {
  await page.getByRole("button", { name: "Notifications, new activity" }).click();
  await page.getByRole("button", { name: /Alice sent an email.*Budget update/ }).click();
});

Then("only {string} is unread", async ({ page }, subject: string) => {
  const inbox = page.getByRole("region", { name: "Inbox" });
  const unread = inbox.getByRole("img", { name: "Unread" });
  await expect(unread).toHaveCount(1);
  await expect(
    inbox.getByRole("button").filter({ has: page.getByRole("img", { name: "Unread" }) }),
  ).toContainText(subject);
});

Then("the inbox has no unread emails", async ({ page }) => {
  const inbox = page.getByRole("region", { name: "Inbox" });
  await expect(inbox.getByRole("img", { name: "Unread" })).toHaveCount(0);
});

Given("my inbox has 50 long emails", async ({ page }) => {
  await page.setViewportSize({ width: 1150, height: 700 });
  await page.evaluate(() => {
    const inbox = window.horseInbox;
    window.horseInbox = async (params) => {
      const result = await inbox(params);
      if (result)
        result.messages = Array.from({ length: 50 }, (_, i) => ({
          ...result.messages[0]!,
          id: String(i),
          subject: "Update " + (i + 1),
        }));
      return result;
    };
    window.horseMailPreview = async (id) => ({
      html: false,
      content: ("Report " + id + "\n").repeat(150),
    });
  });
});

Then("I can compare the first two emails without reading the second", async ({ page }) => {
  const strip = page.getByRole("region", { name: "Open emails" });
  await expect(strip.getByRole("article", { name: "Update 1", exact: true })).toContainText(
    "Report 0",
  );
  await expect(strip.getByRole("article", { name: "Update 2", exact: true })).toContainText(
    "Report 1",
  );
  await expect(page.getByRole("img", { name: "Unread" })).toHaveCount(49);
});

When("I rearrange the last two emails and scroll down the last message", async ({ page }) => {
  const strip = page.getByRole("region", { name: "Open emails" });
  await page.getByRole("region", { name: "Inbox" }).getByText("Update 50").click();
  const title = (name: string) => strip.getByRole("button", { name, exact: true });
  await title("Update 50").dragTo(title("Update 49"));
  await expect(page.getByRole("button", { name: "Next pane" })).toBeEnabled();
  const email = strip.getByRole("article", { name: "Update 50" });
  await expect(email).toContainText("Report 49");
  await email.evaluate((node) => (node.scrollTop = 900));
  await page.getByRole("region", { name: "Inbox" }).getByText("Update 5", { exact: true }).click();
  await expect(email).not.toBeInViewport();
  await page.getByRole("region", { name: "Inbox" }).getByText("Update 50").click();
});

Then("my email order and reading position are restored", async ({ page }) => {
  const strip = page.getByRole("region", { name: "Open emails" });
  const email = strip.getByRole("article", { name: "Update 50" });
  await expect(email).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => email.evaluate((node) => node.scrollTop)).toBe(900);
  await page.getByRole("button", { name: "Next pane" }).click();
  await expect(
    page.getByRole("region", { name: "Inbox" }).getByRole("button", { name: /Update 49/ }),
  ).toHaveAttribute("aria-current", "true");
});
