import { $createParagraphNode, $generateNodesFromRawText, $getRoot } from "lexical";
import { createContext } from "react";

export type DraftInsertion = {
  account: string;
  channelId: string;
  text: string;
  done: () => void;
};

export const PreparedDraft = createContext<DraftInsertion | null>(null);

export function $appendDraft(text: string) {
  const root = $getRoot();
  if (root.isEmpty() || !root.getTextContent()) root.clear();
  const paragraph = $createParagraphNode().append(...$generateNodesFromRawText(text));
  root.append(paragraph);
  paragraph.selectEnd();
}
