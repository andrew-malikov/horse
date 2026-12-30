import { Quote, Reply } from "lucide-react";
import { useMemo, useState, useLayoutEffect, useRef } from "react";
import { Button } from "@view/components/ui/button";
import { AppActor } from "@view/app-machine";
import { Markdown } from "../messages/Markdown";
import { richAnswer, shareText, type Panel } from "./openui";
import { RichPanel } from "./RichPanel";
import { CopyButton } from "../messages/CopyButton";

// Coalesce tiny ACP deltas and spread bursts across a few frames. Never pace
// restored messages, reduced-motion output, or the authoritative final answer.
function useStreamingText(text: string, streaming: boolean) {
  const target = useRef(text);
  const [shown, setShown] = useState(() => (streaming ? "" : text));
  useLayoutEffect(() => {
    target.current = text;
  }, [text]);
  const catchingUp = streaming && shown !== text;
  useLayoutEffect(() => {
    if (!catchingUp) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame: number;
    function reveal() {
      const next = target.current;
      setShown((previous) => {
        if (reduced || !next.startsWith(previous)) return next;
        const count = Math.max(5, Math.ceil((next.length - previous.length) / 4));
        let end = previous.length + count;
        if (/[\uD800-\uDBFF]/.test(next.charAt(end - 1))) end++;
        return next.slice(0, end);
      });
      frame = requestAnimationFrame(reveal);
    }
    frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [catchingUp]);
  return streaming ? shown : text;
}

export default function AgentAnswer({
  text,
  streaming,
  threadId,
  insert,
  onSource,
  send,
}: {
  text: string;
  streaming: boolean;
  threadId: string;
  insert: (text: string) => void;
  onSource: (id: string) => void;
  send?: (answer: string) => void;
}) {
  const rich = useMemo(() => (streaming ? undefined : richAnswer(text)), [text, streaming]);
  const summary = streaming
    ? text.split(/^```(?:openui|artifact)/m, 1)[0]!
    : (rich?.summary ?? text);
  const visible = useStreamingText(summary, streaming);
  if (streaming) return <Markdown text={visible} />;
  const panel = rich?.panel;
  if (panel?.kind === "Actions")
    return (
      <>
        <Markdown text={visible} />
        <ActionList items={panel.items} threadId={threadId} insert={insert} onSource={onSource} />
      </>
    );
  const selected = rich ? shareText(rich.summary, rich.panel) : text;
  return (
    <>
      <Markdown text={visible} />
      {panel && <RichPanel panel={panel} send={send} />}
      <div className="mt-1">
        {selected && <AnswerButtons selected={selected} insert={insert} />}
      </div>
    </>
  );
}

function ActionList({
  items,
  threadId,
  insert,
  onSource,
}: {
  items: Extract<Panel, { kind: "Actions" }>["items"];
  threadId: string;
  insert: (text: string) => void;
  onSource: (id: string) => void;
}) {
  const messages = AppActor.useSelector((s) => s.context.messages[threadId]);
  const [skip, setSkip] = useState<string[]>([]);
  const rows = items.map(([task, id]) => ({
    task,
    id,
    key: JSON.stringify([task, id]),
    author: messages?.find((m) => m.id === id)?.user,
  }));
  const selected = rows
    .filter((row) => !skip.includes(row.key))
    .map(({ task }) => "- " + task)
    .join("\n");
  return (
    <div className="mt-3 overflow-hidden rounded-lg border divide-y">
      {rows.map(({ task, key, id, author }) => (
        <div key={key} className="flex items-center gap-1 px-2 py-1.5 text-xs">
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 [overflow-wrap:anywhere]">
            <input
              type="checkbox"
              className="shrink-0 accent-workspace-focus"
              checked={!skip.includes(key)}
              onChange={(e) =>
                setSkip(e.target.checked ? skip.filter((k) => k !== key) : [...skip, key])
              }
            />
            {task}
          </label>
          <Button
            variant="ghost"
            size="xs"
            className="max-w-24 text-workspace-focus"
            title="Show source message"
            onClick={() => onSource(id)}
          >
            <Quote />
            <span className="truncate">{author?.split(" ")[0] ?? "Source"}</span>
          </Button>
        </div>
      ))}
      <AnswerButtons selected={selected} insert={insert} />
    </div>
  );
}

function AnswerButtons({ selected, insert }: { selected: string; insert: (text: string) => void }) {
  return (
    <div className="flex items-center gap-1 p-0.5 text-muted-foreground">
      <Button variant="ghost" size="xs" disabled={!selected} onClick={() => insert(selected)}>
        <Reply />
        Insert into reply
      </Button>
      {selected && (
        <CopyButton className="ml-auto" size="icon-xs" label="Copy answer" value={selected} />
      )}
    </div>
  );
}
