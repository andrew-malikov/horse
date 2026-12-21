import { it, expect } from "vitest";
import {
  $createParagraphNode,
  $createTextNode,
  $createLineBreakNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  createEditor,
} from "lexical";
import { $prefixLines } from "./ComposerTools.lines";

it("quotes whole lines in a backward selection across paragraphs, leaving surrounding lines alone", () => {
  const editor = createEditor();
  editor.update(
    () => {
      const first = $createTextNode("first");
      const last = $createTextNode("last");
      $getRoot().append(
        $createParagraphNode().append(
          $createTextNode("before"),
          $createLineBreakNode(),
          first,
          $createLineBreakNode(),
          $createTextNode("middle"),
        ),
        $createParagraphNode().append(last, $createLineBreakNode(), $createTextNode("after")),
      );
      const range = last.select(2, 2);
      range.focus.set(first.getKey(), 1, "text");
      $prefixLines(range, "> ");
    },
    { discrete: true },
  );
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe(
    "before\n> first\n> middle\n\n> last\nafter",
  );
});

it("keeps the cursor after the bullet when starting a list on an empty line", () => {
  const editor = createEditor();
  editor.update(
    () => {
      const paragraph = $createParagraphNode().append(
        $createTextNode("before"),
        $createLineBreakNode(),
      );
      $getRoot().append(paragraph);
      $prefixLines(paragraph.selectEnd(), "- ");
      const selection = $getSelection();
      if ($isRangeSelection(selection)) selection.insertText("item");
    },
    { discrete: true },
  );
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toBe("before\n- item");
});
