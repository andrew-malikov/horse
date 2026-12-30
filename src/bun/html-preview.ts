import { dirname, join } from "node:path";
import { visualDocument } from "@shared/visual-document";

async function launch(signal: AbortSignal) {
  const { chromium } = await import("playwright-core");
  const options = {
    chromiumSandbox: true,
    timeout: 8000,
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  };
  // Ubuntu can allow system Chrome to sandbox even when the cached shell cannot.
  let launchError: Error | undefined;
  for (const channel of [undefined, "chrome", "msedge"]) {
    signal.throwIfAborted();
    try {
      // oxlint-disable-next-line no-await-in-loop -- Launch only the first available browser.
      return await chromium.launch({ ...options, channel });
    } catch (error) {
      if (!/doesn't exist|is not found/.test(String(error)))
        launchError ??= new Error("Cannot launch a sandboxed browser for HTML preview.", {
          cause: error,
        });
    }
  }
  signal.throwIfAborted();
  if (launchError) throw launchError;

  // Only download the pinned shell if no browser was installed.
  const root = dirname(Bun.resolveSync("playwright-core/package.json", import.meta.dir));
  const installer = Bun.spawn(
    [process.execPath, join(root, "cli.js"), "install", "--only-shell", "chromium"],
    {
      env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_GC: "1" },
      stdout: "ignore",
      stderr: "ignore",
      signal,
      timeout: 90000,
    },
  );
  if (await installer.exited) throw new Error("Could not install the HTML preview browser.");
  signal.throwIfAborted();
  return chromium.launch(options);
}

type Preview = { html: string; width: number; theme: "dark" | "light" };

export async function previewHtml({ html, width, theme }: Preview, turn: AbortSignal) {
  const browser = await launch(turn);
  const signal = AbortSignal.any([turn, AbortSignal.timeout(8000)]);
  const stop = () => void browser.close();
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    const page = await browser.newPage({
      viewport: { width, height: 320 },
      colorScheme: theme,
      offline: true,
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    const diagnostics: string[] = [];
    function report(message: string) {
      if (diagnostics.length < 10) diagnostics.push(message.slice(0, 300));
    }
    await page.route("**/*", (route) => {
      report("Blocked external request.");
      return route.abort();
    });
    page.on("pageerror", (error) => report(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") report(message.text());
    });
    // Full Chrome can crash creating a sandboxed srcdoc iframe on the initial about:blank.
    await page.goto("data:text/html,");
    await page.setContent(visualDocument(html));
    const { contentHeight, contentWidth } = await page
      .frameLocator("iframe")
      .locator("html")
      .evaluate(async (root) => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        return {
          contentHeight: Math.ceil(
            Math.max(
              root.getBoundingClientRect().height,
              root.scrollHeight > innerHeight ? root.scrollHeight : 0,
            ),
          ),
          contentWidth: root.scrollWidth,
        };
      });
    const capturedHeight = Math.max(80, Math.min(1600, contentHeight || 320));
    if (!contentHeight)
      report("No intrinsic height. Use content in normal flow or provide a height.");
    if (contentWidth > width) report(`Horizontal overflow: ${contentWidth}px at ${width}px.`);
    if (contentHeight > capturedHeight) report("Screenshot truncated. Use shorter sections.");
    await page.setViewportSize({ width, height: capturedHeight });
    const screenshot = await page.screenshot({ type: "jpeg", quality: 90, animations: "disabled" });
    return {
      width,
      contentHeight: contentHeight || capturedHeight,
      capturedHeight,
      diagnostics,
      image: {
        type: "image" as const,
        mimeType: "image/jpeg",
        data: screenshot.toString("base64"),
      },
    };
  } finally {
    signal.removeEventListener("abort", stop);
    await browser.close();
  }
}
