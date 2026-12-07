import type { Ask, Message } from "@domain/thread";
import { Bot, ChevronDown, ChevronUp, MessageSquare, Paperclip } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useState } from "react";

import { AppActor, isPending } from "@view/app-machine";
import { Badge } from "@view/components/ui/badge";
import { Bubble, BubbleReactions } from "@view/components/ui/bubble";
import { Button } from "@view/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@view/components/ui/dialog";
import { Textarea } from "@view/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@view/components/ui/tooltip";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";
import { Composer, type FindUsers } from "./Composer";
import { continues, formatTime, isLong } from "./format";
import { Markdown, MarkdownPreview } from "./Markdown";
import { whenVisible } from "./whenVisible";

/** A thread's or a direct message channel's messages, by its id, with the box to reply in. */
export function Conversation({ id, name, users }: { id: string; name: string; users: FindUsers }) {
  // Undefined while they load.
  const messages = AppActor.useSelector((s) => s.context.messages[id]);
  // Older messages are on the server.
  const older = AppActor.useSelector((s) => s.context.older[id] !== undefined);
  const sending = AppActor.useSelector((s) => s.matches("sending"));
  const { send } = AppActor.useActorRef();
  // Agent boxes the user opened or closed by hand; conversations themselves live in the machine.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  return (
    <section aria-label={name} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Reversed scroller starts at, and stays pinned to, the newest message; it pads by the
          composer's height so messages slide under the composer yet the last one stays reachable. */}
      <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto pb-(--composer)">
        <ol className="flex flex-col px-5 py-4">
          {messages?.map((m, index) => (
            <MessageItem
              key={m.id}
              message={m}
              grouped={continues(messages[index - 1], m)}
              expanded={expanded[m.id]}
              onExpand={(value) => setExpanded({ ...expanded, [m.id]: value })}
            />
          ))}
        </ol>
        {older && (
          <div
            // Above the list, as the scroller is reversed; a new element per page, so it asks again
            // while the top is still in view.
            key={messages?.length}
            className="h-px shrink-0"
            ref={whenVisible(() => send({ type: "older", id }))}
          />
        )}
      </div>
      {/* Outside the scroller: the mention menu closes when its caret sits in a scrolling box. */}
      <div className="absolute inset-x-0 bottom-0" ref={padComposer}>
        <Composer
          label="Reply"
          placeholder="Reply… @ to mention"
          disabled={sending}
          users={users}
          onSend={(text) => send({ type: "reply", text })}
        />
      </div>
    </section>
  );
}

/** Keeps the composer's height in `--composer` on its parent, for the scroller to pad by. */
const padComposer = (element: HTMLElement | null) => {
  if (!element) return;
  const observer = new ResizeObserver(() =>
    element.parentElement?.style.setProperty("--composer", `${element.offsetHeight}px`),
  );
  observer.observe(element);
  return () => observer.disconnect();
};

