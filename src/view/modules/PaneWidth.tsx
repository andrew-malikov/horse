import { Expand, Shrink } from "lucide-react";
import { Button } from "@view/components/ui/button";
import { useRef, useState } from "react";
import { AppActor } from "@view/app-machine";
import { accountKey, preference, remember } from "@view/preferences";
import { minPaneWidth, paneGap } from "./panes";
import type { PanePosition } from "./PaneStrip";

function readWidths(key: string): Record<string, number> {
  try {
    const saved = JSON.parse(preference(key) ?? "{}");
    return Object.fromEntries(
      Object.entries(saved).filter(([, width]) => Number.isFinite(width) && Number(width) > 0),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}

export function usePaneWidths(mailbox?: string) {
  const owner = AppActor.useSelector(
    ({ context: { me, settings } }) => me && accountKey(settings.server, me),
  );
  // Retain existing thread preferences. Mattermost conversations are identified by post or channel ID.
  const key = mailbox
    ? "horse.mailWidths." + JSON.stringify([owner, mailbox])
    : "horse.threadWidths." + owner;
  const [saved, setSaved] = useState(() => readWidths(key));
  const [preview, setPreview] = useState<{ id: string; width: number }>();
  function resize(id: string, width?: number) {
    setPreview(undefined);
    const next = { ...saved };
    if (width === undefined) delete next[id];
    else next[id] = width;
    setSaved(next);
    remember(key, Object.keys(next).length ? JSON.stringify(next) : null);
  }
  return {
    widths: preview ? { ...saved, [preview.id]: preview.width } : saved,
    preview,
    setPreview,
    resize,
  };
}

export function PaneWidthButton({
  position: { auto, max },
  kind,
  custom,
  resize,
}: {
  position: PanePosition;
  kind: string;
  custom: boolean;
  resize: (width?: number) => void;
}) {
  const label = custom ? "Restore automatic width" : "Widen " + kind;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title={label}
      aria-label={label}
      onClick={() => resize(custom ? undefined : Math.min(max, Math.round(auto * 1.55)))}
    >
      {custom ? <Shrink /> : <Expand />}
    </Button>
  );
}

export function PaneWidthHandle({
  position: { left, width, max },
  label,
  preview,
  resize,
}: {
  position: PanePosition;
  label: string;
  preview: (width?: number) => void;
  resize: (width?: number) => void;
}) {
  const drag = useRef({ x: 0, width: 0, pointer: -1 });
  const clamp = (value: number) => Math.round(Math.min(max, Math.max(minPaneWidth, value)));
  const at = (x: number) => clamp(drag.current.width + x - drag.current.x);
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={minPaneWidth}
      aria-valuemax={max}
      aria-valuenow={Math.round(width)}
      tabIndex={0}
      title="Drag to resize · Double-click to reset"
      style={{ left: left + width, width: paneGap }}
      className="absolute inset-y-0 z-10 flex cursor-col-resize touch-none items-center justify-center outline-none select-none before:absolute before:-inset-x-3 before:h-24 after:h-8 after:w-0.5 after:rounded-full after:bg-foreground after:opacity-0 after:transition-opacity hover:after:opacity-100 focus-visible:after:opacity-100 active:after:opacity-100"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        drag.current = { x: event.clientX, width, pointer: event.pointerId };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) preview(at(event.clientX));
      }}
      onPointerUp={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        if (event.clientX !== drag.current.x) resize(at(event.clientX));
      }}
      onLostPointerCapture={() => preview()}
      onDoubleClick={() => resize()}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.hasPointerCapture(drag.current.pointer)) {
          event.currentTarget.releasePointerCapture(drag.current.pointer);
          preview();
        }
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          resize(clamp(width + (event.key === "ArrowLeft" ? -24 : 24)));
        } else if (event.key === "Enter") resize();
      }}
    />
  );
}
