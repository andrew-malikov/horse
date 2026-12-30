import type { ComponentProps, ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@view/components/ui/button";
import { SheetClose, SheetContent, SheetHeader } from "@view/components/ui/sheet";
import "./pane-sheet.css";

/** A non-modal drill-in. Other panes keep their own focus and pointer interactions. */
export function PaneSheet({
  container,
  back,
  heading,
  children,
  onCloseAutoFocus,
  onEscapeKeyDown,
}: Pick<
  ComponentProps<typeof SheetContent>,
  "onCloseAutoFocus" | "onEscapeKeyDown" | "children"
> & {
  container: HTMLElement;
  back: string;
  heading: ReactNode;
}) {
  return (
    <SheetContent
      container={container}
      side="right"
      showCloseButton={false}
      aria-describedby={undefined}
      onInteractOutside={(event) => event.preventDefault()}
      onCloseAutoFocus={onCloseAutoFocus}
      onEscapeKeyDown={(event) => {
        if (
          event.target instanceof Element &&
          !container.contains(event.target) &&
          event.target.closest("[data-pane], input, textarea, [contenteditable]")
        ) {
          event.preventDefault();
          return;
        }
        onEscapeKeyDown?.(event);
      }}
      className="pane-sheet bg-card absolute inset-0 w-auto gap-0 overflow-hidden rounded-xl border-0 text-sm shadow-none sm:max-w-none"
    >
      <SheetHeader className="min-h-12 shrink-0 flex-row items-center gap-1 p-2">
        <SheetClose asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={back}
            title={back}
            className="focus-visible:ring-workspace-focus focus-visible:ring-2"
          >
            <ArrowLeft />
          </Button>
        </SheetClose>
        {heading}
      </SheetHeader>
      {children}
    </SheetContent>
  );
}
