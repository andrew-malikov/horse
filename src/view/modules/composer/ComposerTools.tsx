import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  type LexicalEditor,
  type RangeSelection,
} from "lexical";
import { localTime } from "@domain/scheduled";
import type { Reply } from "@domain/thread";
import {
  Bold,
  CalendarClock,
  CircleAlert,
  Clock,
  Flag,
  Minus,
  Code,
  Italic,
  Link,
  List,
  Quote,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { cn } from "@view/lib/tw";

import { $prefixLines } from "./ComposerTools.lines";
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

export function DeliveryOptions({
  canSchedule,
  threadReply,
  canSubmit,
  priority,
  onPriority,
  disabled,
  onSchedule,
}: {
  disabled: boolean;
  canSchedule: boolean;
  threadReply?: boolean;
  canSubmit: boolean;
  priority: Reply["priority"];
  onPriority: (value: Reply["priority"]) => void;
  onSchedule: (editor: LexicalEditor, at: number) => boolean;
}) {
  const [editor] = useLexicalComposerContext();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn(
            "rounded-full",
            priority === "urgent"
              ? "text-destructive bg-destructive/10"
              : priority && "bg-amber-500/15 text-amber-600 dark:text-amber-400",
          )}
          aria-label={canSchedule ? "Send later" : "Message importance"}
          title={priority ?? (canSchedule ? "Schedule or set importance" : "Message importance")}
          disabled={disabled}
        >
          {priority || !canSchedule ? (
            <Flag fill={priority ? "currentColor" : "none"} />
          ) : (
            <Clock />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Delivery options"
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={8}
        className="w-80 max-w-[calc(100vw-1rem)] space-y-3 rounded-xl p-3"
      >
        <fieldset className="min-w-0">
          <legend className="text-muted-foreground mb-2 text-xs font-medium">Importance</legend>
          <div className="bg-muted flex rounded-lg p-0.5">
            {(
              [
                [undefined, "Normal", Minus, "text-muted-foreground"],
                ["important", "Important", Flag, "text-amber-600 dark:text-amber-400"],
                ["urgent", "Urgent", CircleAlert, "text-destructive"],
              ] as const
            ).map(([value, label, Icon, color]) => (
              <button
                type="button"
                key={label}
                aria-pressed={priority === value}
                className="text-muted-foreground hover:text-foreground aria-pressed:bg-popover aria-pressed:text-foreground focus-visible:ring-ring flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-xs font-medium outline-none focus-visible:ring-2 aria-pressed:shadow-sm"
                onClick={() => onPriority(value)}
              >
                <Icon className={cn("size-3.5", color)} />
                {label}
              </button>
            ))}
          </div>
          {threadReply && (
            <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
              Important and urgent replies start with a bold label in the message.
            </p>
          )}
        </fieldset>
        {canSchedule && (
          <ScheduleForm
            canSubmit={canSubmit}
            onSubmit={(at) => {
              if (onSchedule(editor, at)) setOpen(false);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function ScheduleForm({
  canSubmit,
  onSubmit,
}: {
  canSubmit: boolean;
  onSubmit: (at: number) => void;
}) {
  const [now] = useState(Date.now);
  const later = localTime(now + 60 * 60_000);
  const tomorrow = localTime(new Date(now).setHours(24 + 9, 0, 0, 0));
  const [time, setTime] = useState(later);
  const [error, setError] = useState(false);

  function choose(value: string) {
    setTime(value);
    setError(false);
  }

  return (
    <form
      className="space-y-2 border-t pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        const at = new Date(time).getTime();
        if (!(at > Date.now())) return setError(true);
        if (canSubmit) onSubmit(at);
      }}
    >
      <label className="block">
        <span className="text-muted-foreground mb-2 flex justify-between text-xs">
          <span className="font-medium">Send later</span>
          <span>Local time</span>
        </span>
        <Input
          aria-label="Send at (local time)"
          type="datetime-local"
          required
          className="rounded-lg px-2.5 text-sm tabular-nums"
          value={time}
          aria-invalid={error}
          onChange={(event) => choose(event.currentTarget.value)}
        />
      </label>
      <div className="flex gap-2">
        {(
          [
            [later, "In 1 hour"],
            [tomorrow, "Tomorrow 9 AM"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={label}
            type="button"
            variant="outline"
            size="xs"
            className="h-7 flex-1 rounded-lg aria-pressed:bg-accent aria-pressed:border-foreground/30"
            aria-pressed={time === value}
            onClick={() => choose(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-destructive text-xs">
          Choose a future time.
        </p>
      )}
      <Button
        type="submit"
        disabled={!canSubmit}
        className="mt-1 w-full rounded-lg disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
      >
        <CalendarClock /> Schedule
      </Button>
    </form>
  );
}
