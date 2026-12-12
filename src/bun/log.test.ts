import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

import { log, openLog } from "../log";

it("appends records as JSON lines, keeping an error's message and stack", () => {
  // Arrange
  const dir = join(process.env.TMPDIR ?? "/tmp", `horse-${crypto.randomUUID()}`);
  openLog(dir);

  // Act
  log.error("mattermost", "posted", { error: new Error("socket closed") });

  // Assert
  const [record] = readFileSync(join(dir, "horse.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(record).toMatchObject({
    lvl: "error",
    scope: "mattermost",
    msg: "posted",
    error: { message: "socket closed" },
  });
  expect(record.error.stack).toContain("socket closed");
});
