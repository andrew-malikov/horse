import { CodeXml, Eye, FileCode2 } from "lucide-react";
import { useRef, useState, type Ref } from "react";
import { VisualFrame } from "@view/components/VisualFrame";
import { Button } from "@view/components/ui/button";
import { PreviewDialog, PreviewPanel, PreviewText, type PreviewFile } from "./PreviewDialog";
import { useTextPreview } from "./useTextPreview";

export function HtmlPeek({
  file,
  trigger,
}: {
  file: PreviewFile;
  trigger: Ref<HTMLButtonElement>;
}) {
  return (
    <PreviewDialog
      trigger={
        <Button
          ref={trigger}
          variant="outline"
          size="sm"
          className="min-w-0 max-w-[calc(100%-1.75rem)] shrink gap-2"
          title={file.name}
          aria-label={`Peek at ${file.name}`}
        >
          <FileCode2 className="text-muted-foreground max-sm:hidden" />
          <span className="truncate">{file.name}</span>
          <span className="flex items-center gap-1 border-l pl-2 text-xs text-muted-foreground">
            <Eye className="size-3.5" />
            <span className="max-sm:sr-only">Peek</span>
          </span>
        </Button>
      }
    >
      <DocumentPreview file={file} />
    </PreviewDialog>
  );
}

function DocumentPreview({ file }: { file: PreviewFile }) {
  const { text, notice } = useTextPreview(file.src);
  // A truncated document can contain incomplete scripts. Only render complete files.
  const html = notice ? undefined : text;
  const [source, showSource] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  return (
    <PreviewPanel
      file={file}
      close={close}
      actions={
        html && (
          <div
            role="group"
            aria-label="View"
            className="flex gap-0.5 rounded-lg bg-foreground/6 p-0.75 *:h-7 *:gap-1.5 *:text-xs *:aria-pressed:bg-card *:aria-pressed:text-foreground *:aria-pressed:shadow-xs @max-[26rem]:order-last @max-[26rem]:w-full @max-[26rem]:*:flex-1"
          >
            <Button
              variant="workspace"
              size="sm"
              aria-label="Show preview"
              aria-pressed={!source}
              onClick={() => showSource(false)}
            >
              <Eye className="size-3.5" /> Preview
            </Button>
            <Button
              variant="workspace"
              size="sm"
              aria-label="View source"
              aria-pressed={source}
              onClick={() => showSource(true)}
            >
              <CodeXml className="size-3.5" /> Source
            </Button>
          </div>
        )
      }
    >
      {!html ? (
        <p
          role="status"
          className="grid flex-1 place-items-center p-4 text-sm text-muted-foreground"
        >
          {notice}
        </p>
      ) : (
        <>
          {source && <PreviewText html>{html}</PreviewText>}
          <VisualFrame
            mode="attachment"
            title={file.name}
            html={html}
            hidden={source}
            onEscape={() => close.current?.click()}
          />
        </>
      )}
    </PreviewPanel>
  );
}