function MessageItem({
  message: m,
  grouped,
  expanded,
  onExpand,
}: {
  message: Message;
  /** Continues the previous message: no avatar or name, time shown on hover. */
  grouped: boolean;
  /** Set only once the user opened or closed the agent box by hand. */
  expanded: boolean | undefined;
  onExpand: (value: boolean) => void;
}) {
  // Only this message's agent conversation, so asks elsewhere don't re-render it.
  const conversation = AppActor.useSelector((s) => s.context.asks[m.id]) ?? [];
  const { send } = AppActor.useActorRef();
  const pending = isPending(conversation);
  const asked = conversation.length > 0;
  // Open by default once the agent has been asked, until the user collapses it.
  const open = expanded ?? asked;
  const long = isLong(m.text);
  const [full, setFull] = useState(false);
  const [thread, setThread] = useState(false);

  return (
    <li
      className={cn(
        "group relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2.5",
        grouped ? "mt-0.5" : "mt-3.5 first:mt-0",
        // An open thread frames its root and replies as one, drawn outside the box so the text doesn't shift:
        // the root's lighter fill behind the content, the border over the replies panel's fill.
        thread &&
          "isolate before:absolute before:-inset-x-3 before:-top-2 before:bottom-0 before:-z-10 before:rounded-xl before:bg-[color-mix(in_oklch,var(--card)_50%,var(--background))] after:pointer-events-none after:absolute after:-inset-x-3 after:-top-2 after:bottom-0 after:rounded-xl after:border after:border-border",
      )}
    >
      {grouped ? (
        <div />
      ) : (
        <Avatar name={m.user} src={m.avatar} className="mt-0.5 size-8 rounded-md text-xs" />
      )}
      <div>
        {/* Grouped messages float their time and agent button over the top-right corner, backed only on hover so it doesn't sit as a box over a code block. */}
        <div
          className={cn(
            "text-muted-foreground flex items-center text-xs",
            grouped && "group-hover:bg-background absolute top-0 right-0 rounded-md",
          )}
        >
          {!grouped && <b className="text-foreground mr-1.5 text-sm">{m.user}</b>}
          {!grouped && m.bot && (
            <Badge variant="secondary" className="mr-1.5 px-1.5 py-0 text-[10px]">
              Bot
            </Badge>
          )}
          <span className={cn(grouped && "opacity-0 group-hover:opacity-100")}>
            {formatTime(m.at)}
          </span>
          <AgentToggle
            user={m.user}
            count={conversation.length}
            open={open}
            pending={pending}
            onClick={() => onExpand(!open)}
          />
        </div>
        <Bubble variant="ghost" className="w-full gap-0">
          <div
            className={cn(
              long &&
                !full &&
                "max-h-60 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]",
            )}
          >
            <Markdown text={m.text} emojis={m.emojis} />
          </div>
          {long && (
            <Button
              variant="secondary"
              size="xs"
              aria-expanded={full}
              className="mt-1 self-center rounded-full"
              onClick={() => setFull(!full)}
            >
              {full ? "Show less" : "Show more"}
            </Button>
          )}
          {m.attachments?.map((text, i) => (
            // oxlint-disable-next-line no-array-index-key -- a post's attachments never reorder
            <div key={i} className="bg-card mt-2 rounded-lg border p-3 shadow-xs">
              <Markdown text={text} emojis={m.emojis} />
            </div>
          ))}
          {m.files && m.files.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {m.files.map((file) =>
                file.src === undefined ? (
                  <span
                    key={file.id}
                    className="text-muted-foreground flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
                  >
                    <Paperclip className="size-3.5" />
                    {file.name}
                  </span>
                ) : (
                  <Dialog key={file.id}>
                    <DialogTrigger className="cursor-zoom-in overflow-hidden rounded-md border">
                      <img src={file.src} alt={file.name} className="h-24 max-w-48 object-cover" />
                    </DialogTrigger>
                    <DialogContent className="w-max max-w-[95vw] p-2 sm:max-w-[95vw]">
                      <DialogTitle className="sr-only">{file.name}</DialogTitle>
                      <img
                        src={file.src}
                        alt={file.name}
                        className="max-h-[90vh] max-w-full rounded"
                      />
                    </DialogContent>
                  </Dialog>
                ),
              )}
            </div>
          )}
          {!m.replies && <Reactions message={m} className="mt-1.5" />}
        </Bubble>
        {open && (
          <AgentPanel
            user={m.user}
            conversation={conversation}
            pending={pending}
            autoFocus={expanded === true}
            onAsk={(text) => send({ type: "ask", messageId: m.id, text })}
            onClose={() => onExpand(false)}
          />
        )}
      </div>
      {m.replies ? (
        <Replies root={m} open={thread} onOpen={setThread}>
          <Reactions message={m} />
        </Replies>
      ) : null}
    </li>
  );
}

