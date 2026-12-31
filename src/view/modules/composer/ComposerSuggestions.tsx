import {
  LexicalTypeaheadMenuPlugin,
  type MenuOption,
  PUNCTUATION,
  type TypeaheadMenuPluginProps,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import { COMMAND_PRIORITY_NORMAL } from "lexical";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

const punctuation = PUNCTUATION.replace("_", "").replace("\\-", "");

export function ComposerTypeahead<T extends MenuOption>({
  trigger,
  ...props
}: Omit<TypeaheadMenuPluginProps<T>, "triggerFn" | "anchorClassName" | "commandPriority"> & {
  trigger: "@" | "~" | ":";
}) {
  const triggerFn = useBasicTypeaheadTriggerMatch(trigger, {
    minLength: trigger === ":" ? 2 : 0,
    punctuation: trigger === "@" ? punctuation.replace("\\.", "") : punctuation,
  });
  // We render into the composer slot. Keep Lexical's empty caret anchor from
  // resizing inside its own ResizeObserver as the query grows.
  return (
    <LexicalTypeaheadMenuPlugin
      {...props}
      triggerFn={triggerFn}
      commandPriority={COMMAND_PRIORITY_NORMAL}
      anchorClassName="pointer-events-none max-w-0"
    />
  );
}

export function ComposerSuggestions({
  anchor,
  children,
}: {
  anchor: HTMLElement | null;
  children: ReactNode;
}) {
  if (!anchor) return null;
  return createPortal(
    <div className="bg-muted/40 text-card-foreground max-h-[min(18rem,50dvh)] overflow-y-auto border-b">
      {children}
    </div>,
    anchor,
  );
}
