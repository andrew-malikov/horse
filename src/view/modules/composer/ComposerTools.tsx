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
import type { Reply } from "@domain/thread";
import {
  Bold,
  CalendarClock,
  Check,
  ChevronDown,
  Sunrise,
  Sun,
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
import { format as formatTime } from "date-fns";
import { ScheduleForm, ScheduleInput, SchedulePopoverContent } from "../Scheduling";
import { Popover, PopoverTrigger } from "@view/components/ui/popover";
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
      <div className="flex items-center gap-1 p-2">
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
  const importance = (
    <div className="grid min-w-0 grid-cols-[4rem_minmax(0,1fr)] items-center gap-1">
      <span className="text-muted-foreground pl-2 text-xs font-medium">Priority</span>
      <div className="bg-foreground/6 flex rounded-lg p-0.5">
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
            className="text-muted-foreground hover:text-foreground aria-pressed:bg-popover aria-pressed:text-foreground focus-visible:ring-ring flex h-7 flex-1 items-center justify-center gap-1 rounded-md text-xs font-medium outline-none focus-visible:ring-2 aria-pressed:shadow-sm"
            onClick={() => onPriority(value)}
          >
            <Icon className={cn("size-3.5 max-[365px]:hidden", color)} />
            {label}
          </button>
        ))}
      </div>
      {threadReply && (!canSchedule || priority) && (
        <p className="text-muted-foreground col-span-2 mx-2 mt-1 text-xs leading-relaxed">
          Important and urgent replies start with a bold label in the message.
        </p>
      )}
    </div>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn(
            "rounded-full data-[state=open]:bg-foreground/10",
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
      <SchedulePopoverContent
        aria-label="Delivery options"
        side="top"
        align="end"
        collisionPadding={8}
        className="w-[min(23.375rem,calc(100vw-1rem))]"
      >
        {canSchedule ? (
          <SendLater
            canSubmit={canSubmit}
            onClose={() => setOpen(false)}
            onSubmit={(at) => {
              if (onSchedule(editor, at)) setOpen(false);
            }}
          >
            {importance}
          </SendLater>
        ) : (
          importance
        )}
      </SchedulePopoverContent>
    </Popover>
  );
}

function SendLaterOption({
  selected,
  expanded,
  onClick,
  children,
}: {
  selected: boolean;
  expanded?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-expanded={expanded}
      className="hover:bg-foreground/5 flex h-8.5 w-full items-center gap-2.5 rounded-md px-2.5 text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workspace-focus aria-pressed:bg-foreground/6 dark:aria-pressed:workspace-active [&_svg]:size-4 [&_svg]:text-muted-foreground"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function SendLater({
  canSubmit,
  children,
  onClose,
  onSubmit,
}: {
  canSubmit: boolean;
  children: ReactNode;
  onClose: () => void;
  onSubmit: (at: number) => void;
}) {
  const [now] = useState(Date.now);
  const later = new Date(now + 3_600_000).setSeconds(0, 0);
  const afternoon = new Date(now).setHours(16, 0, 0, 0);
  const tomorrow = new Date(now).setHours(24 + 9, 0, 0, 0);
  const [time, setTime] = useState(later);
  const [custom, setCustom] = useState(false);
  const [error, setError] = useState(false);

  const picks = [
    { at: later, label: "In 1 hour", Icon: Clock },
    ...(afternoon > later ? [{ at: afternoon, label: "This afternoon", Icon: Sun }] : []),
    { at: tomorrow, label: "Tomorrow", Icon: Sunrise },
  ];
  const customTime = !picks.some(({ at }) => at === time);
  function choose(at: number) {
    setTime(at);
    setError(false);
  }
  return (
    <ScheduleForm
      header={
        <>
          <Clock />
          Send later
        </>
      }
      onClose={onClose}
      submit="Schedule send"
      disabled={!canSubmit}
      onSubmit={() => {
        if (time <= Date.now()) return setError(true);
        onSubmit(time);
      }}
    >
      <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-1">
        <span className="text-muted-foreground pt-2 pl-2 text-xs font-medium">When</span>
        <div>
          {picks.map(({ at, label, Icon }) => {
            const selected = !custom && time === at;
            return (
              <SendLaterOption
                key={label}
                selected={selected}
                onClick={() => {
                  choose(at);
                  setCustom(false);
                }}
              >
                <Icon />
                {label}
                <span
                  className={cn(
                    "ml-auto text-xs tabular-nums",
                    !selected && "text-muted-foreground",
                  )}
                >
                  {formatTime(at, "HH:mm")}
                </span>
                {selected && <Check />}
              </SendLaterOption>
            );
          })}
          <SendLaterOption
            expanded={custom}
            selected={custom || customTime}
            onClick={() => setCustom(!custom)}
          >
            <CalendarClock />
            {!custom && customTime ? formatTime(time, "MMM d · HH:mm") : "Pick date and time"}
            <ChevronDown className={cn("ml-auto", custom && "rotate-180")} />
          </SendLaterOption>
          {custom && (
            <div className="mt-1 flex flex-wrap gap-1">
              <ScheduleInput type="date" label="Send date" value={time} onChange={choose} />
              <ScheduleInput type="time" label="Send time" value={time} onChange={choose} />
            </div>
          )}
          {error && (
            <p role="alert" className="text-destructive mt-1 text-xs">
              Choose a future time.
            </p>
          )}
        </div>
      </div>
      {children}
    </ScheduleForm>
  );
}
