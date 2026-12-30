import { originalPreview } from "@domain/file";
import type { Reply, UploadProgress } from "@domain/thread";
import { Check, FileVideo, Files, LoaderCircle, Paperclip } from "lucide-react";
import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";

function amount(sent: number, total: number) {
  const [unit, scale] =
    total >= 1e9 ? ["GB", 1e9] : total >= 1e6 ? ["MB", 1e6] : total >= 1e3 ? ["KB", 1e3] : ["B", 1];
  const precision = scale === 1 ? 0 : 1;
  const size = (total / scale).toFixed(precision);
  // Reserve every digit from the start so the total never moves.
  const current = (sent / scale).toFixed(precision).padStart(size.length, "\u2007");
  return `${current} of ${Number(size)} ${unit}`;
}

function uploadDetails(
  progress: UploadProgress | undefined,
  multiple: boolean,
  scheduledAt?: number,
) {
  if (!progress) return { status: "Preparing upload…" };
  if (progress === "posting") {
    const action = scheduledAt ? "Scheduling" : "Posting";
    return { percent: 100, status: `${multiple ? "Files" : "File"} uploaded · ${action} message…` };
  }
  const { sent, total, secondsLeft } = progress;
  const percent = total ? Math.floor((100 * sent) / total) : undefined;
  if (sent >= total) return { percent, status: "Waiting for server…" };
  const eta =
    secondsLeft && (secondsLeft >= 60 ? Math.ceil(secondsLeft / 60) + "m" : secondsLeft + "s");
  return { percent, uploading: true, status: `Uploading · ${amount(sent, total)}`, eta };
}

export function UploadStatus({ reply }: { reply: Reply }) {
  const progress = AppActor.useSelector(({ context }) => context.pending?.progress);
  const files = reply.files;
  if (!files?.length) return null;
  const name = files[0]!.name;
  const extension = name.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? "";
  const multiple = files.length > 1;
  const Icon = multiple ? Files : originalPreview(name) === "video" ? FileVideo : Paperclip;
  const { percent, status, eta, uploading } = uploadDetails(progress, multiple, reply.scheduledAt);
  return (
    <div className="px-3 pt-3">
      <div className="bg-card/45 rounded-lg border px-3 py-2.5 text-xs tabular-nums">
        <div className="flex items-center gap-2 text-[13px]">
          <Icon className="text-workspace-focus size-4 shrink-0" />
          <span
            className="flex min-w-0 font-medium"
            title={files.map((file) => file.name).join("\n")}
          >
            <span className="truncate">{name.slice(0, name.length - extension.length)}</span>
            {extension}
          </span>
          {multiple && (
            <span className="text-muted-foreground shrink-0">+{files.length - 1} more</span>
          )}
          {progress === "posting" ? (
            <Check className="ml-auto size-4 shrink-0 text-emerald-500" />
          ) : (
            percent !== undefined && (
              <strong className="text-workspace-focus ml-auto min-w-[5ch] text-right">
                {percent}%
              </strong>
            )
          )}
        </div>
        <div
          role="progressbar"
          aria-label={multiple ? `Uploading ${files.length} files` : `Uploading ${name}`}
          aria-valuenow={percent}
          className="bg-foreground/10 mt-2.5 h-1 overflow-hidden rounded-full"
        >
          <div
            className="bg-workspace-focus h-full rounded-full motion-safe:transition-[width]"
            style={{ width: (percent ?? 0) + "%" }}
          />
        </div>
        <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-2">
          <span role={uploading ? undefined : "status"}>{status}</span>
          {eta && <span className="ml-auto">~{eta} left</span>}
        </div>
      </div>
    </div>
  );
}

export function UploadAction({ id }: { id: string }) {
  const { cancelUpload } = useConversationServices();
  const posting = AppActor.useSelector(({ context }) => context.pending?.progress === "posting");
  return posting || !cancelUpload ? (
    <span className="text-workspace-focus grid size-8 place-items-center">
      <LoaderCircle className="size-4 motion-safe:animate-spin" />
    </span>
  ) : (
    <Button
      variant="ghost"
      size="sm"
      className="text-xs"
      title="Cancel and keep draft"
      onClick={() => cancelUpload(id)}
    >
      Cancel
    </Button>
  );
}
