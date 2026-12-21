import {
  type LexicalEditor,
  $createParagraphNode,
  $generateNodesFromRawText,
  $getRoot,
} from "lexical";
import { type RefObject, createContext } from "react";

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

export const ThreadEditor = createContext<RefObject<LexicalEditor | null> | null>(null);

export function $prependLink(url: string) {
  const root = $getRoot();
  root.selectStart().insertRawText(url + "\n");
  root.selectEnd();
}
