import { expect, type Page, type Route } from "@playwright/test";
import { createBdd } from "playwright-bdd";
import { mockBackend } from "../fixtures/mock";
import { activePane, chooseFiles, expectPaneWidth, open } from "./chat";

const { Given, When, Then } = createBdd();

const longFilename = `report_${"abcdef0123456789".repeat(11)}.txt`;

const attachWideImages = async (page: Page, names: string[]) => {
  const chooser = await chooseFiles(page);
  const files = names.map((name) => ({
    name,
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="720" height="250"/>'),
  }));
  await chooser.setFiles(files);
  await expect(
    activePane(page).getByRole("button", { name: `Remove ${names.at(-1)}` }),
  ).toBeVisible();
};

When("I download {string}", async ({ page }, name) => {
  await page.getByRole("button", { name: `Download ${name}`, exact: true }).click();
});

Then("I see {string} was saved to Downloads", async ({ page }, name) => {
  await expect(page.getByText(`Saved to Downloads as ${name}.`)).toBeVisible();
});

Given("a channel post has a long attachment name", async ({ page }) => {
  const backend = mockBackend();
  await page.setViewportSize({ width: 980, height: 900 });
  await open(page, {
    ...backend,
    posts: async (params) => {
      const result = await backend.posts(params);
      const [post, ...rest] = result.messages;
      if (!post || params.channelId !== "design") return result;
      return {
        ...result,
        messages: [{ ...post, files: [{ id: "long-file", name: longFilename }] }, ...rest],
      };
    },
  });
});

Then("I can download the attachment without scrolling the channel sideways", async ({ page }) => {
  const button = page.getByRole("button", { name: `Download ${longFilename}`, exact: true });
  await expect(button).toBeVisible();
  const overflow = () =>
    button.evaluate((element) => {
      const scroller = element.closest("ol")!.parentElement!;
      return scroller.scrollWidth - scroller.clientWidth;
    });
  expect(await overflow()).toBe(0);
  await button.click();
  await expect(page.getByText(`Saved to Downloads as ${longFilename}.`)).toBeVisible();
  expect(await overflow()).toBe(0);
});

Then("I can copy the image {string} to the clipboard", async ({ page }, name: string) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => navigator.clipboard.writeText("before copy"));
  await page.getByRole("button", { name: `Copy image ${name}`, exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        if (!item?.types.includes("image/png")) return;
        const image = await createImageBitmap(await item.getType("image/png"));
        return [image.width, image.height];
      }),
    )
    .toEqual([320, 120]);
});

When("I open the image {string}", async ({ page }, name: string) => {
  await page
    .locator("main")
    .getByRole("button", { name: `View ${name}` })
    .click();
});

const originals = new WeakMap<Page, Promise<Route>>();
const picture = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%"/></svg>`;

Given("the original image for {string} is delayed", async ({ page }, name: string) => {
  const backend = mockBackend();
  const originalSrc = "https://example.invalid/original.svg";
  const pending = Promise.withResolvers<Route>();
  originals.set(page, pending.promise);
  await page.route(originalSrc, pending.resolve);
  await open(page, {
    ...backend,
    messages: async (params) => {
      const result = await backend.messages(params);
      for (const message of result.messages) {
        const file = message.files?.find((attachment) => attachment.name === name);
        if (file)
          Object.assign(file, {
            src: "data:image/svg+xml," + encodeURIComponent(picture(320, 240)),
            originalSrc,
            dimensions: { width: 2400, height: 1800 },
          });
      }
      return result;
    },
  });
});

async function expectExpandedImage(page: Page, naturalWidth: number) {
  const image = page.getByRole("dialog").getByRole("img");
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty("naturalWidth", naturalWidth);
  const size = await image.evaluate((img: HTMLImageElement) => [img.width, img.height]);
  expect(size[0]).toBeGreaterThan(320);
  return size;
}

Then("I see the enlarged preview until the full resolution image arrives", async ({ page }) => {
  const original = await originals.get(page)!;
  const previewSize = await expectExpandedImage(page, 320);
  await original.fulfill({
    contentType: "image/svg+xml",
    body: picture(2400, 1800),
  });
  expect(await expectExpandedImage(page, 2400)).toEqual(previewSize);
});

Then("I can still see the enlarged preview if the original fails", async ({ page }) => {
  const original = await originals.get(page)!;
  await original.abort();
  await expectExpandedImage(page, 320);
});

When("I toggle the image {string}", async ({ page }, name: string) => {
  await page.locator("main").getByRole("button", { name, exact: true }).click();
});

Then("I do not see the image {string}", async ({ page }, name: string) => {
  await expect(activePane(page).getByRole("img", { name })).toHaveCount(0);
});

