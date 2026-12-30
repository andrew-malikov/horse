import { Archive, CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import type { Thread } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { MarkdownPreview } from "../messages/Markdown";
import { BreakPass } from "./BreakPass";
import { PaperFlight } from "./PaperFlight";

export function EmptySpace({
  space,
  recentlySettled,
}: { space: string } & Pick<Backend, "recentlySettled">) {
  const { send } = AppActor.useActorRef();
  const count = AppActor.useSelector((s) => s.context.counts[space]?.settled);
  const [threads, setThreads] = useState<Thread[]>([]);
  useEffect(() => {
    if (!count) return;
    let active = true;
    void recentlySettled(space).then(
      (rows) => {
        if (active) setThreads(rows);
      },
      () => {
        if (active) setThreads([]);
      },
    );
    return () => {
      active = false;
    };
  }, [space, count, recentlySettled]);

  function open(thread: Thread) {
    send({ type: "settled", space });
    // A newly settled conversation can be older than the first page of the archive.
    send({ type: "thread", thread });
    send({ type: "select", threadId: thread.id, space, name: `~${thread.channel}` });
  }

  return (
    <div className="relative isolate m-auto flex h-full max-h-[64rem] min-h-[32rem] w-full max-w-6xl flex-col overflow-hidden max-sm:min-h-[34rem]">
      <PaperFlight />
      <BreakPass />
      {!!count && (
        <div className="absolute inset-x-0 top-[max(63%,50%+6rem)] flex flex-col items-center gap-5 px-5 max-sm:gap-3">
          <Button variant="secondary" size="sm" onClick={() => send({ type: "settled", space })}>
            <Archive />
            View settled threads
            <span className="text-muted-foreground text-xs tabular-nums">{count}</span>
          </Button>
          {threads.length > 0 && (
            <section
              aria-label="Recently settled"
              className="flex w-full justify-center gap-3 max-sm:flex-col max-sm:items-center max-sm:gap-2"
            >
              {threads.map((thread) => (
                <button
                  type="button"
                  key={thread.id}
                  onClick={() => open(thread)}
                  className="bg-background text-muted-foreground hover:text-foreground focus-visible:ring-workspace-focus min-w-0 w-44 rounded-xl border border-foreground/10 hover:border-foreground/25 text-start outline-none focus-visible:ring-2 transition-colors max-sm:w-full max-sm:max-w-72 sm:first:not-only:-rotate-3 sm:last:not-only:rotate-3 sm:nth-2:nth-last-2:translate-y-3"
                >
                  <span className="bg-foreground/[.025] hover:bg-foreground/[.06] flex flex-col gap-1 rounded-[inherit] px-3 py-2.5 text-xs max-sm:flex-row max-sm:items-center max-sm:gap-2 max-sm:py-2">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium max-sm:max-w-[45%] max-sm:shrink-0">
                      <CircleCheck className="size-3.5 shrink-0 text-emerald-700/80 dark:text-emerald-300/65" />
                      <span className="truncate">~{thread.channel}</span>
                    </span>
                    <span className="truncate opacity-85">
                      <MarkdownPreview text={thread.text || "Open thread"} emojis={thread.emojis} />
                    </span>
                  </span>
                </button>
              ))}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
