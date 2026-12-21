import type { MessageFile } from "@domain/file";
import { ChevronDown, ChevronRight, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@view/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@view/components/ui/dialog";
import { useConversationServices } from "@view/backend";
import { CopyButton } from "../messages/CopyButton";
import { mediaPreviewLimit } from "../messages/format";
import { DownloadButton } from "../messages/MessageActions";

async function imagePng(src: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = src;
  await image.decode();
  const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  return canvas.convertToBlob();
}

function CopyImage({ src, name, expanded }: { src: string; name: string; expanded?: boolean }) {
  return (
    <CopyButton
      label={`Copy image ${name}`}
      size={expanded ? "icon" : "icon-xs"}
      className={
        expanded
          ? "bg-secondary text-secondary-foreground absolute -top-10 right-10 size-8 rounded-full"
          : undefined
      }
      value={() => new ClipboardItem({ "image/png": imagePng(src) })}
    />
  );
}

export function FilePreview({ file }: { file: MessageFile }) {
  const { name, kind, src } = file;
  const [open, setOpen] = useState(true);
  if (!src) return <DownloadButton file={file} />;
  return (
    <div className="flex max-w-full flex-col items-start gap-1">
      <div className="flex max-w-full items-center gap-1">
        <Button
          variant="ghost"
          size="xs"
          aria-expanded={open}
          className="text-muted-foreground min-w-0 shrink"
          onClick={() => setOpen(!open)}
          title={name}
        >
          {open ? <ChevronDown /> : <ChevronRight />}
          <span className="truncate">{name}</span>
        </Button>
        {kind !== "text" && kind !== "video" && (
          <CopyImage src={file.originalSrc ?? src} name={name} />
        )}
        <DownloadButton file={file} iconOnly />
      </div>
      {open &&
        (kind === "video" ? (
          <VideoPreview key={src} id={file.id} src={src} name={name} />
        ) : (
          <Preview key={src} {...file} src={src} />
        ))}
    </div>
  );
}

function PlayIcon() {
  return (
    <Play
      aria-hidden
      className="absolute inset-0 m-auto size-12 rounded-full bg-black/60 p-3 text-white"
    />
  );
}

function VideoPreview({ id, src, name }: { id: string; src: string; name: string }) {
  const { videoPoster, playVideo } = useConversationServices();
  const native = videoPoster && playVideo && /\.(mp4|mov|m4v)$/i.test(name);
  const [poster, setPoster] = useState<string | null>();
  useEffect(() => {
    if (!native) return;
    let active = true;
    void videoPoster(id)
      .catch(() => null)
      .then((image) => {
        if (active) setPoster(image);
      });
    return () => {
      active = false;
    };
  }, [id, native, videoPoster]);
  if (!native || poster === null) return <Preview src={src} name={name} kind="video" />;
  if (!poster) return <p className="text-muted-foreground text-xs">Loading…</p>;
  return (
    <button
      type="button"
      aria-label={`View ${name}`}
      className="relative max-w-full cursor-pointer overflow-hidden rounded-md border"
      onClick={() => void playVideo(id).catch(() => setPoster(null))}
    >
      <img
        src={poster}
        alt=""
        style={{ maxHeight: mediaPreviewLimit }}
        className="max-w-full object-contain"
      />
      <PlayIcon />
    </button>
  );
}

async function readText(src: string, signal: AbortSignal) {
  const response = await fetch(src, { signal });
  if (!response.ok || !response.body) throw new Error("Preview unavailable");
  const decoder = new TextDecoder();
  let remaining = 1024 * 1024;
  let text = "";
  for await (const value of response.body) {
    text += decoder.decode(value.subarray(0, remaining), { stream: true });
    remaining -= value.length;
    if (remaining < 0) return text + "\n… Preview limited to 1 MiB. Download for the full file.";
  }
  return text + decoder.decode();
}

function Preview({
  src,
  name,
  kind,
  originalSrc,
  dimensions,
}: Pick<MessageFile, "kind" | "name" | "originalSrc" | "dimensions"> & { src: string }) {
  const [text, setText] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (kind !== "text") return;
    const controller = new AbortController();
    void readText(src, controller.signal).then(setText, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [kind, src]);
  if (failed) return <p className="text-muted-foreground text-xs">Preview unavailable</p>;
  if (kind === "text" && !text)
    return (
      <p className="text-muted-foreground text-xs">{text === "" ? "Empty file" : "Loading…"}</p>
    );
  return (
    <Dialog>
      <DialogTrigger
        aria-label={`View ${name}`}
        className="relative max-w-full cursor-zoom-in overflow-hidden rounded-md border"
      >
        {kind === "text" ? (
          <span className="bg-muted/50 line-clamp-6 w-96 max-w-full p-3 text-left font-mono text-xs whitespace-pre-wrap wrap-anywhere">
            {text?.slice(0, 1500)}
          </span>
        ) : kind === "video" ? (
          <>
            <video
              muted
              playsInline
              preload="metadata"
              src={src}
              onError={() => setFailed(true)}
              style={{ maxHeight: mediaPreviewLimit }}
              className="max-w-full bg-black"
            />
            <PlayIcon />
          </>
        ) : (
          <img
            src={src}
            alt={name}
            loading="lazy"
            width={
              dimensions &&
              Math.round(dimensions.width * Math.min(1, mediaPreviewLimit / dimensions.height))
            }
            height={dimensions && Math.min(dimensions.height, mediaPreviewLimit)}
            onError={() => setFailed(true)}
            style={{ maxHeight: mediaPreviewLimit }}
            className="max-w-full object-contain"
          />
        )}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="w-max max-w-[95vw] grid-cols-1 border-0 bg-transparent p-0 shadow-none sm:max-w-[95vw]"
      >
        <DialogTitle className="sr-only">{name}</DialogTitle>
        {kind === "text" ? (
          <pre
            tabIndex={0}
            className="bg-background max-h-[calc(100vh-6rem)] w-[90vw] max-w-5xl overflow-auto overscroll-contain rounded-md p-5 text-sm whitespace-pre-wrap wrap-anywhere select-text"
          >
            {text}
          </pre>
        ) : kind === "video" ? (
          <video
            aria-label={name}
            src={src}
            controls
            autoPlay
            playsInline
            onError={() => setFailed(true)}
            className="max-h-[calc(100vh-6rem)] w-[95vw] rounded-md bg-black"
          />
        ) : (
          <img
            src={originalSrc ?? src}
            alt={name}
            className="max-h-[calc(100vh-6rem)] max-w-full rounded-md object-contain"
            style={kind === "gif" ? { width: "90vw" } : undefined}
          />
        )}
        {kind !== "text" && kind !== "video" && (
          <CopyImage src={originalSrc ?? src} name={name} expanded />
        )}
        <DialogClose asChild>
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label="Close"
            className="absolute -top-10 right-0 rounded-full"
          >
            <X />
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
