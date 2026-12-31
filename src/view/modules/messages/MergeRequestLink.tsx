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
  const { root, info, loading, failed, approval, refresh, approve } = usePreview(href);
  const copyButton = useCopyButton(href);
  const title = info?.title ?? href;
  const pending = approval === "pending";

  return (
    <Popover>
      <PopoverTrigger
        ref={root}
        type="button"
        title={title}
        className="inline-flex h-[1lh] max-w-full items-center gap-1 rounded-md border bg-card px-1.5 align-top text-card-foreground hover:bg-accent data-[state=open]:bg-accent"
      >
        <PreviewLabel info={info} label={label} repo={mr.repo} failed={failed} />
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
          {copyButton}
          <Button
            size="icon-xs"
            variant="ghost"
            type="button"
            aria-label={loading ? "Loading MR preview" : "Refresh MR preview"}
            title="Refresh MR preview"
            disabled={loading || pending}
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
          <span className="min-w-0 flex-1">{title}</span>
          <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        </a>
        {failed && <span role="status">Preview unavailable</span>}
        {info && (
          <>
            <Status info={info} />
            <Changes
              info={info}
              mr={mr}
              disabled={loading || failed}
              pending={pending}
              approve={approve}
            />
          </>
        )}
        {approval === "failed" && (
          <span role="alert" className="text-xs">
            Couldn’t {info?.approvedByMe ? "unapprove" : "approve"} this MR. Refresh and check
            GitLab permissions.
          </span>
        )}
      </PopoverContent>
    </Popover>
  );
}

function PreviewLabel({
  info,
  label,
  repo,
  failed,
}: {
  info?: MRPreview;
  label: ReactNode;
  repo: string;
  failed: boolean;
}) {
  return (
    <>
      <StateIcon state={info?.state} />
      <span className="max-w-[36ch] truncate font-medium">{label || info?.title || repo}</span>
      <DiffStats lines={info?.lines} compact />
      <Pipeline status={info?.pipeline} />
      {failed && <TriangleAlert aria-label="Preview unavailable" className="size-3 shrink-0" />}
    </>
  );
}

function usePreview(href: string) {
  const { previewMR, setMRApproval } = useConversationServices();
  const root = useRef<HTMLButtonElement>(null);
  const [info, setInfo] = useState<MRPreview>();
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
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

  async function approve(sha: string) {
    if (!info) return;
    const approved = info.approvedByMe;

    setApproval("pending");
    try {
      await setMRApproval({ href, sha, approved: !approved });
      setInfo({ ...info, approvedByMe: !approved });
      setApproval(undefined);
      refresh();
    } catch {
      setApproval("failed");
    }
  }
  return { root, info, loading, failed, approval, refresh, approve };
}

function useCopyButton(href: string) {
  const [copyStatus, setCopyStatus] = useState<"Copied" | "Copy failed">();
  useEffect(() => {
    if (!copyStatus) return;
    const timeout = setTimeout(() => setCopyStatus(undefined), 1500);
    return () => clearTimeout(timeout);
  }, [copyStatus]);
  return (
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
  );
}

const green = "text-green-700 dark:text-green-400";
const red = "text-red-700 dark:text-red-400";
const waiting = { icon: CircleDashed, color: "text-amber-600 dark:text-amber-400" };
const pipelines = new Map([
  ["success", { icon: CircleCheck, color: green }],
  ["failed", { icon: CircleX, color: red }],
  ["running", waiting],
  ["pending", waiting],
  ["preparing", waiting],
]);
const states = new Map([
  ["merged", { icon: GitMerge, color: "text-purple-600 dark:text-purple-400" }],
  ["opened", { icon: GitPullRequest, color: green }],
  ["closed", { icon: GitPullRequestClosed, color: red }],
]);

function StateIcon({ state }: { state?: string }) {
  const { icon: Icon, color } = states.get(state ?? "") ?? {
    icon: GitPullRequest,
    color: "text-muted-foreground",
  };
  return <Icon aria-label={state ?? "Merge request"} className={cn("size-3.5 shrink-0", color)} />;
}

function Pipeline({ status }: { status?: string }) {
  if (!status) return null;
  const { icon: Icon, color } = pipelines.get(status) ?? {
    icon: CircleDashed,
    color: "text-muted-foreground",
  };
  return <Icon aria-label={`Pipeline: ${status}`} className={cn("size-3.5 shrink-0", color)} />;
}

function Status({ info }: { info: MRPreview }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground empty:hidden">
      {info.state && (
        <span className="inline-flex items-center gap-1 whitespace-nowrap capitalize">
          <StateIcon state={info.state} /> {info.state === "opened" ? "Open" : info.state}
        </span>
      )}
      {info.pipeline && (
        <span className="inline-flex items-center gap-1">
          <Pipeline status={info.pipeline} /> Pipeline {info.pipeline.replaceAll("_", " ")}
        </span>
      )}
      {info.approvals != null && (
        <span className="inline-flex items-center gap-1">
          <ThumbsUp className="size-3" />
          {info.approvals} {info.approvals === 1 ? "approval" : "approvals"}
        </span>
      )}
    </div>
  );
}

function DiffStats({ lines, compact }: { lines: MRPreview["lines"]; compact?: boolean }) {
  if (!lines) return null;
  const stats = compact
    ? changeSigns(lines)
    : { plus: `+${lines.added}`, minus: `−${lines.removed}` };
  if (!stats) return null;
  const counts = (
    <>
      <span className={green}>{stats.plus}</span>
      <span className={red}>{stats.minus}</span>
    </>
  );
  if (!compact) return counts;
  return (
    <span
      className="shrink-0 font-mono text-xs font-bold"
      aria-label={`${lines.added} additions, ${lines.removed} deletions`}
    >
      {counts}
    </span>
  );
}

function Changes({
  info,
  mr,
  disabled,
  pending,
  approve,
}: {
  info: MRPreview;
  mr: MergeRequest;
  disabled: boolean;
  pending: boolean;
  approve: (sha: string) => Promise<void>;
}) {
  const { approvalSha: sha, approvedByMe: approved } = info;
  if (!info.files && !info.lines && !sha) return null;
  const label = approved ? "Rethink" : "Blindprove";
  const progress = approved ? "Unapproving…" : "Approving…";
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-2.5 text-xs tabular-nums">
      {info.files && (
        <a
          href={mr.url + "/diffs"}
          target="_blank"
          rel="noreferrer"
          className="text-muted-foreground hover:text-foreground hover:underline"
        >
          {info.files} {info.files === "1" ? "file" : "files"}
        </a>
      )}
      <DiffStats lines={info.lines} />
      {sha && (
        <Button
          size="sm"
          className="ml-auto"
          variant={approved ? "outline" : "default"}
          disabled={disabled || pending}
          onClick={() => void approve(sha)}
        >
          {pending ? progress : label}
        </Button>
      )}
    </div>
  );
}
