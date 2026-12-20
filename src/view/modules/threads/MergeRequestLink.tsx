import {
  ArrowUpRight,
  Check,
  Copy,
  CircleCheck,
  CircleX,
  CircleDashed,
  GitMerge,
  GitPullRequestClosed,
  GitPullRequest,
  RefreshCw,
  ThumbsUp,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Popover, PopoverTrigger, PopoverContent } from "@view/components/ui/popover";
import { changeSigns, type MRPreview } from "@domain/gitlab";
import { parseMR, type MergeRequest } from "@domain/reviews";
import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

type LinkProps = { href: string; label: ReactNode };

export function MergeRequestLink({ href, label, fallback }: LinkProps & { fallback: ReactNode }) {
  const server = AppActor.useSelector((s) => s.context.settings.gitlabServer);
  const mr = server && parseMR(server, href);
  return mr ? <Preview key={mr.url} href={href} label={label} mr={mr} /> : fallback;
}

function Preview({ href, label, mr }: LinkProps & { mr: MergeRequest }) {
  const { previewMR, setMRApproval } = useConversationServices();
  const root = useRef<HTMLButtonElement>(null);
  const [info, setInfo] = useState<MRPreview>();
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"Copied" | "Copy failed">();
  useEffect(() => {
    if (!copyStatus) return;
    const timeout = setTimeout(() => setCopyStatus(undefined), 1500);
    return () => clearTimeout(timeout);
  }, [copyStatus]);
  useEffect(() => {
    let active = true;
    async function load() {
      const start = performance.now();
      try {
        const result = await previewMR(href);
        if (active) {
          // Some GitLab tokens can change approvals but cannot read the reviewer list.
          setInfo((previous) =>
            result.approvedByMe === undefined &&
            result.approvalSha &&
            previous?.approvalSha === result.approvalSha
              ? { ...result, approvedByMe: previous.approvedByMe }
              : result,
          );
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) {
          if (revision)
            await new Promise((resolve) =>
              setTimeout(resolve, Math.max(0, 450 - (performance.now() - start))),
            );
          if (active) setLoading(false);
        }
      }
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    });
    observer.observe(root.current!);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [href, previewMR, revision]);

  const [approval, setApproval] = useState<"pending" | "failed">();
  function refresh() {
    if (approval === "failed") setApproval(undefined);
    setFailed(false);
    setLoading(true);
    setRevision((v) => v + 1);
  }
  const StateIcon =
    info?.state === "merged"
      ? GitMerge
      : info?.state === "closed"
        ? GitPullRequestClosed
        : GitPullRequest;
  const stateIcon = (
    <StateIcon
      aria-label={info?.state ?? "Merge request"}
      className={cn(
        "size-3.5 shrink-0",
        info?.state === "merged"
          ? "text-purple-600 dark:text-purple-400"
          : info?.state === "opened"
            ? "text-green-700 dark:text-green-400"
            : info?.state === "closed"
              ? "text-red-700 dark:text-red-400"
              : "text-muted-foreground",
      )}
    />
  );
  const Pipeline =
    info?.pipeline === "success"
      ? CircleCheck
      : info?.pipeline === "failed"
        ? CircleX
        : CircleDashed;
  const pipeline = info?.pipeline && (
    <Pipeline
      aria-label={`Pipeline: ${info.pipeline}`}
      className={cn(
        "size-3.5 shrink-0",
        info.pipeline === "success"
          ? "text-green-700 dark:text-green-400"
          : info.pipeline === "failed"
            ? "text-red-700 dark:text-red-400"
            : ["running", "pending", "preparing"].includes(info.pipeline)
              ? "text-amber-600 dark:text-amber-400"
              : "text-muted-foreground",
      )}
    />
  );
  const signs = info?.lines && changeSigns(info.lines);
  const sha = info?.approvalSha;
  const approved = info?.approvedByMe;
  return (
    <Popover>
      <PopoverTrigger
        ref={root}
        type="button"
        title={info?.title ?? href}
        className="inline-flex h-[1lh] max-w-full items-center gap-1 rounded-md border bg-card px-1.5 align-top text-card-foreground hover:bg-accent data-[state=open]:bg-accent"
      >
        {stateIcon}
        <span className="max-w-[36ch] truncate font-medium">{label || info?.title || mr.repo}</span>
        {signs && (
          <span
            className="shrink-0 font-mono text-xs font-bold"
            aria-label={`${info.lines?.added} additions, ${info.lines?.removed} deletions`}
          >
            <span className="text-green-700 dark:text-green-400">{signs.plus}</span>
            <span className="text-red-700 dark:text-red-400">{signs.minus}</span>
          </span>
        )}
        {pipeline}
        {failed && <TriangleAlert aria-label="Preview unavailable" className="size-3 shrink-0" />}
      </PopoverTrigger>
      <PopoverContent
        aria-label="GitLab merge request"
        align="start"
        collisionPadding={8}
        className="grid grid-cols-1 max-h-[var(--radix-popover-content-available-height)] w-[22rem] max-w-[calc(100vw-1rem)] gap-2.5 overflow-y-auto rounded-xl p-3 text-sm shadow-lg"
      >
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <span className="min-w-0 truncate" title={mr.project}>
            {mr.project}
          </span>
          <span className="mr-auto shrink-0 font-medium tabular-nums">!{mr.iid}</span>
          <Button
            size="icon-xs"
            variant="ghost"
            type="button"
            aria-label={copyStatus ?? "Copy MR link"}
            title={copyStatus ?? "Copy MR link"}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(href);
                setCopyStatus("Copied");
              } catch {
                setCopyStatus("Copy failed");
              }
            }}
          >
            {copyStatus === "Copied" ? <Check /> : copyStatus ? <TriangleAlert /> : <Copy />}
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            type="button"
            aria-label={loading ? "Loading MR preview" : "Refresh MR preview"}
            title="Refresh MR preview"
            disabled={loading || approval === "pending"}
            onClick={refresh}
          >
            <RefreshCw className={loading ? "motion-safe:animate-spin" : undefined} />
          </Button>
        </div>
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="flex items-start gap-2 font-semibold [overflow-wrap:anywhere] hover:underline"
        >
          <span className="min-w-0 flex-1">{info?.title ?? href}</span>
          <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        </a>
        {failed && <span role="status">Preview unavailable</span>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground empty:hidden">
          {info?.state && (
            <span className="inline-flex items-center gap-1 whitespace-nowrap capitalize">
              {stateIcon} {info.state === "opened" ? "Open" : info.state}
            </span>
          )}
          {info?.pipeline && (
            <span className="inline-flex items-center gap-1">
              {pipeline} Pipeline {info.pipeline.replaceAll("_", " ")}
            </span>
          )}
          {info?.approvals != null && (
            <span className="inline-flex items-center gap-1">
              <ThumbsUp className="size-3" />
              {info.approvals} {info.approvals === 1 ? "approval" : "approvals"}
            </span>
          )}
        </div>
        {(info?.files || info?.lines || sha) && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-2.5 text-xs tabular-nums">
            {info?.files && (
              <a
                href={mr.url + "/diffs"}
                target="_blank"
                rel="noreferrer"
                className="text-muted-foreground hover:text-foreground hover:underline"
              >
                {info.files} {info.files === "1" ? "file" : "files"}
              </a>
            )}
            {info?.lines && (
              <>
                <span className="text-green-700 dark:text-green-400">+{info.lines.added}</span>
                <span className="text-red-700 dark:text-red-400">−{info.lines.removed}</span>
              </>
            )}
            {sha && (
              <Button
                size="sm"
                className="ml-auto"
                variant={approved ? "outline" : "default"}
                disabled={loading || failed || approval === "pending"}
                onClick={async () => {
                  setApproval("pending");
                  try {
                    await setMRApproval({ href, sha, approved: !approved });
                    setInfo({ ...info, approvedByMe: !approved });
                    setApproval(undefined);
                    refresh();
                  } catch {
                    setApproval("failed");
                  }
                }}
              >
                {approval === "pending"
                  ? approved
                    ? "Unapproving…"
                    : "Approving…"
                  : approved
                    ? "Unapprove"
                    : "Approve MR"}
              </Button>
            )}
          </div>
        )}
        {approval === "failed" && (
          <span role="alert" className="text-xs">
            Couldn’t {approved ? "unapprove" : "approve"} this MR. Refresh and check GitLab
            permissions.
          </span>
        )}
      </PopoverContent>
    </Popover>
  );
}
