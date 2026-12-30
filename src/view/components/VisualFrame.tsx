import { visualDocument } from "@shared/visual-document";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

export function VisualFrame({
  html,
  title,
  height,
  hidden,
  mode = "visual",
  onEscape,
}: {
  html: string;
  title: string;
  height?: number;
  hidden?: boolean;
  mode?: "visual" | "attachment";
  onEscape?: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [measured, resize] = useState<number>();
  useLayoutEffect(() => {
    if (height === undefined && !onEscape) return;
    function receive(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== "null") return;
      if (event.data === "visualEscape") return onEscape?.();
      if (height === undefined) return;
      const value = event.data?.visualHeight;
      if (Number.isFinite(value) && value > 0)
        resize(Math.max(80, Math.min(1200, Math.ceil(value))));
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [height, onEscape]);
  const srcDoc = useMemo(() => visualDocument(html, mode), [html, mode]);
  return (
    <iframe
      ref={frame}
      hidden={hidden}
      className="box-content h-80 w-full min-h-0 flex-auto border-t"
      style={height ? { height: measured ?? height, maxHeight: "75vh" } : undefined}
      title={title}
      referrerPolicy="no-referrer"
      sandbox="allow-scripts"
      allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'"
      srcDoc={srcDoc}
    />
  );
}
