import { hasProvider } from "@domain/settings";
import type { Ask, CustomStatus, Message } from "@domain/thread";
import { standardEmoji } from "@shared/emoji";
import { Bot, ChevronDown, ChevronRight, ChevronUp, MessageSquare, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { AppActor, isPending } from "@view/app-machine";
import { Badge } from "@view/components/ui/badge";
import { Bubble, BubbleReactions } from "@view/components/ui/bubble";
import { Button } from "@view/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@view/components/ui/dialog";
import { SheetTrigger } from "@view/components/ui/sheet";
import { Textarea } from "@view/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@view/components/ui/tooltip";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";
import { bubbleReactions, formatTime, isLong } from "./format";
import { CustomStatusEmoji, Markdown, MarkdownPreview } from "./Markdown";
import { MeetingLink } from "./Meeting";
import { BotMenu } from "./BotMenu";
import { AddReactionButton, DownloadButton, MessageActions, usePostAction } from "./MessageActions";
import { QuickLook } from "./QuickLook";

function AuthorStatus({ status }: { status: CustomStatus }) {
  const { until } = status;
  const [expired, setExpired] = useState(() => !!until && until <= Date.now());
  useEffect(() => {
    if (!until || expired) return;
    let timer: number;
    function check() {
      const remaining = until! - Date.now();
      if (remaining <= 0) setExpired(true);
      else timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647));
    }
    check();
    return () => window.clearTimeout(timer);
  }, [until, expired]);
  if (expired) return null;
  return (
    <span className="max-w-32 truncate" title={status.text || status.emoji}>
      {status.emoji ? <CustomStatusEmoji {...status} /> : status.text}
    </span>
  );
}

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
}: MessageItemProps & { replyCount?: number }) {
  const available = AppActor.useSelector((s) => hasProvider(s.context.settings)) && !!onExpand;
  const replies = replyCount !== undefined;
  const count = replyCount ?? 0;
  // Only this message's agent conversation, so asks elsewhere don't re-render it.
  const conversation = AppActor.useSelector((s) => s.context.asks[m.id]) ?? [];
  const status = AppActor.useSelector(({ context: { me } }) =>
    me?.username === m.username ? me.customStatus : m.customStatus,
  );
  const { send } = AppActor.useActorRef();
  const pending = isPending(conversation);
  const asked = conversation.length > 0;
  // Open by default once the agent has been asked, until the user collapses it.
  const open = available && (expanded ?? asked);
  const long = isLong(m.text);
  const [full, setFull] = useState(false);
  const agentTrigger = useRef<HTMLButtonElement>(null);
  const action = usePostAction();
  const scrollFiles = (m.files?.filter((file) => file.src !== undefined).length ?? 0) > 1;
  const canStartThread = !!replies && !count;
  const joinedActions = grouped && onEdit && (
    <MessageActions
      message={m}
      action={action}
      onEdit={onEdit}
      canStartThread={canStartThread}
      joined={{
        trigger: agentTrigger,
        agentOpen: open,
        agentCount: available ? conversation.length : 0,
        onToggleAgent: available ? () => onExpand(!open) : undefined,
      }}
    />
  );

  return (
    <li
      data-message-id={m.id}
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
            <button type="button" tabIndex={-1} className="self-start">
              <Avatar name={m.user} src={m.avatar} className="mt-0.5 size-8 rounded-md text-xs" />
            </button>
          </QuickLook>
        )}
        <div>
          {!grouped ? (
            <div className="text-muted-foreground flex min-h-6 items-center gap-1.5 text-xs">
              {!m.username ? (
                <span className="text-foreground text-sm font-semibold wrap-anywhere">
                  {m.user}
                </span>
              ) : (
                <QuickLook handle={m.username}>
                  <button
                    type="button"
                    className="text-foreground text-sm font-semibold hover:underline"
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
                {formatTime(m.at)}
                {m.edited && " (edited)"}
                {m.ephemeral && " · Only visible to you"}
              </span>
              {onEdit && (
                <MessageActions
                  canStartThread={canStartThread}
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
          {m.priority && (
            <Badge
              variant={m.priority === "urgent" ? "destructive" : "secondary"}
              className="capitalize"
            >
              {m.priority}
            </Badge>
          )}
          <Bubble variant="ghost" className="w-full gap-0">
            <div
              className={cn(
                long &&
                  !full &&
                  "max-h-60 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]",
              )}
            >
              <Markdown text={m.text} emojis={m.emojis} quotes={m.quotes} channelId={m.channelId} />
            </div>
            {m.meeting && (
              <div className="mt-1">
                <MeetingLink meeting={m.meeting} />
              </div>
            )}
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
            <MessageAttachments message={m} action={action} />
            {m.files && m.files.length > 0 && (
              <div
                role={scrollFiles ? "group" : undefined}
                aria-label={scrollFiles ? "Image previews" : undefined}
                tabIndex={scrollFiles ? 0 : undefined}
                className={cn(
                  "mt-2 flex items-start gap-2",
                  scrollFiles
                    ? "-ms-15.5 -me-5 overflow-x-auto ps-15.5 pe-5 pb-1 *:shrink-0"
                    : "flex-wrap",
                )}
              >
                {m.files.map((file) =>
                  file.src === undefined ? (
                    <DownloadButton key={file.id} file={file} />
                  ) : (
                    <ImagePreview key={file.id} id={file.id} name={file.name} src={file.src} />
                  ),
                )}
              </div>
            )}
            {!replies && <Reactions message={m} action={action} className="mt-1.5" />}
            {action.error && (
              <p role="alert" className="text-destructive text-xs">
                {action.error}
              </p>
            )}
          </Bubble>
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
      {replies && (count > 0 || Object.keys(m.reactions ?? {}).length > 0) && (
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
      )}
    </li>
  );
}

/** An attached image under its name, which folds it away; the image opens full size. */
function ImagePreview({ id, name, src }: { id: string; name: string; src: string }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="flex max-w-full flex-col items-start gap-1">
      <div className="flex max-w-full items-center gap-1">
        <Button
          variant="ghost"
          size="xs"
          aria-expanded={open}
          className="text-muted-foreground min-w-0 shrink"
          onClick={() => setOpen(!open)}
          title={name}
        >
          {open ? <ChevronDown /> : <ChevronRight />}
          <span className="truncate">{name}</span>
        </Button>
        <DownloadButton file={{ id, name }} iconOnly />
      </div>
      {open && (
        <Dialog>
          <DialogTrigger
            aria-label={`View ${name}`}
            className="max-w-full cursor-zoom-in overflow-hidden rounded-md border"
          >
            <img src={src} alt={name} className="max-h-72 max-w-full object-contain" />
          </DialogTrigger>
          {/* Just the picture; its close button floats above its corner, off the image. */}
          <DialogContent
            showCloseButton={false}
            className="w-max max-w-[95vw] border-0 bg-transparent p-0 shadow-none sm:max-w-[95vw]"
          >
            <DialogTitle className="sr-only">{name}</DialogTitle>
            <img src={src} alt={name} className="max-h-[calc(100vh-6rem)] max-w-full rounded-md" />
            <DialogClose asChild>
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label="Close"
                className="absolute -top-10 right-0 rounded-full"
              >
                <X />
              </Button>
            </DialogClose>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function AgentToggle({
  trigger,
  user,
  count,
  open,
  pending,
  onClick,
}: {
  trigger: Ref<HTMLButtonElement>;
  user: string;
  count: number;
  open: boolean;
  pending: boolean;
  onClick: () => void;
}) {
  const asked = count > 0;
  return (
    <Button
      ref={trigger}
      variant="ghost"
      size="xs"
      aria-expanded={open}
      aria-label={
        asked ? `Agent conversation on ${user}'s message` : `Ask agent about ${user}'s message`
      }
      // Hover-only until there is something to expand or collapse.
      className={cn(
        !open &&
          !asked &&
          "opacity-0 group-hover/message:opacity-100 group-has-focus-visible/message:opacity-100 [@media(hover:none)]:opacity-100",
      )}
      onClick={onClick}
    >
      <Bot className={cn(pending && "animate-pulse")} />
      {asked && count}
      {(open || asked) && (open ? <ChevronUp /> : <ChevronDown />)}
    </Button>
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
        className="max-w-[min(24rem,var(--radix-tooltip-content-available-width))] text-left wrap-anywhere"
      >
        <ul>
          {ranked.slice(0, 10).map(([name, users]) => {
            const shown = users.slice(0, 3);
            const remaining = users.length - shown.length;
            return (
              <li key={name}>
                {emoji(name)} {shown.join(", ")}
                {remaining > 0 && ` +${remaining} more`}
              </li>
            );
          })}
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
      data-slot="agent-panel"
      onKeyDown={(event) => {
        if (
          event.key !== "Escape" ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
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
      <div className="flex items-start gap-2">
        <Textarea
          autoFocus={autoFocus && !pending}
          rows={1}
          aria-label="Ask agent"
          placeholder={
            conversation.length > 0
              ? "Ask a follow-up…"
              : "Ask the agent… (Enter to send, Esc to close)"
          }
          disabled={pending}
          className="min-h-0 min-w-0 flex-1 resize-none"
          onKeyDown={(e) => sendOnEnter(e, onAsk)}
        />
        <Button
          autoFocus={autoFocus && pending}
          variant="ghost"
          size="icon-sm"
          aria-label="Close agent panel"
          onClick={onClose}
        >
          <X />
        </Button>
      </div>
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
