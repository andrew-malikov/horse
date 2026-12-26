import { showContextMenu, type MenuEntry } from "@view/components/ui/context-menu";
import { hasProvider } from "@domain/settings";
import type { Message } from "@domain/thread";
import { standardEmoji } from "@shared/emoji";
import { MessageSquare } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { AppActor, isPending } from "@view/app-machine";
import { Badge } from "@view/components/ui/badge";
import { Bubble, BubbleReactions } from "@view/components/ui/bubble";
import { Button } from "@view/components/ui/button";
import { FilePreview } from "../attachments/FilePreview";
import { SheetTrigger } from "@view/components/ui/sheet";
import { AgentPanel, AgentToggle } from "../agent/AgentPanel";
import { Tooltip, TooltipContent, TooltipTrigger } from "@view/components/ui/tooltip";
import { cn } from "@view/lib/tw";

import { useConversationServices } from "@view/backend";
import { Avatar, StatusDot } from "./Avatar";
import { bubbleReactions, formatTime, messageBodyLimit } from "./format";
import { AuthorStatus } from "./AuthorStatus";
import { Markdown, MarkdownPreview } from "./Markdown";
import { MeetingLink } from "../meetings/Meeting";
import { BotMenu } from "../bot/BotMenu";
import { AddReactionButton, MessageActions, usePostAction } from "./MessageActions";
import { QuickLook } from "./QuickLook";

export type MessageItemProps = {
  message: Message;
  /** Continues the previous message without repeating its avatar or name. */
  grouped: boolean;
  inImageRow?: boolean;
  className?: string;
  /** Set only once the user opened or closed the agent box by hand. */
  expanded?: boolean;
  onExpand?: (value: boolean) => void;
  onEdit?: () => void;
};

export function MessageItem({
  message: m,
  grouped,
  inImageRow,
  className,
  expanded,
  onExpand,
  onEdit,
  replyCount,
  onReply,
}: MessageItemProps & { replyCount?: number; onReply?: () => void }) {
  const available = AppActor.useSelector((s) => hasProvider(s.context.settings)) && !!onExpand;
  const author = !grouped && !m.bot && m.username ? m.authorId : undefined;
  const { watchAuthor } = useConversationServices();
  useEffect(() => (author ? watchAuthor(author) : undefined), [author, watchAuthor]);
  const presence = AppActor.useSelector((s) => (author ? s.context.presence[author] : undefined));
  const availability = presence === "dnd" ? "Do not disturb" : presence;
  const replies = replyCount !== undefined;
  const count = replyCount ?? 0;
  // Only this message's agent conversation, so asks elsewhere don't re-render it.
  const conversation = AppActor.useSelector((s) => s.context.asks[m.id]) ?? [];
  const { send } = AppActor.useActorRef();
  const pending = isPending(conversation);
  const asked = conversation.length > 0;
  // Open by default once the agent has been asked, until the user collapses it.
  const open = available && (expanded ?? asked);
  const agentTrigger = useRef<HTMLButtonElement>(null);
  const action = usePostAction();
  const contextMenu = useRef<MenuEntry[]>([]);
  const agent = {
    agentOpen: open,
    agentCount: available ? conversation.length : 0,
    onToggleAgent: available ? () => onExpand(!open) : undefined,
  };
  const joinedActions = grouped && onEdit && (
    <MessageActions
      message={m}
      action={action}
      onEdit={onEdit}
      onReply={onReply}
      joined={agentTrigger}
      agent={agent}
      contextMenu={contextMenu}
    />
  );

  return (
    <li
      data-message-id={m.id}
      onContextMenu={
        onEdit ? (event) => showContextMenu(event, contextMenu.current ?? []) : undefined
      }
      tabIndex={-1}
      className={cn(
        "relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2.5",
        inImageRow && "w-max max-w-full shrink-0",
        inImageRow && grouped && "grid-cols-[0_minmax(0,1fr)] gap-x-0",
        className,
      )}
    >
      <div className="group/message relative col-span-full grid grid-cols-subgrid">
        {grouped ? (
          <div className="justify-self-center">{!inImageRow && joinedActions}</div>
        ) : !m.username ? (
          <Avatar name={m.user} src={m.avatar} className="mt-0.5 size-8 rounded-md text-xs" />
        ) : (
          <QuickLook handle={m.username}>
            {/* The name next to it opens the same card for keyboard and screen reader users. */}
            <button
              type="button"
              aria-label={`Show user card for ${m.user}`}
              tabIndex={-1}
              title={availability}
              className="group/portrait relative self-start"
            >
              <Avatar name={m.user} src={m.avatar} className="mt-0.5 size-8 rounded-md text-xs" />
              {presence && (
                <StatusDot
                  status={presence}
                  className={cn(
                    "ring-background absolute -right-px -bottom-px size-1.5 ring-[1.5px]",
                    "group-hover/portrait:opacity-100 group-has-[[data-author]:focus-visible]/message:opacity-100",
                    "motion-safe:transition-[scale,opacity] motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.2,1.8,0.4,1)]",
                    "motion-safe:group-hover/portrait:scale-125 motion-safe:group-has-[[data-author]:focus-visible]/message:scale-125",
                    presence === "offline" ? "border opacity-0" : "opacity-60",
                  )}
                />
              )}
            </button>
          </QuickLook>
        )}
        <div>
          {!grouped ? (
            <div className="text-muted-foreground flex min-h-6 items-center text-xs">
              <MessageAuthor message={m} availability={availability} />
              {onEdit && (
                <MessageActions
                  agent={agent}
                  contextMenu={contextMenu}
                  onReply={onReply}
                  message={m}
                  action={action}
                  onEdit={onEdit}
                />
              )}
              {available && (
                <AgentToggle
                  trigger={agentTrigger}
                  user={m.user}
                  count={conversation.length}
                  open={open}
                  pending={pending}
                  onClick={() => onExpand(!open)}
                />
              )}
            </div>
          ) : (
            inImageRow && <div className="flex min-h-6 justify-end">{joinedActions}</div>
          )}
          <MessageContent message={m} action={action} showReactions={!replies} />
          {open && (
            <AgentPanel
              user={m.user}
              conversation={conversation}
              pending={pending}
              autoFocus={expanded === true}
              onAsk={(text) => send({ type: "ask", messageId: m.id, text })}
              onClose={() => {
                onExpand?.(false);
                agentTrigger.current?.focus();
              }}
            />
          )}
        </div>
      </div>
      {replies && <ThreadSummary message={m} count={count} action={action} />}
    </li>
  );
}

