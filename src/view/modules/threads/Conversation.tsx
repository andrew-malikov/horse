import type { Ask, Message, Thread } from "@domain/thread";
import { Bot, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

import { isPending } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { Textarea } from "@view/components/ui/textarea";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";
import { formatTime } from "./format";
import { Markdown, MarkdownPreview } from "./Markdown";

export function Conversation({
  thread,
  messages,
  sending,
  asks,
  onReply,
  onAsk,
}: {
  thread: Thread;
  /** Undefined while they load. */
  messages: readonly Message[] | undefined;
  sending: boolean;
  asks: Readonly<Record<string, readonly Ask[]>>;
  onReply: (text: string) => void;
  onAsk: (messageId: string, text: string) => void;
}) {
  // Agent boxes the user opened or closed by hand; conversations themselves live in the machine.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  return (
    <section aria-label={`~${thread.channel}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Reversed scroller starts at, and stays pinned to, the newest message. */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
        <ol className="flex flex-col gap-3.5 px-5 py-4">
          {messages?.map((m) => {
            const conversation = asks[m.id] ?? [];
            const pending = isPending(conversation);
            const asked = conversation.length > 0;
            // Open by default once the agent has been asked, until the user collapses it.
            const open = expanded[m.id] ?? asked;
            const setOpen = (value: boolean) => setExpanded({ ...expanded, [m.id]: value });
            return (
              <li key={m.id} className="group flex gap-2.5">
                <Avatar name={m.user} src={m.avatar} className="mt-0.5 size-8 rounded-md text-xs" />
                <div className="min-w-0 flex-1">
                  <div className="text-muted-foreground flex items-center text-xs">
                    <b className="text-foreground mr-1.5 text-sm">{m.user}</b>
                    {formatTime(m.at)}
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-expanded={open}
                      aria-label={
                        asked
                          ? `Agent conversation on ${m.user}'s message`
                          : `Ask agent about ${m.user}'s message`
                      }
                      // Hover-only until there is something to expand or collapse.
                      className={cn(
                        "ml-1.5",
                        !open &&
                          !asked &&
                          "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                      )}
                      onClick={() => setOpen(!open)}
                    >
                      <Bot className={cn(pending && "animate-pulse")} />
                      {asked && conversation.length}
                      {(open || asked) && (open ? <ChevronUp /> : <ChevronDown />)}
                    </Button>
                  </div>
                  <Markdown text={m.text} emojis={m.emojis} />
                  {m.images?.map((image) => (
                    <img
                      key={image.id}
                      src={image.src}
                      alt={image.name}
                      className="mt-2 max-h-80 max-w-full rounded-md border"
                    />
                  ))}
                  {m.reactions && Object.keys(m.reactions).length > 0 && (
                    <div aria-label="Reactions" className="mt-1.5 flex flex-wrap gap-1">
                      {Object.entries(m.reactions).map(([name, count]) => (
                        <span
                          key={name}
                          className="bg-muted inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs"
                        >
                          <MarkdownPreview text={`:${name}:`} emojis={m.emojis} /> {count}
                        </span>
                      ))}
                    </div>
                  )}
                  {open && (
                    <div
                      role="region"
                      aria-label={`Agent on ${m.user}'s message`}
                      aria-busy={pending}
                      className="bg-muted/50 mt-2 flex flex-col gap-3 rounded-lg border p-3 text-sm"
                    >
                      {conversation.map((ask, i) => (
                        // oxlint-disable-next-line react/no-array-index-key -- append-only, never reordered
                        <div key={i} className="flex flex-col gap-1">
                          <p className="text-muted-foreground whitespace-pre-wrap">
                            {ask.question}
                          </p>
                          {ask.answer !== undefined && <Markdown text={ask.answer} />}
                          {ask.error && <p className="text-destructive">{ask.error}</p>}
                        </div>
                      ))}
                      {pending && (
                        <p className="text-muted-foreground animate-pulse">Agent is working…</p>
                      )}
                      <Textarea
                        autoFocus={expanded[m.id] === true}
                        rows={1}
                        aria-label="Ask agent"
                        placeholder={
                          conversation.length > 0
                            ? "Ask a follow-up…"
                            : "Ask the agent… (Enter to send, Esc to close)"
                        }
                        disabled={pending}
                        className="min-h-0 resize-none"
                        onKeyDown={(e) => {
                          if (e.key === "Escape") return setOpen(false);
                          if (e.key !== "Enter" || e.shiftKey) return;
                          e.preventDefault();
                          onAsk(m.id, e.currentTarget.value);
                          e.currentTarget.value = "";
                        }}
                      />
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <Textarea
        rows={2}
        aria-label="Reply"
        placeholder="Reply… (Enter to send, Shift+Enter for newline)"
        disabled={sending}
        className="mx-5 mb-4 w-auto resize-none"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey) return;
          e.preventDefault();
          onReply(e.currentTarget.value);
          e.currentTarget.value = "";
        }}
      />
    </section>
  );
}
