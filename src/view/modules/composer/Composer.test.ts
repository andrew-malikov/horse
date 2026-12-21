import { expect, it } from "vitest";
import { $getRoot, createEditor } from "lexical";
import { $appendDraft, $prependLink } from "./PreparedDraft";

it("inserts multiline review text after the existing draft without a leading blank line", () => {
  const editor = createEditor();
  editor.update(
    () => {
      $appendDraft("unfinished");
      $appendDraft("@reviewer\nPlease review");
    },
    { discrete: true },
  );
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe(
    "unfinished\n\n@reviewer\nPlease review",
  );
});

import { findEmoji } from "../messages/useEmojiSearch";

it("suggests emoji starting with the typed text, whatever its case, before those only containing it", () => {
  const names = findEmoji("Smile").map((e) => e.name);
  const starts = names.map((n) => n.startsWith("smile"));
  expect(starts).toContain(true);
  expect(starts).toContain(false);
  expect(starts).toEqual(starts.toSorted((a, b) => Number(b) - Number(a)));
});

it.each(["", "unfinished\nreply"])("puts a permalink before a draft %s", (draft) => {
  const editor = createEditor();
  editor.update(
    () => {
      $appendDraft(draft);
      $prependLink("https://chat/team/pl/post");
    },
    { discrete: true },
  );
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe(
    "https://chat/team/pl/post\n" + draft,
  );
});