function MessageAuthor({ message: m, availability }: { message: Message; availability?: string }) {
  const status = AppActor.useSelector(({ context: { me } }) =>
    me?.username === m.username ? me.customStatus : m.customStatus,
  );
  return (
    <div className="mr-1.5 flex min-w-0 flex-wrap items-center gap-x-1.5">
      {!m.username ? (
        <span
          title={m.user}
          className="text-foreground max-w-[32ch] truncate text-sm font-semibold"
        >
          {m.user}
        </span>
      ) : (
        <QuickLook handle={m.username}>
          <button
            type="button"
            data-author=""
            aria-label={availability ? `${m.user}, ${availability}` : undefined}
            title={m.user}
            className="text-foreground max-w-[32ch] truncate text-left text-sm font-semibold hover:underline"
          >
            {m.user}
          </button>
        </QuickLook>
      )}
      {status && <AuthorStatus key={status.until} status={status} />}
      {m.bot && (
        <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
          Bot
        </Badge>
      )}
      <span>
        <time dateTime={new Date(m.at).toISOString()}>{formatTime(m.at)}</time>
        {m.edited && " (edited)"}
        {m.ephemeral && " · Only visible to you"}
      </span>
    </div>
  );
}

type PostProps = { message: Message; action: ReturnType<typeof usePostAction> };

