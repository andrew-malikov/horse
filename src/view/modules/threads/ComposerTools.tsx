import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isLineBreakNode,
  $isParagraphNode,
  $isRangeSelection,
  $setSelection,
  type LexicalEditor,
  type PointType,
  type RangeSelection,
} from "lexical";
import { Bold, ChevronDown, Code, Italic, Link, List, Quote } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { cn } from "@view/lib/tw";

import { ComposerEmoji } from "./ComposerEmoji";

const tools = [
  { label: "Bold", icon: Bold, apply: (selection: RangeSelection) => $wrap(selection, "**", "**") },
  {
    label: "Italic",
    icon: Italic,
    apply: (selection: RangeSelection) => $wrap(selection, "_", "_"),
  },
  {
    label: "Link",
    icon: Link,
    apply: (selection: RangeSelection) => $wrap(selection, "[", "](https://)"),
  },
  { label: "Code", icon: Code, apply: (selection: RangeSelection) => $wrap(selection, "`", "`") },
  {
    label: "Quote",
    icon: Quote,
    apply: (selection: RangeSelection) => $prefixLines(selection, "> "),
  },
  {
    label: "Bulleted list",
    icon: List,
    apply: (selection: RangeSelection) => $prefixLines(selection, "- "),
  },
];

const keepSelection = (event: React.MouseEvent) => event.preventDefault();

export function ComposerTools({
  input,
  formattingAbove,
  box,
  disabled,
  attachments,
  children,
}: {
  input: ReactNode;
  formattingAbove?: boolean;
  box: HTMLElement | null;
  disabled: boolean;
  attachments: ReactNode;
  children: ReactNode;
}) {
  const [editor] = useLexicalComposerContext();
  const selection = useRef<RangeSelection | null>(null);
  const [formatting, setFormatting] = useState(false);
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          const current = $getSelection();
          if ($isRangeSelection(current)) selection.current = current.clone();
        });
      }),
    [editor],
  );

  const apply = (operation: (range: RangeSelection) => void) =>
    editor.update(() => {
      const current = $getSelection();
      const saved = selection.current;
      const range = $isRangeSelection(current)
        ? current
        : saved && $getNodeByKey(saved.anchor.key) && $getNodeByKey(saved.focus.key)
          ? saved.clone()
          : $getRoot().selectEnd();
      $setSelection(range);
      operation(range);
    });

  const buttons = formatting && (
    <div
      role="group"
      aria-label="Formatting"
      className={cn("flex min-w-0 flex-wrap items-center gap-1", formattingAbove && "px-2 pt-2")}
    >
      {tools.map(({ label, icon: Icon, apply: format }) => (
        <Button
          key={label}
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          title={label}
          disabled={disabled}
          onMouseDown={keepSelection}
          onClick={() => apply(format)}
        >
          <Icon />
        </Button>
      ))}
    </div>
  );

  return (
    <>
      {formattingAbove && buttons}
      {input}
      <div className="flex items-center gap-1 px-2 pb-2">
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn("rounded-full", formatting && "bg-accent")}
          aria-label="Toggle formatting"
          aria-expanded={formatting}
          title="Formatting"
          disabled={disabled}
          onMouseDown={keepSelection}
          onClick={() => setFormatting(!formatting)}
        >
          Aa
        </Button>
        {!formattingAbove && buttons}
        {attachments}
        <ComposerEmoji
          box={box}
          disabled={disabled}
          onPick={(emoji) => apply((range) => range.insertText(emoji))}
        />
        {children}
      </div>
    </>
  );
}

/** Insert at the edges so any mention tokens inside the selection keep their identity. */
function $wrap(selection: RangeSelection, prefix: string, suffix: string) {
  const [start, end] = selection.isBackward()
    ? [selection.focus, selection.anchor]
    : [selection.anchor, selection.focus];
  const { key, offset, type } = start;
  selection.anchor.set(end.key, end.offset, end.type);
  selection.focus.set(end.key, end.offset, end.type);
  selection.insertText(suffix);
  selection.anchor.set(key, offset, type);
  selection.focus.set(key, offset, type);
  selection.insertText(prefix);
}

function $lineStart(point: PointType) {
  const node = point.getNode();
  const paragraph = point.type === "text" ? node.getParent() : node;
  if (!$isParagraphNode(paragraph)) return null;
  const children = paragraph.getChildren();
  let index = point.type === "text" ? node.getIndexWithinParent() : point.offset;
  while (index > 0 && !$isLineBreakNode(children[index - 1])) index--;
  return { paragraph, index };
}

function $prefixLines(selection: RangeSelection, prefix: string) {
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
    for (let index = to; index >= from; index--) {
      if (index > 0 && !$isLineBreakNode(children[index - 1])) continue;
      const marker = $createTextNode(prefix);
      paragraph.splice(index, 0, [marker]);
      if (selection.isCollapsed() && (!children[index] || $isLineBreakNode(children[index]))) {
        marker.selectEnd();
      }
    }
  }
}

export function ScheduleButton({
  disabled,
  onSchedule,
}: {
  disabled: boolean;
  onSchedule: (editor: LexicalEditor, at: number) => boolean;
}) {
  const [editor] = useLexicalComposerContext();
  const [open, setOpen] = useState(false);
  const [suggested, setSuggested] = useState("");
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          const hourFromNow = new Date(Date.now() + 60 * 60_000);
          const local = new Date(hourFromNow.getTime() - hourFromNow.getTimezoneOffset() * 60_000);
          setSuggested(local.toISOString().slice(0, 16));
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-full"
          aria-label="Send later"
          title="Send later"
          disabled={disabled}
        >
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Schedule message" side="top" align="end">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem("scheduledAt") as HTMLInputElement;
            const at = new Date(input.value).getTime();
            if (!(at > Date.now())) {
              input.setCustomValidity("Choose a send time in the future.");
              input.reportValidity();
              return;
            }
            if (onSchedule(editor, at)) setOpen(false);
          }}
        >
          <label className="block space-y-1 text-sm">
            <span>Send at (local time)</span>
            <Input
              type="datetime-local"
              name="scheduledAt"
              required
              defaultValue={suggested}
              onChange={(event) => event.currentTarget.setCustomValidity("")}
            />
          </label>
          <Button size="sm" type="submit" disabled={disabled}>
            Schedule
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
