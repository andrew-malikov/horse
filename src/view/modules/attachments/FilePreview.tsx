import { showContextMenu, copyItem } from "@view/components/ui/context-menu";
import type { MessageFile } from "@domain/file";
import { ChevronDown, ChevronRight, Play, X } from "lucide-react";
import { useEffect, useState, type Ref } from "react";
import { Skeleton } from "@view/components/ui/skeleton";
import { Button } from "@view/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@view/components/ui/dialog";
import { useConversationServices } from "@view/backend";
import { HtmlPeek } from "./HtmlPeek";
import { useTextPreview } from "./useTextPreview";
import { CopyButton } from "../messages/CopyButton";
import { mediaPreviewLimit } from "../messages/format";
import { DownloadButton, useDownload } from "../messages/MessageActions";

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
  const download = useDownload(file);
  const [preview, setPreview] = useState<HTMLButtonElement | null>(null);
  const image = src && (!kind || kind === "gif") ? (file.originalSrc ?? src) : undefined;
  function show(event: React.MouseEvent) {
    showContextMenu(event, [
      !!src &&
        (!open || !!preview) && {
          label: open ? "Open preview" : "Show preview",
          run: () => (open ? preview?.click() : setOpen(true)),
        },
      !!image && copyItem("Copy image", () => new ClipboardItem({ "image/png": imagePng(image) })),
      { label: "Download", disabled: download.pending, run: download.run },
      copyItem("Copy filename", name),
    ]);
  }
  if (!src)
    return (
      <div onContextMenu={show}>
        <DownloadButton download={download} file={file} />
      </div>
    );
  if (kind === "html")
    return (
      <div onContextMenu={show} className="flex max-w-full items-center gap-1">
        <HtmlPeek key={src} name={name} src={src} trigger={setPreview} />
        <DownloadButton download={download} file={file} iconOnly />
      </div>
    );
  return (
    <div onContextMenu={show} className="flex max-w-full flex-col items-start gap-1">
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
        {image && <CopyImage src={image} name={name} />}
        <DownloadButton download={download} file={file} iconOnly />
      </div>
      {/* Keep the same footprint when a virtualized preview mounts again. */}
      {open && kind === "video" && (
        <div className="flex max-w-full items-start" style={{ minHeight: mediaPreviewLimit + 2 }}>
          <VideoPreview trigger={setPreview} key={src} id={file.id} src={src} name={name} />
        </div>
      )}
      {open && kind !== "video" && <Preview trigger={setPreview} key={src} {...file} src={src} />}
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

function VideoPreview({
  id,
  src,
  name,
  trigger,
}: {
  trigger: Ref<HTMLButtonElement>;
  id: string;
  src: string;
  name: string;
}) {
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
  if (!native || poster === null)
    return <Preview trigger={trigger} src={src} name={name} kind="video" />;
  if (!poster)
    return (
      <div className="loading-placeholder w-80 max-w-full" role="status">
        <span className="sr-only">Loading video preview</span>
        <Skeleton style={{ height: mediaPreviewLimit }} />
      </div>
    );
  return (
    <button
      ref={trigger}
      type="button"
      aria-label={`View ${name}`}
      className="relative max-w-full cursor-pointer overflow-hidden rounded-md border"
      onClick={() => void playVideo({ id, name, poster }).catch(() => setPoster(null))}
    >
      <img
        src={`data:image/jpeg;base64,${poster}`}
        alt=""
        style={{ maxHeight: mediaPreviewLimit }}
        className="max-w-full object-contain"
      />
      <PlayIcon />
    </button>
  );
}

function ExpandedImage({
  src,
  originalSrc,
  name,
  dimensions,
  kind,
}: Pick<MessageFile, "src" | "originalSrc" | "name" | "dimensions" | "kind">) {
  const [ready, setReady] = useState(false);
  const pending = !!originalSrc && originalSrc !== src && !ready;
  const className = "max-h-[calc(100vh-6rem)] max-w-full rounded-md object-contain";
  return (
    <>
      {pending && (
        <img
          src={src}
          alt={name}
          className={className}
          style={
            dimensions && {
              width: `min(${dimensions.width}px, (100vh - 6rem) * ${dimensions.width / dimensions.height})`,
              aspectRatio: `${dimensions.width} / ${dimensions.height}`,
            }
          }
        />
      )}
      <img
        src={originalSrc ?? src}
        alt={name}
        hidden={pending}
        onLoad={(event) => {
          if (pending)
            void event.currentTarget.decode().then(
              () => setReady(true),
              () => {},
            );
        }}
        className={className}
        style={kind === "gif" ? { width: "90vw" } : undefined}
      />
    </>
  );
}

function Preview({
  trigger,
  src,
  name,
  kind,
  originalSrc,
  dimensions,
}: Pick<MessageFile, "kind" | "name" | "originalSrc" | "dimensions"> & {
  src: string;
  trigger: Ref<HTMLButtonElement>;
}) {
  const { text, notice } = useTextPreview(kind === "text" ? src : undefined);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (failed || (kind === "text" && !text))
    return (
      <p
        className="text-muted-foreground text-xs"
        style={{ minHeight: kind === "text" ? "calc(6lh + 1.5rem + 2px)" : undefined }}
      >
        {failed ? "Preview unavailable" : notice}
      </p>
    );
  return (
    <Dialog>
      <DialogTrigger
        ref={trigger}
        aria-label={`View ${name}`}
        className="relative max-w-full cursor-zoom-in overflow-hidden rounded-md border"
      >
        {kind === "text" ? (
          <span className="bg-muted/50 line-clamp-6 min-h-[calc(6lh+1.5rem)] w-96 max-w-full p-3 text-left font-mono text-xs whitespace-pre-wrap wrap-anywhere">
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
          <>
            {!loaded && (
              <div aria-hidden className="loading-placeholder absolute inset-0">
                <Skeleton className="size-full" />
              </div>
            )}
            <img
              src={src}
              alt={name}
              loading="lazy"
              onLoad={() => setLoaded(true)}
              width={
                dimensions &&
                Math.round(dimensions.width * Math.min(1, mediaPreviewLimit / dimensions.height))
              }
              height={dimensions && Math.min(dimensions.height, mediaPreviewLimit)}
              onError={() => setFailed(true)}
              style={{ maxHeight: mediaPreviewLimit }}
              className="max-w-full object-contain"
            />
          </>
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
            {notice && `\n… ${notice}`}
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
          <ExpandedImage
            key={originalSrc}
            src={src}
            originalSrc={originalSrc}
            name={name}
            dimensions={dimensions}
            kind={kind}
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
