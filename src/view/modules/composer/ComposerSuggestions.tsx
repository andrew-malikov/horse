import type { ReactNode } from "react";
import { createPortal } from "react-dom";

// We render into the composer slot. Keep Lexical's empty caret anchor from
// resizing inside its own ResizeObserver as the query grows.
export const suggestionAnchorClass = "pointer-events-none max-w-0";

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
