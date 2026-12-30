import { FileCode2, FileText, FileVideo, Image, Maximize2, Minimize2, X } from "lucide-react";
import { useContext, useState, type ReactElement, type ReactNode, type Ref } from "react";
import type { MessageFile } from "@domain/file";
import { Button } from "@view/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@view/components/ui/dialog";
import { cn } from "@view/lib/tw";
import { CodeTheme, codeColors, HighlightedCode } from "../messages/CodeBlock";

export type PreviewFile = MessageFile & { src: string };

export function PreviewDialog({
  trigger,
  children,
}: {
  trigger: ReactElement;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="command-dialog block w-max max-w-none overflow-hidden rounded-2xl border-0 bg-card p-0 shadow-2xl has-data-[expanded]:rounded-none sm:max-w-none"
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

const previewIcons = { html: FileCode2, video: FileVideo, text: FileText, gif: Image };

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  return `${+(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function PreviewPanel({
  file: { name, kind, dimensions, size },
  actions,
  close,
  children,
}: {
  file: MessageFile;
  actions?: ReactNode;
  close?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const resize = expanded ? "Restore size" : "Expand";
  const Icon = kind ? previewIcons[kind] : Image;
  const image = !kind || kind === "gif";
  const details = [
    dimensions ? `${dimensions.width} × ${dimensions.height}` : kind === "html" && "HTML",
    size !== undefined && fileSize(size),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      data-expanded={expanded || undefined}
      className={cn(
        "flex flex-col gap-1.5 p-2",
        expanded
          ? "h-dvh w-screen"
          : "max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-1rem)] sm:max-w-[min(92vw,64rem)]",
        !expanded && (image ? "w-max min-w-[min(22rem,calc(100vw-1rem))]" : "w-screen"),
        !expanded && kind === "html" && "h-[90dvh]",
      )}
    >
      <header className="@container flex min-h-9.5 shrink-0 flex-wrap items-center gap-1">
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 pl-2",
            expanded && navigator.platform.startsWith("Mac") && "pl-20",
          )}
        >
          <Icon className="size-4 shrink-0 text-muted-foreground" />
          <DialogTitle className="truncate text-sm font-medium" title={name}>
            {name}
          </DialogTitle>
          {details && (
            <span className="hidden shrink-0 text-xs text-muted-foreground @min-[34rem]:inline">
              {details}
            </span>
          )}
        </div>
        {actions}
        <Button
          variant="workspace"
          size="icon-sm"
          title={resize}
          aria-label={resize}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </Button>
        <DialogClose asChild ref={close}>
          <Button variant="workspace" size="icon-sm" title="Close" aria-label="Close">
            <X />
          </Button>
        </DialogClose>
      </header>
      <div
        className={cn(
          "flex min-h-0 flex-auto flex-col overflow-hidden rounded-lg bg-foreground/4 dark:bg-background/60",
          image && "items-center justify-center",
          kind === "html" && "[&>iframe]:border-0",
          expanded && "[&>img]:size-full [&>img]:max-h-full [&>video]:h-full [&>video]:max-h-full",
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function PreviewText({ children, html }: { children: ReactNode; html?: boolean }) {
  const theme = useContext(CodeTheme);
  // Avoid rendering a DOM node per token for large reports.
  const highlight = html && typeof children === "string" && children.length <= 64 * 1024;
  return (
    <pre
      tabIndex={0}
      style={highlight ? codeColors(theme) : undefined}
      className="min-h-0 flex-auto overflow-auto overscroll-contain rounded-lg p-4 text-[13px] leading-relaxed whitespace-pre-wrap wrap-anywhere outline-none select-text focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workspace-focus"
    >
      {highlight ? <HighlightedCode source={children} language="html" lineNumbers /> : children}
    </pre>
  );
}
