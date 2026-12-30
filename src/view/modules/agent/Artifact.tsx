import { useState } from "react";
import { Code, Play, Square } from "lucide-react";
import { VisualFrame } from "@view/components/VisualFrame";
import { Button } from "@view/components/ui/button";
import { CopyButton } from "../messages/CopyButton";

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
