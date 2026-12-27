import { Check, Copy, Quote, Reply } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@view/components/ui/button";
import { AppActor } from "@view/app-machine";
import { Markdown } from "../messages/Markdown";
import { actionList } from "./openui";

export default function AgentAnswer({
  text,
  threadId,
  insert,
  onSource,
}: {
  text: string;
  threadId: string;
  insert: (text: string) => void;
  onSource: (id: string) => void;
}) {
  const list = useMemo(() => actionList(text), [text]);
  const messages = AppActor.useSelector((s) => s.context.messages[threadId]);
  const [skip, setSkip] = useState<string[]>([]);
  const [copy, setCopy] = useState<"done" | "failed">();
  const rows = list?.items.map(([task, id]) => ({
    task,
    id,
    key: JSON.stringify([task, id]),
    author: messages?.find((m) => m.id === id)?.user,
  }));
  const selected = rows
    ? rows
        .filter((row) => !skip.includes(row.key))
        .map(({ task }) => "- " + task)
        .join("\n")
    : text;
  return (
    <>
      <Markdown text={list?.summary ?? text} />
      <div className={rows ? "mt-3 overflow-hidden rounded-lg border divide-y" : "mt-1"}>
        {rows?.map(({ task, key, id, author }) => (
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
        <div className="flex items-center gap-1 p-0.5 text-muted-foreground">
          <Button variant="ghost" size="xs" disabled={!selected} onClick={() => insert(selected)}>
            <Reply />
            Insert into reply
          </Button>
          <Button
            variant="ghost"
            size="xs"
            disabled={!selected}
            className="ml-auto"
            aria-label="Copy answer"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(selected);
                setCopy("done");
              } catch {
                setCopy("failed");
              }
              setTimeout(() => setCopy(undefined), 1600);
            }}
          >
            {copy === "done" ? <Check /> : copy === "failed" ? "Copy failed" : <Copy />}
          </Button>
        </div>
      </div>
    </>
  );
}