When("I attach a GIF, a video and a long log", async ({ page }) => {
  const chooser = await chooseFiles(page);
  await chooser.setFiles(["tests/fixtures/animation.gif", "tests/fixtures/clip.webm"]);
  await expect(activePane(page).getByRole("button", { name: "Remove clip.webm" })).toBeVisible();
  const log = await chooseFiles(page);
  await log.setFiles({
    name: "trace.log",
    mimeType: "text/plain",
    buffer: Buffer.from("Started\n" + "x".repeat(2000) + "\n<end>"),
  });
  await expect(activePane(page).getByRole("button", { name: "Remove trace.log" })).toBeVisible();
});

Then(
  "I can expand the animation, play the recording and read the end of the log",
  async ({ page }) => {
    const row = activePane(page).getByRole("group", { name: "File previews" });
    await expectPaneWidth(row);
    const dialog = page.getByRole("dialog");
    await row.getByRole("button", { name: "View animation.gif" }).click();
    await expect
      .poll(() =>
        dialog
          .getByRole("img")
          .evaluate(
            (image: HTMLImageElement) => image.naturalWidth > 0 && image.width > image.naturalWidth,
          ),
      )
      .toBe(true);
    await page.keyboard.press("Escape");
    await row.getByRole("button", { name: "View clip.webm" }).click();
    await expect
      .poll(() => dialog.locator("video").evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    const log = row.getByRole("button", { name: "View trace.log" });
    await expect(log).toContainText("Started");
    await log.click();
    await expect(dialog).toContainText("<end>");
  },
);

When("I send the wide image {string} as a reply", async ({ page }, name: string) => {
  await attachWideImages(page, [name]);
  await activePane(page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("button", { name: `View ${name}` })).toBeVisible();
});

When("I attach the wide images {string} and {string}", async ({ page }, first, second) => {
  await attachWideImages(page, [first, second]);
});

Then(
  "I can scroll from {string} to {string} in one row",
  async ({ page }, first: string, second: string) => {
    const row = activePane(page).getByLabel("Image previews");
    const firstImage = row.getByRole("img", { name: first });
    const secondImage = row.getByRole("img", { name: second });
    await expect(firstImage).toBeVisible();
    await expect(secondImage).toBeVisible();
    await expectPaneWidth(row);
    const [before, after] = await Promise.all([
      firstImage.boundingBox(),
      secondImage.boundingBox(),
    ]);
    expect(after!.y).toBe(before!.y);
    expect(after!.x).toBeGreaterThan(before!.x);
    const pane = activePane(page);
    const previous = pane.getByRole("button", { name: "Previous preview" });
    const next = pane.getByRole("button", { name: "Next preview" });
    await expect(previous).toBeHidden();
    await next.click();
    await expect(secondImage).toBeInViewport({ ratio: 0.99 });
    await expect(next).toBeHidden();
    await previous.click();
    await expect(firstImage).toBeInViewport({ ratio: 0.99 });
    await expect(previous).toBeHidden();
    await row.press("ArrowRight");
    await expect.poll(() => row.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  },
);

Then("I see the image {string} full size", async ({ page }, name: string) => {
  await expect(page.getByRole("dialog", { name }).getByRole("img", { name })).toBeVisible();
});

When("I attach an interactive HTML report", async ({ page }) => {
  const chooser = await chooseFiles(page);
  await chooser.setFiles({
    name: "report.html",
    mimeType: "text/html",
    buffer: Buffer.from(`<span id="icon"></span><div id="chart"></div>
      <script>
        document.querySelector("#icon").outerHTML = '<svg width="16" height="16"><circle r="6" cx="8" cy="8"/></svg>';
        const chart = document.querySelector("#chart");
        chart.innerHTML = '<button data-month="February" style="height:48px">January</button>';
        const bar = chart.querySelector("[data-month]");
        bar.onclick = () => bar.textContent = bar.dataset.month;
      </script>`),
  });
  await expect(activePane(page).getByRole("button", { name: "Remove report.html" })).toBeVisible();
});

const report = (page: Page) => page.getByRole("dialog", { name: "report.html" });
const month = (page: Page) =>
  report(page).frameLocator("iframe").frameLocator("iframe").getByRole("button");

Then("I can inspect the source and return to the same report state", async ({ page }) => {
  await activePane(page).getByRole("button", { name: "Peek at report.html" }).click();
  await expect(month(page)).toHaveCSS("height", "48px");
  await month(page).click();
  await report(page).getByRole("button", { name: "View source" }).click();
  await expect(report(page)).toContainText(">January</button>");
  await report(page).getByRole("button", { name: "Show preview" }).click();
  await expect(month(page)).toHaveText("February");
});

Then("Escape from the report returns me to its attachment", async ({ page }) => {
  await month(page).press("Escape");
  await expect(activePane(page).getByRole("button", { name: "Peek at report.html" })).toBeFocused();
});
