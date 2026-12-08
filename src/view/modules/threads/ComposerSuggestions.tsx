import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export function ComposerSuggestions({
  anchor,
  children,
}: {
  anchor: HTMLElement | null;
  children: ReactNode;
}) {
  if (!anchor) return null;
  return createPortal(
    // Clip the slide at the composer's top edge so it never crosses the text input.
    <div
      data-slot="composer-suggestions"
      className="absolute -inset-x-px bottom-full z-10 mb-px overflow-hidden rounded-t-2xl"
    >
      <div className="bg-card text-card-foreground rounded-t-2xl border border-b-0 motion-safe:transition-[translate,opacity] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:translate-y-3 motion-safe:starting:opacity-0">
        {children}
      </div>
    </div>,
    anchor,
  );
}
