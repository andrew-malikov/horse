import { originalPreview } from "@domain/file";
import type { Reply } from "@domain/thread";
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

export function UploadStatus({ reply }: { reply: Reply }) {
  const progress = AppActor.useSelector(({ context }) => context.pending?.progress);
  const files = reply.files;
  if (!files?.length) return null;
  const name = files[0]!.name;
  const extension = name.match(/\.[a-z0-9]{1,10}$/i)?.[0] ?? "";
  const multiple = files.length > 1;
  const Icon = multiple ? Files : originalPreview(name) === "video" ? FileVideo : Paperclip;
  const posting = progress === "posting";
  const transfer = posting ? undefined : progress;
  const percent = posting
    ? 100
    : transfer?.total
      ? Math.floor((100 * transfer.sent) / transfer.total)
      : undefined;
  const eta = transfer?.secondsLeft;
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
          {posting ? (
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
          {transfer && transfer.sent < transfer.total ? (
            <>
              <span>Uploading · {amount(transfer.sent, transfer.total)}</span>
              {eta && (
                <span className="ml-auto">
                  ~{eta >= 60 ? Math.ceil(eta / 60) + "m" : eta + "s"} left
                </span>
              )}
            </>
          ) : (
            <span role="status">
              {posting
                ? `${multiple ? "Files" : "File"} uploaded · ${reply.scheduledAt ? "Scheduling" : "Posting"} message…`
                : transfer
                  ? "Waiting for server…"
                  : "Preparing upload…"}
            </span>
          )}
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
