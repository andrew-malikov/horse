import { it, expect } from "vitest";
import { actionList } from "./openui";

it("keeps the summary and pairs each selectable action with its post", () => {
  const text =
    'Two owners.\n\n```openui\nroot = Actions([["Alice: review", "a1"], ["Bob: ship", "b2"]])\n```';
  expect(actionList(text)).toEqual({
    summary: "Two owners.",
    items: [
      ["Alice: review", "a1"],
      ["Bob: ship", "b2"],
    ],
  });
});
it("keeps unsupported, incomplete or invalid output as Markdown", () => {
  for (const code of [
    'root = Button("Delete")',
    'root = Actions([["Call", "a1"]',
    'root = Actions([["Click", "https://example.com"]])',
  ]) {
    expect(actionList("```openui\n" + code + "\n```")).toBeUndefined();
  }
});
