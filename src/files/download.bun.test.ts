import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { saveDownload } from "./download";

it("keeps concurrent downloads inside their destination without overwriting either", async () => {
  const folder = await mkdtemp(join(tmpdir(), "horse-download-"));
  try {
    const filenames = await Promise.all(
      ["first", "second"].map((text) => saveDownload(folder, "../notes.txt", new Response(text))),
    );
    expect((await readdir(folder)).toSorted()).toEqual(["notes (1).txt", "notes.txt"]);
    expect(
      await Promise.all(filenames.map((name) => readFile(join(folder, name), "utf8"))),
    ).toEqual(["first", "second"]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
