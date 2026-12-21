import {
  $createTextNode,
  $getRoot,
  $isLineBreakNode,
  $isParagraphNode,
  type LexicalNode,
  type PointType,
  type RangeSelection,
} from "lexical";

function $startsLine(children: LexicalNode[], index: number) {
  return index === 0 || $isLineBreakNode(children[index - 1]);
}

function $lineStart(point: PointType) {
  const node = point.getNode();
  const paragraph = point.type === "text" ? node.getParent() : node;
  if (!$isParagraphNode(paragraph)) return null;
  const children = paragraph.getChildren();
  let index = point.type === "text" ? node.getIndexWithinParent() : point.offset;
  while (!$startsLine(children, index)) index--;
  return { paragraph, index };
}

export function $prefixLines(selection: RangeSelection, prefix: string) {
  const [first, last] = selection.isBackward()
    ? [selection.focus, selection.anchor]
    : [selection.anchor, selection.focus];
  const start = $lineStart(first);
  const end = $lineStart(last);
  if (!start || !end) return;
  const paragraphs = $getRoot()
    .getChildren()
    .slice(start.paragraph.getIndexWithinParent(), end.paragraph.getIndexWithinParent() + 1);
  for (const paragraph of paragraphs) {
    if (!$isParagraphNode(paragraph)) continue;
    const children = paragraph.getChildren();
    const from = paragraph.is(start.paragraph) ? start.index : 0;
    const to = paragraph.is(end.paragraph) ? end.index : children.length;
    // Insert from the end so earlier line offsets stay valid.
    for (let index = to; index >= from; index--) {
      if (!$startsLine(children, index)) continue;
      const marker = $createTextNode(prefix);
      paragraph.splice(index, 0, [marker]);
      if (selection.isCollapsed() && (!children[index] || $isLineBreakNode(children[index]))) {
        marker.selectEnd();
      }
    }
  }
}
