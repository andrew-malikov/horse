import { useRef, type RefObject } from "react";
import { cn } from "@view/lib/tw";

export function HeightHandle({
  label,
  panel,
  resize,
  reset,
  className,
}: {
  label: string;
  panel: RefObject<HTMLElement | null>;
  resize: (height: number, save: boolean) => void;
  reset: () => void;
  className: string;
}) {
  const drag = useRef({ y: 0, height: 0 });
  return (
    <div
      role="separator"
      aria-label={label}
      title="Drag to resize · Double-click to reset"
      aria-orientation="horizontal"
      tabIndex={0}
      className={cn(
        "relative z-10 flex h-5 shrink-0 cursor-row-resize touch-none items-center justify-center select-none after:absolute after:h-1 after:w-8 after:rounded-full after:bg-muted-foreground/60 after:transition-colors hover:after:bg-foreground focus-visible:after:bg-foreground active:after:bg-foreground",
        className,
      )}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { y: event.clientY, height: panel.current!.clientHeight };
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          resize(drag.current.height + drag.current.y - event.clientY, false);
      }}
      onPointerUp={(event) => {
        if (
          event.currentTarget.hasPointerCapture(event.pointerId) &&
          event.clientY !== drag.current.y
        )
          resize(drag.current.height + drag.current.y - event.clientY, true);
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        resize(panel.current!.clientHeight + (event.key === "ArrowUp" ? 24 : -24), true);
      }}
      onDoubleClick={reset}
    />
  );
}
