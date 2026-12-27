import { ChevronDown, LoaderCircle, Wrench } from "lucide-react";
import { Collapsible } from "radix-ui";
import { useEffect, useState } from "react";
import { splitReply, type AgentWork } from "@domain/agent";
import { Markdown } from "../messages/Markdown";
import { AgentApp } from "./AgentApp";

function Elapsed({ startedAt, finishedAt }: AgentWork) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (finishedAt !== undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [finishedAt]);
  const seconds = Math.max(0, Math.floor(((finishedAt ?? now) - startedAt) / 1000));
  const duration = seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  if (finishedAt !== undefined) return <>Worked for {seconds ? duration : "<1s"}</>;
  return (
    <>
      <LoaderCircle className="size-3.5 motion-safe:animate-spin" />
      Working{seconds ? ` for ${duration}` : "…"}
    </>
  );
}

export function AgentActivity({
  work,
  chatId,
  appOnly,
  send,
}: {
  work: AgentWork;
  chatId: string;
  appOnly?: boolean;
  send?: (text: string) => void;
}) {
  const live = work.finishedAt === undefined;
  const { activity, answer } = live ? splitReply(work.steps) : { activity: work.steps, answer: "" };
  const partial = answer.split(/^```(?:openui|artifact)/m, 1)[0];
  return (
    <>
      {activity.length ? (
        <Collapsible.Root
          key={live ? "running" : "finished"}
          defaultOpen={live || appOnly}
          className="mb-1"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <Collapsible.Trigger className="group inline-flex items-center gap-1.5 rounded-sm py-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-workspace-focus">
              {!live && (
                <span>
                  {activity.length} {activity.length === 1 ? "step" : "steps"} ·
                </span>
              )}
              <Elapsed {...work} />
              <ChevronDown className="size-3.5 -rotate-90 group-data-[state=open]:rotate-0 motion-safe:transition-transform" />
            </Collapsible.Trigger>
            {work.finishedAt !== undefined && (
              <time dateTime={new Date(work.finishedAt).toISOString()}>
                {new Date(work.finishedAt).toLocaleTimeString(undefined, { timeStyle: "short" })}
              </time>
            )}
          </div>
          <Collapsible.Content className="space-y-3 border-t pt-2 pb-3 text-foreground/85">
            {activity.map((step, i) => (
              // oxlint-disable-next-line react/no-array-index-key -- Steps retain their position as their contents stream.
              <div key={i}>
                {step.kind === "tool" ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    <Wrench className="size-3.5 shrink-0" />
                    {step.title || "Tool call"}
                    {appOnly && step.status === "completed" && <span>Completed</span>}
                    {step.status === "failed" && <span className="text-destructive">Failed</span>}
                  </div>
                ) : (
                  <Markdown text={step.text} />
                )}
              </div>
            ))}
          </Collapsible.Content>
        </Collapsible.Root>
      ) : (
        live && (
          <div
            role="status"
            className="flex items-center gap-1.5 py-1 text-xs text-muted-foreground"
          >
            <Elapsed {...work} />
          </div>
        )
      )}
      {activity.map(
        (step) =>
          step.kind === "tool" &&
          step.app && <AgentApp key={step.app} id={step.app} chatId={chatId} send={send} />,
      )}
      {partial && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{partial}</p>}
    </>
  );
}