function MessageContent({
  message: m,
  action,
  showReactions,
}: PostProps & { showReactions: boolean }) {
  const scrollFiles = (m.files?.filter((file) => file.src !== undefined).length ?? 0) > 1;
  return (
    <>
      {" "}
      {m.priority && (
        <Badge
          variant={m.priority === "urgent" ? "destructive" : "secondary"}
          className="capitalize"
        >
          {m.priority}
        </Badge>
      )}
      <Bubble variant="ghost" className="w-full gap-0">
        <MessageBody>
          <Markdown text={m.text} emojis={m.emojis} quotes={m.quotes} channelId={m.channelId} />
          {m.meeting && (
            <div className="mt-1">
              <MeetingLink meeting={m.meeting} />
            </div>
          )}
          <MessageAttachments message={m} action={action} />
          {m.files && m.files.length > 0 && (
            <div
              role={scrollFiles ? "group" : undefined}
              aria-label={
                scrollFiles
                  ? m.files.some((file) => file.kind === "text" || file.kind === "video")
                    ? "File previews"
                    : "Image previews"
                  : undefined
              }
              tabIndex={scrollFiles ? 0 : undefined}
              className={cn(
                "mt-2 flex items-start gap-2",
                scrollFiles
                  ? "message-files scroll-fade-x overflow-x-auto pb-1 *:shrink-0"
                  : "flex-wrap",
              )}
            >
              {m.files.map((file) => (
                <FilePreview key={file.id} file={file} />
              ))}
            </div>
          )}
        </MessageBody>
        {showReactions && <Reactions message={m} action={action} className="mt-1.5" />}
        {action.error && (
          <p role="alert" className="text-destructive text-xs">
            {action.error}
          </p>
        )}
      </Bubble>
    </>
  );
}

function ThreadSummary({ message: m, count, action }: PostProps & { count: number }) {
  if (!(count > 0 || Object.keys(m.reactions ?? {}).length > 0)) return null;
  return (
    <div className="col-start-2 mt-1.5 flex items-center gap-2">
      {count > 0 && (
        <SheetTrigger asChild>
          <Button variant="secondary" size="xs" className="rounded-full">
            {m.participants?.length ? (
              <span aria-hidden="true" className="flex -space-x-1.5">
                {m.participants.slice(0, 3).map((p) => (
                  <Avatar
                    key={p.name}
                    name={p.name}
                    src={p.avatar}
                    className="ring-secondary size-4 rounded-full text-[8px] ring-2"
                  />
                ))}
              </span>
            ) : (
              <MessageSquare aria-hidden="true" />
            )}
            {`${count} ${count === 1 ? "reply" : "replies"}`}
          </Button>
        </SheetTrigger>
      )}
      <Reactions message={m} action={action} />
    </div>
  );
}

function MessageBody({ children }: { children: ReactNode }) {
  const [long, setLong] = useState(false);
  const [full, setFull] = useState(false);
  // Observe the unclipped content so wrapping and late previews can both
  // add and remove the disclosure without measuring every row on scroll.
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    // Include the disclosure in the virtualizer's first measurement.
    if (element.offsetHeight > messageBodyLimit) setLong(true);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setLong(entry.contentRect.height > messageBodyLimit);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div
        style={{ maxHeight: full ? undefined : messageBodyLimit }}
        className={cn(
          "overflow-y-clip",
          long && !full && "[mask-image:linear-gradient(to_bottom,black_80%,transparent)]",
        )}
        onFocus={(event) => {
          if (
            long &&
            event.target.getBoundingClientRect().bottom >
              event.currentTarget.getBoundingClientRect().bottom
          )
            setFull(true);
        }}
      >
        <div ref={measure} className="message-body flex flex-col">
          {children}
        </div>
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
    </>
  );
}

// Button names are plain text. Markdown would turn a “>” navigation button into an empty quote.
function actionLabel(label: string, emojis: Message["emojis"]) {
  const parts: ReactNode[] = [];
  let offset = 0;
  for (const match of label.matchAll(/:([\w+-]+):/g)) {
    const name = match[1]!;
    const src = emojis && Object.hasOwn(emojis, name) && emojis[name];
    parts.push(
      label.slice(offset, match.index),
      src ? (
        <img
          key={match.index}
          className="inline h-[1.25em] align-text-bottom"
          src={src}
          alt={match[0]}
        />
      ) : (
        (standardEmoji(name) ?? match[0])
      ),
    );
    offset = match.index + match[0].length;
  }
  parts.push(label.slice(offset));
  return parts;
}

