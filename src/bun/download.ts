import { link, mkdir, mkdtemp, rm } from "node:fs/promises";
import { basename, extname, join } from "node:path";

/** Publish a finished download without overwriting a file already in the folder. */
export async function saveDownload(folder: string, filename: string, response: Response) {
  // oxlint-disable-next-line no-control-regex -- strip control characters from server filenames
  const leaf = basename(filename.replaceAll("\\", "/")).replaceAll(/[\u0000-\u001f<>:"|?*]/g, "_");
  const name = leaf && leaf !== "." && leaf !== ".." ? leaf : "attachment";
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length);
  await mkdir(folder, { recursive: true });
  const temp = await mkdtemp(join(folder, ".horse-"));
  const staged = join(temp, "download");
  try {
    await Bun.write(staged, response);
    for (let suffix = 0; ; suffix++) {
      const candidate = suffix ? `${stem} (${suffix})${extension}` : name;
      try {
        // oxlint-disable-next-line no-await-in-loop -- a duplicate name advances the suffix
        await link(staged, join(folder, candidate));
        return candidate;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
