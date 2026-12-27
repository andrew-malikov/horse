import { visualDocument } from "@shared/visual-document";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Code, Play, Square } from "lucide-react";
import { Button } from "@view/components/ui/button";
import { CopyButton } from "../messages/CopyButton";

export function VisualFrame({
  html,
  title,
  height,
  hidden,
}: {
  html: string;
  title: string;
  height?: number;
  hidden?: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [measured, resize] = useState<number>();
  useLayoutEffect(() => {
    // Fullscreen and manual previews fill their container.
    if (height === undefined) return;
    function measure(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== "null") return;
      const value = event.data?.visualHeight;
      if (Number.isFinite(value) && value > 0)
        resize(Math.max(80, Math.min(1200, Math.ceil(value))));
    }
    window.addEventListener("message", measure);
    return () => window.removeEventListener("message", measure);
  }, [height]);
  const srcDoc = useMemo(() => visualDocument(html), [html]);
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

export function Artifact({ html }: { html: string }) {
  const [running, run] = useState(false);
  const [source, showSource] = useState(false);
  return (
    <>
      <div className="flex items-center gap-1 px-3 pb-3">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            run(!running);
            showSource(false);
          }}
        >
          {running ? (
            <>
              <Square />
              Stop preview
            </>
          ) : (
            <>
              <Play />
              Run preview
            </>
          )}
        </Button>
        <Button
          className="ml-auto"
          variant="workspace"
          size="icon-sm"
          aria-label="View source"
          aria-pressed={source}
          onClick={() => showSource(!source)}
        >
          <Code />
        </Button>
        <CopyButton label="Copy HTML" size="icon-xs" value={html} />
      </div>
      {source && (
        <pre className="max-h-96 overflow-auto border-t bg-muted p-3 text-xs">
          <code>{html}</code>
        </pre>
      )}
      {running && <VisualFrame hidden={source} html={html} title="Sandboxed preview" />}
    </>
  );
}
