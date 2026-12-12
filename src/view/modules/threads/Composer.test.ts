import { expect, it } from "vitest";

import { findEmoji } from "./useEmojiSearch";

it("suggests emoji starting with the typed text, whatever its case, before those only containing it", () => {
  const names = findEmoji("Smile").map((e) => e.name);
  const starts = names.map((n) => n.startsWith("smile"));
  expect(starts).toContain(true);
  expect(starts).toContain(false);
  expect(starts).toEqual(starts.toSorted((a, b) => Number(b) - Number(a)));
});
