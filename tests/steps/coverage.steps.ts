import { writeFileSync } from "node:fs";
import { createBdd } from "playwright-bdd";

declare global {
  interface Window {
    __coverage__?: Record<
      string,
      {
        statementMap: Record<string, { start: { line: number } }>;
        s: Record<string, number>;
      }
    >;
    scenarioCoverage: () => string;
  }
}

const directory = process.env.HORSE_QUALITY;
if (directory) {
  const { Before, After } = createBdd();
  Before(async ({ page }) => {
    await page.addInitScript(() => {
      // Keep only line hits. A scenario can reload the harness several times.
      window.scenarioCoverage = () => {
        const { __coverage__: coverage } = window;
        if (!coverage) throw new Error("Missing scenario coverage");
        const records: string[] = [];
        for (const [file, { statementMap, s }] of Object.entries(coverage)) {
          records.push("SF:" + file);
          const lines = new Map<number, number>();
          for (const [id, count] of Object.entries(s)) {
            const line = statementMap[id]!.start.line;
            lines.set(line, Math.max(lines.get(line) ?? 0, count));
          }
          for (const [line, count] of lines) records.push("DA:" + line + "," + count);
          records.push("end_of_record");
        }
        return records.join("\n") + "\n";
      };
      window.addEventListener("pagehide", () => {
        const { __coverage__: coverage } = window;
        if (coverage)
          sessionStorage.setItem(
            "horse:coverage",
            (sessionStorage.getItem("horse:coverage") ?? "") + window.scenarioCoverage(),
          );
      });
    });
  });
  After(async ({ page }) => {
    const data = await page.evaluate(
      () => (sessionStorage.getItem("horse:coverage") ?? "") + window.scenarioCoverage(),
    );
    writeFileSync(directory + "/" + crypto.randomUUID() + ".info", data);
  });
}
