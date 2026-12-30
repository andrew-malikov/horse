import { defineConfig } from "@playwright/test";
import { defineBddConfig } from "playwright-bdd";

export default defineConfig({
  testDir: defineBddConfig({
    features: "features/**/*.feature",
    steps: "tests/steps/**/*.ts",
    outputDir: "tests/.features-gen",
  }),
  forbidOnly: !!process.env.CI,
  // Instrumenting every page makes reloads and multi-window scenarios CPU-intensive.
  workers: process.env.HORSE_QUALITY ? "25%" : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    // Same engine as the bundled CEF.
    browserName: "chromium",
    baseURL: "http://localhost:4176",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "vp dev tests/harness --config vite.config.ts --port 4176 --strictPort",
    url: "http://localhost:4176",
    reuseExistingServer: !process.env.CI && !process.env.HORSE_QUALITY,
  },
});
