import { Check, Copy, GitPullRequest, RefreshCw, ThumbsUp, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MRPreview } from "@domain/gitlab";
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
  const { previewMR } = useConversationServices();
  const root = useRef<HTMLSpanElement>(null);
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
        if (active) setInfo(result);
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

  return (
    <span
      ref={root}
      role="group"
      aria-label="GitLab merge request"
      className="inline-flex h-[1lh] max-w-full items-center rounded-md border bg-card pr-0.5 pl-1 align-top text-card-foreground"
    >
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="flex h-full min-w-0 items-center gap-1.5 rounded-sm pr-1 hover:bg-accent"
        title={info?.title ?? href}
      >
        <GitPullRequest aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate leading-none font-medium">
            {label || info?.title || mr.repo}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 overflow-hidden text-xs whitespace-nowrap text-muted-foreground empty:hidden">
            {info?.files && (
              <span>
                {info.files} {info.files === "1" ? "file" : "files"}
              </span>
            )}
            {info?.lines && (
              <span className="tabular-nums">
                <span className="text-green-700 dark:text-green-400">+{info.lines.added}</span>{" "}
                <span className="text-red-700 dark:text-red-400">−{info.lines.removed}</span>
              </span>
            )}
            {info?.pipeline && (
              <span
                className={cn(
                  "inline-flex items-center gap-1",
                  info.pipeline === "success" && "text-green-700 dark:text-green-400",
                  info.pipeline === "failed" && "text-red-700 dark:text-red-400",
                )}
              >
                <span className="size-1.5 rounded-full bg-current" />
                <span className="sr-only">Pipeline: </span>
                {info.pipeline.replaceAll("_", " ")}
              </span>
            )}
            {!!info?.approvals && (
              <span
                className="inline-flex items-center gap-1"
                title={info.approvals === 1 ? "1 approval" : info.approvals + " approvals"}
              >
                <ThumbsUp aria-hidden className="size-3" />
                {info.approvals}
                <span className="sr-only"> approvals</span>
              </span>
            )}
            {failed && <span role="status">Preview unavailable</span>}
          </span>
        </span>
      </a>
      <Button
        size="icon-xs"
        className="h-full w-5 rounded-sm"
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
        className="h-full w-5 rounded-sm"
        variant="ghost"
        type="button"
        aria-label={loading ? "Loading MR preview" : "Refresh MR preview"}
        title="Refresh MR preview"
        disabled={loading}
        onClick={() => {
          setFailed(false);
          setLoading(true);
          setRevision((v) => v + 1);
        }}
      >
        <RefreshCw className={loading ? "motion-safe:animate-spin" : undefined} />
      </Button>
    </span>
  );
}