/** A channel post's replies, folded until asked for; they load then. `children` sit after the toggle, in its row. */
function Replies({
  root,
  open,
  onOpen,
  children,
}: {
  root: Message;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  // The thread's messages, root post included, once loaded.
  const thread = AppActor.useSelector((s) => s.context.messages[root.id]);
  const earlier = AppActor.useSelector((s) => s.context.older[root.id] !== undefined);
  const { send } = AppActor.useActorRef();
  // Agent boxes the user opened or closed by hand, as in the conversation.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const replies = thread?.filter((m) => m.id !== root.id) ?? [];
  const count = root.replies ?? 0;
  return (
    // Its toggle lines up with the post's text; the open thread spans the whole row.
    <div className="contents">
      {/* Open, the row sits on the panel's top edge, half over it, tying the replies to the post. */}
      <div
        className={cn("col-start-2 mt-1.5 flex items-center gap-2", open && "relative z-10 -mb-3")}
      >
        <Button
          variant="secondary"
          size="xs"
          aria-expanded={open}
          className="rounded-full"
          onClick={() => {
            if (!open && !thread) send({ type: "older", id: root.id });
            onOpen(!open);
          }}
        >
          {root.participants?.length ? (
            <span className="flex -space-x-1.5">
              {root.participants.slice(0, 3).map((p) => (
                <Avatar
                  key={p.name}
                  name={p.name}
                  src={p.avatar}
                  className="ring-secondary size-4 rounded-full text-[8px] ring-2"
                />
              ))}
            </span>
          ) : (
            <MessageSquare />
          )}
          {count} {count === 1 ? "reply" : "replies"}
          {open ? <ChevronUp /> : <ChevronDown />}
        </Button>
        {children}
      </div>
      {open && (
        // Fills the frame's bottom edge to edge, so the replies read as sliding out from under the root.
        <div className="bg-card col-span-full -mx-3 flex max-h-[50vh] flex-col overflow-y-auto rounded-xl px-3 pt-6 pb-3">
          {earlier && (
            // Styled like the toggle above, as it extends the same list.
            <Button
              variant="secondary"
              size="xs"
              // Indented past the avatar column, in line with the replies toggle.
              className="mb-2 ml-10.5 self-start rounded-full"
              onClick={() => send({ type: "older", id: root.id })}
            >
              {/* The count misses live replies, so it can run out before the replies do. */}
              {count > replies.length && `${count - replies.length} `}earlier{" "}
              {count - replies.length === 1 ? "reply" : "replies"}
              <ChevronUp />
            </Button>
          )}
          <ol aria-label={`Replies to ${root.user}`} className="flex flex-col">
            {replies.map((m, index) => (
              <MessageItem
                key={m.id}
                message={m}
                grouped={continues(replies[index - 1], m)}
                expanded={expanded[m.id]}
                onExpand={(value) => setExpanded({ ...expanded, [m.id]: value })}
              />
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function AgentToggle({
  user,
  count,
  open,
  pending,
  onClick,
}: {
  user: string;
  count: number;
  open: boolean;
  pending: boolean;
  onClick: () => void;
}) {
  const asked = count > 0;
  return (
    <Button
      variant="ghost"
      size="xs"
      aria-expanded={open}
      aria-label={
        asked ? `Agent conversation on ${user}'s message` : `Ask agent about ${user}'s message`
      }
      // Hover-only until there is something to expand or collapse.
      className={cn(
        "ml-1.5",
        !open && !asked && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
      )}
      onClick={onClick}
    >
      <Bot className={cn(pending && "animate-pulse")} />
      {asked && count}
      {(open || asked) && (open ? <ChevronUp /> : <ChevronDown />)}
    </Button>
  );
}

function Reactions({ message: m, className }: { message: Message; className?: string }) {
  // Most used first; the sort is stable, so ties keep the order they were first used in.
  const ranked = Object.entries(m.reactions ?? {}).sort(([, a], [, b]) => b.length - a.length);
  if (ranked.length === 0) return null;
  const emoji = (name: string) => <MarkdownPreview text={`:${name}:`} emojis={m.emojis} />;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <BubbleReactions
          aria-label="Reactions"
          tabIndex={0}
          align="start"
          // A ghost bubble has no edge to float over, so the pill sits in flow below the text, unstacked, so a
          // scrolled reply's pill passes under the replies toggle.
          className={cn("static z-auto translate-y-0 text-xs", className)}
        >
          {ranked.slice(0, 3).map(([name, users]) => (
            <span key={name} className="inline-flex items-center gap-1">
              {emoji(name)} {users.length}
            </span>
          ))}
          {ranked.length > 3 && <span>…</span>}
        </BubbleReactions>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="text-left">
        <ul>
          {ranked.slice(0, 10).map(([name, users]) => (
            <li key={name}>
              {emoji(name)} {users.join(", ")}
            </li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

function AgentPanel({
  user,
  conversation,
  pending,
  autoFocus,
  onAsk,
  onClose,
}: {
  user: string;
  conversation: readonly Ask[];
  pending: boolean;
  autoFocus: boolean;
  onAsk: (text: string) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="region"
      aria-label={`Agent on ${user}'s message`}
      aria-busy={pending}
      className="bg-muted/50 mt-2 flex flex-col gap-3 rounded-lg border p-3 text-sm"
    >
      {conversation.map((ask, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- append-only, never reordered
        <div key={i} className="flex flex-col gap-1">
          <p className="text-muted-foreground whitespace-pre-wrap">{ask.question}</p>
          {ask.answer !== undefined && <Markdown text={ask.answer} />}
          {ask.error && <p className="text-destructive">{ask.error}</p>}
        </div>
      ))}
      {pending && <p className="text-muted-foreground animate-pulse">Agent is working…</p>}
      <Textarea
        autoFocus={autoFocus}
        rows={1}
        aria-label="Ask agent"
        placeholder={
          conversation.length > 0
            ? "Ask a follow-up…"
            : "Ask the agent… (Enter to send, Esc to close)"
        }
        disabled={pending}
        className="min-h-0 resize-none"
        onKeyDown={(e) => (e.key === "Escape" ? onClose() : sendOnEnter(e, onAsk))}
      />
    </div>
  );
}

/** Enter sends and clears the box; Shift+Enter keeps the newline. */
function sendOnEnter(e: KeyboardEvent<HTMLTextAreaElement>, send: (text: string) => void) {
  if (e.key !== "Enter" || e.shiftKey) return;
  e.preventDefault();
  send(e.currentTarget.value);
  e.currentTarget.value = "";
}