function MessageAttachments({
  message: m,
  action,
}: {
  message: Message;
  action: ReturnType<typeof usePostAction>;
}) {
  if (!m.attachments?.length) return null;
  const hasContent = m.attachments.some(({ text }) => text.trim());
  return (
    <div
      className={cn(
        "mt-2 w-fit max-w-full min-w-0",
        hasContent && "bg-card rounded-xl border px-3 py-2",
      )}
    >
      {m.attachments.map(({ text, actions }, i) => (
        <div
          // oxlint-disable-next-line no-array-index-key -- a post's attachments never reorder
          key={i}
          className={cn("py-1", text && "border-t py-3 first:border-0 first:pt-1 last:pb-1")}
        >
          {text && (
            <Markdown
              text={text}
              emojis={m.emojis}
              quotes={m.quotes}
              channelId={m.channelId}
              compactQuotes={!!actions?.length}
            />
          )}
          {!!actions?.length && (
            <div className={cn("flex flex-wrap gap-1.5", text && "mt-2")}>
              {actions.map(
                ({ id, name, style, tooltip, disabled, cookie, options, defaultOption, source }) =>
                  options || source ? (
                    <BotMenu
                      key={id}
                      label={name}
                      title={tooltip}
                      disabled={disabled || action.pending}
                      options={options}
                      source={source}
                      initial={defaultOption}
                      choose={(selectedOption) =>
                        action.run({
                          type: "button",
                          id: m.id,
                          actionId: id,
                          cookie,
                          selectedOption,
                        })
                      }
                    />
                  ) : (
                    <Button
                      key={id}
                      size="sm"
                      variant={
                        style === "danger"
                          ? "destructive"
                          : style === "primary"
                            ? "default"
                            : "outline"
                      }
                      className="h-auto min-h-8 max-w-full py-1.5 text-left text-xs whitespace-normal wrap-anywhere"
                      title={tooltip}
                      disabled={disabled || action.pending}
                      onClick={() => action.run({ type: "button", id: m.id, actionId: id, cookie })}
                    >
                      <span className="min-w-0">{actionLabel(name, m.emojis)}</span>
                    </Button>
                  ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Reactions({
  message: m,
  action,
  className,
}: {
  message: Message;
  action: ReturnType<typeof usePostAction>;
  className?: string;
}) {
  const mine = new Set(m.myReactions);
  const { shown: ranked, hidden } = bubbleReactions(m.reactions, mine);
  if (ranked.length === 0) return null;
  const emoji = (name: string) => <MarkdownPreview text={`:${name}:`} emojis={m.emojis} />;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <BubbleReactions
          aria-label="Reactions"
          role="group"
          align="start"
          // A ghost bubble has no edge to float over, so the pill sits in flow below the text, unstacked, so a
          // scrolled reply's pill passes under the replies toggle.
          className={cn(
            "static z-auto max-w-full translate-y-0 flex-wrap justify-start text-xs",
            className,
          )}
        >
          {ranked.map(([name, users]) => (
            <Button
              key={name}
              variant="ghost"
              size="xs"
              className="min-w-6 rounded-full px-1 aria-pressed:bg-blue-500/20 aria-pressed:ring-1 aria-pressed:ring-blue-500/70 aria-pressed:hover:bg-blue-500/30"
              aria-label={`:${name}:, ${users.length} ${users.length === 1 ? "person" : "people"}`}
              aria-pressed={mine.has(name)}
              disabled={action.pending}
              onClick={() =>
                void action.run({
                  id: m.id,
                  type: "react",
                  emoji: name,
                  active: !mine.has(name),
                })
              }
            >
              {emoji(name)}
            </Button>
          ))}
          {hidden > 0 && <span className="px-1 text-muted-foreground">+{hidden}</span>}
          <AddReactionButton message={m} action={action} />
        </BubbleReactions>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="start"
        className="max-w-(--radix-tooltip-content-available-width) text-left whitespace-nowrap"
      >
        <ul>
          {ranked.slice(0, 10).map(([name, users]) => {
            const shown = users.slice(0, 3);
            const remaining = users.length - shown.length;
            return (
              <li key={name} className="flex items-center gap-1">
                <span className="truncate">
                  {emoji(name)} {shown.join(", ")}
                </span>
                {remaining > 0 && <span>{` +${remaining} more`}</span>}
              </li>
            );
          })}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}
