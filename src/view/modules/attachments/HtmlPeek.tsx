import { CodeXml, Eye, FileCode2, Maximize2, Minimize2, X } from "lucide-react";
import { useRef, useState, type Ref } from "react";
import { VisualFrame } from "@view/components/VisualFrame";
import { Button } from "@view/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@view/components/ui/dialog";
import { cn } from "@view/lib/tw";
import { useTextPreview } from "./useTextPreview";

export function HtmlPeek({
  name,
  src,
  trigger,
}: {
  name: string;
  src: string;
  trigger: Ref<HTMLButtonElement>;
}) {
  const [expanded, expand] = useState(false);
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) expand(false);
      }}
    >
      <DialogTrigger asChild ref={trigger}>
        <Button
          variant="outline"
          size="sm"
          className="min-w-0 max-w-[calc(100%-1.75rem)] shrink gap-2"
          title={name}
          aria-label={`Peek at ${name}`}
        >
          <FileCode2 className="text-muted-foreground max-sm:hidden" />
          <span className="truncate">{name}</span>
          <span className="flex items-center gap-1 border-l pl-2 text-xs text-muted-foreground">
            <Eye className="size-3.5" />
            <span className="max-sm:sr-only">Peek</span>
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className={cn(
          "flex max-w-none flex-col gap-0 overflow-hidden bg-card p-0 sm:max-w-none",
          expanded
            ? "h-screen rounded-none border-0"
            : "h-[min(90vh,calc(100%-6rem))] w-[92vw] shadow-2xl",
        )}
      >
        <DocumentPreview
          name={name}
          src={src}
          expanded={expanded}
          toggle={() => expand(!expanded)}
        />
      </DialogContent>
    </Dialog>
  );
}

function DocumentPreview({
  name,
  src,
  expanded,
  toggle,
}: {
  name: string;
  src: string;
  expanded: boolean;
  toggle: () => void;
}) {
  const { text, notice } = useTextPreview(src);
  // A truncated document can contain incomplete scripts. Only render complete files.
  const html = notice ? undefined : text;
  const [source, showSource] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const view = source ? "Show preview" : "View source";
  const size = expanded ? "Restore size" : "Expand";
  return (
    <>
      <header
        className={cn(
          "flex h-11 shrink-0 items-center gap-1 pr-1.5",
          expanded && navigator.platform.startsWith("Mac") ? "pl-20" : "pl-3",
        )}
      >
        <FileCode2 className="mr-1 size-4 shrink-0 text-muted-foreground" />
        <DialogTitle className="mr-auto truncate text-sm" title={name}>
          {name}
        </DialogTitle>
        {html && (
          <Button
            variant="workspace"
            size="icon-sm"
            title={view}
            aria-label={view}
            onClick={() => showSource(!source)}
          >
            {source ? <Eye /> : <CodeXml />}
          </Button>
        )}
        <Button variant="workspace" size="icon-sm" title={size} aria-label={size} onClick={toggle}>
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </Button>
        <DialogClose asChild ref={close}>
          <Button variant="workspace" size="icon-sm" title="Close" aria-label="Close">
            <X />
          </Button>
        </DialogClose>
      </header>
      {!html ? (
        <p
          role="status"
          className="grid flex-1 place-items-center border-t text-sm text-muted-foreground"
        >
          {notice}
        </p>
      ) : (
        <>
          {source && (
            <pre
              tabIndex={0}
              className="min-h-0 flex-1 overflow-auto overscroll-contain border-t bg-background p-5 text-sm whitespace-pre-wrap wrap-anywhere select-text"
            >
              {html}
            </pre>
          )}
          <VisualFrame
            mode="attachment"
            title={name}
            html={html}
            hidden={source}
            onEscape={() => close.current?.click()}
          />
        </>
      )}
    </>
  );
}
