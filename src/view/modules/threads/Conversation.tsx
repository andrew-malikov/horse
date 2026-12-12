import type { Ask, ChatDestination, CustomStatus, Message } from "@domain/thread";
import { standardEmoji } from "@shared/emoji";
import { Bot, ChevronDown, ChevronRight, ChevronUp, MessageSquare, X } from "lucide-react";
import {
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { AppActor, isPending } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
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
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@view/components/ui/sheet";
import { Textarea } from "@view/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@view/components/ui/tooltip";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";
import { Composer, EditComposer, type MessageEdit } from "./Composer";
import { formatTime, isLong, messageRows } from "./format";
import { CustomStatusEmoji, Markdown, MarkdownPreview } from "./Markdown";
import { MeetingLink, MeetingSource, PendingMeetings } from "./Meeting";
import { BotPrompt } from "./BotDialogs";
import { BotMenu } from "./BotMenu";
import { AddReactionButton, DownloadButton, MessageActions, usePostAction } from "./MessageActions";
import { QuickLook } from "./QuickLook";
import { useHistoryScroller, useReadingPosition } from "./useHistoryScroller";

/** A thread's or a direct message channel's messages, by its id, with the box to reply in. */
export function Conversation({
  id,
  name,
  link,
  rootText,
}: {
  id: string;
  name: string;
  link: ChatDestination | null;
  rootText?: string | null;
}) {
  // Undefined while they load.
  const messages = AppActor.useSelector((s) => s.context.messages[id]);
  const root =
    rootText === undefined
      ? undefined
      : (messages?.find((message) => message.id === id) ?? { text: rootText ?? "" });
  // Agent boxes the user opened or closed by hand; conversations themselves live in the machine.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pane, setPane] = useState<HTMLElement | null>(null);
  const [thread, setThread] = useState<{
    conversationId: string;
    rootId: string;
    link: ChatDestination | null;
  } | null>(null);
  const { edit, onEdit, scroller } = useMessageEdit(id, messages);
  const historyRef = useHistoryScroller(id, scroller);
  const openRoot =
    thread?.conversationId === id &&
    thread.link === link &&
    messages?.some((m) => m.id === thread.rootId)
      ? thread.rootId
      : undefined;
  if (thread && !openRoot) setThread(null);
  useReadingPosition(id, link, messages, scroller);

  return (
    <section
      ref={setPane}
      aria-label={name}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col"
    >
      {/* Reversed scroller starts at, and stays pinned to, the newest message; it pads by the
          composer's height so messages slide under the composer yet the last one stays reachable. */}
      <div
        key={id}
        ref={historyRef}
        className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto pb-(--composer) scroll-pb-(--composer)"
        inert={!!openRoot}
      >
        <MessageList
          id={id}
          messages={messages}
          channel={name}
          root={root}
          className="px-5 py-4"
          expanded={expanded}
          onExpand={(messageId, value) => setExpanded({ ...expanded, [messageId]: value })}
          onEdit={onEdit}
          replies={(m) =>
            pane && root === undefined
              ? {
                  pane,
                  open: openRoot === m.id,
                  onOpen: (open) =>
                    setThread(open ? { conversationId: id, rootId: m.id, link } : null),
                }
              : undefined
          }
        />
      </div>
      {/* Outside the scroller: the mention menu closes when its caret sits in a scrolling box. */}
      <div
        className={cn("absolute inset-x-0 bottom-0", openRoot && "invisible")}
        inert={!!openRoot}
        aria-hidden={!!openRoot}
        ref={padComposer}
      >
        <ReplyComposer
          key={id}
          id={id}
          edit={edit}
          active={!openRoot}
          destination={root ? `Thread in ${name} · ${root.text || "Original message"}` : name}
        />
      </div>
      {openRoot && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 bg-black/30" />
      )}
    </section>
  );
}

function useMessageEdit(
  conversationId: string | undefined,
  messages: readonly Message[] | undefined,
) {
  const scroller = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<{ conversationId: string; message: Message }>();
  const active =
    target &&
    target.conversationId === conversationId &&
    (!messages || messages.some((message) => message.id === target.message.id));
  if (target && !active) setTarget(undefined);
  const edit: MessageEdit | undefined = active
    ? {
        message: target.message,
        onJump: () =>
          scroller.current
            ?.querySelector(`[data-message-id="${CSS.escape(target.message.id)}"]`)
            ?.scrollIntoView({ block: "center", inline: "nearest" }),
        onClose: () => setTarget((current) => (current === target ? undefined : current)),
      }
    : undefined;
  return {
    scroller,
    edit,
    onEdit: (message: Message) => {
      if (conversationId) {
        setTarget((current) =>
          current?.conversationId === conversationId && current.message.id === message.id
            ? current
            : { conversationId, message },
        );
      }
    },
  };
}

function ReplyComposer({
  id,
  destination,
  inThread = false,
  active = true,
  edit,
}: {
  id: string;
  destination: string;
  inThread?: boolean;
  active?: boolean;
  edit?: MessageEdit;
}) {
  const prompt = useContext(BotPrompt);
  const activePrompt = active && prompt;
  const replyHidden = !!edit || !!activePrompt;
  const { users } = useConversationServices();
  const findUsers = useCallback((term: string) => users(term, id), [users, id]);
  const ready = AppActor.useSelector((s) => s.matches("ready"));
  const canSchedule = AppActor.useSelector((s) => s.context.canSchedule);
  const calendarOpen = AppActor.useSelector((s) => s.context.page?.kind === "calendar");
  const actor = AppActor.useActorRef();
  const label = inThread ? "Reply in thread" : "Reply";
  const reply = useRef<HTMLDivElement>(null);
  const wasHidden = useRef(false);
  useLayoutEffect(() => {
    if (wasHidden.current && !replyHidden) {
      reply.current
        ?.querySelector<HTMLElement>('[contenteditable="true"]')
        ?.focus({ preventScroll: true });
    }
    wasHidden.current = replyHidden;
  }, [replyHidden]);
  return (
    <>
      {activePrompt}
      {active && !activePrompt && !calendarOpen && <PendingMeetings />}
      <div ref={reply} className={replyHidden ? "hidden" : "contents"}>
        <Composer
          id={id}
          label={label}
          destination={destination}
          placeholder={`${label}… @ to mention`}
          disabled={!ready}
          showMeeting={active && !replyHidden}
          canSchedule={canSchedule}
          users={findUsers}
          onSend={(text, files, scheduledAt, onSent) => {
            const event = {
              type: "reply",
              threadId: id,
              text,
              files,
              scheduledAt,
              onSent,
            } as const;
            if (!actor.getSnapshot().can(event)) return false;
            actor.send(event);
            return true;
          }}
        />
      </div>
      {edit && (
        <div className={activePrompt ? "hidden" : "contents"}>
          <EditComposer
            key={edit.message.id}
            edit={edit}
            disabled={!ready}
            users={findUsers}
            showMeeting={active && !activePrompt}
          />
        </div>
      )}
    </>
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

type ReplyControls = { pane: HTMLElement; open: boolean; onOpen: (open: boolean) => void };
type RootPreview = Pick<Message, "text" | "emojis" | "attachments">;

function rootPreview(root: RootPreview) {
  const text = root.text.trim() || root.attachments?.find((card) => card.text.trim())?.text;
  return text ? <MarkdownPreview text={text} emojis={root.emojis} /> : undefined;
}

function MessageList({
  id,
  messages,
  channel,
  root,
  label,
  className,
  expanded,
  onExpand,
  onEdit,
  replies,
}: {
  id: string;
  messages: readonly Message[] | undefined;
  channel?: string;
  root?: RootPreview;
  label?: string;
  className?: string;
  expanded: Record<string, boolean>;
  onExpand: (id: string, value: boolean) => void;
  onEdit: (message: Message) => void;
  replies?: (message: Message) => ReplyControls | undefined;
}) {
  const viewed = AppActor.useSelector(({ context }) => {
    for (const list of Object.values(context.lists)) {
      const thread = list.threads.find((item) => item.id === id);
      if (thread) return thread.lastViewedAt;
    }
    return (
      context.threadDetails[id]?.lastViewedAt ??
      context.channels?.flatMap((category) => category.channels).find((item) => item.id === id)
        ?.lastViewedAt
    );
  });
  // Opening marks the conversation read. Keep the previous boundary for this visit.
  const [boundary, setBoundary] = useState<number | null>();
  if (boundary === undefined && viewed !== undefined && messages?.length)
    setBoundary(messages.at(-1)!.at > viewed ? viewed : null);
  const firstUnread = boundary == null ? undefined : messages?.find((m) => m.at > boundary)?.id;
  const list = useRef<HTMLOListElement>(null);
  const older = AppActor.useSelector((s) => s.context.older[id]);
  const { send } = AppActor.useActorRef();
  const seeking = useRef(false);
  const [dividerVisible, setDividerVisible] = useState(false);
  const watchDivider = useCallback((element: HTMLLIElement | null) => {
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) =>
      setDividerVisible(!!entry?.isIntersecting),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const jump = useCallback(() => {
    if (!firstUnread) return;
    seeking.current = older !== undefined && firstUnread === messages?.[0]?.id;
    if (seeking.current) {
      send({ type: "older", id });
      return;
    }
    const item = list.current?.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(firstUnread)}"]`,
    );
    item?.scrollIntoView({ block: "center", inline: "nearest" });
    item?.focus({ preventScroll: true });
  }, [firstUnread, older, messages, send, id]);
  useLayoutEffect(() => {
    if (seeking.current) jump();
  }, [jump]);
  return (
    <ol ref={list} aria-label={label} className={cn("flex flex-col", className)}>
      {messageRows(messages ?? [], firstUnread).map(({ posts, imageOnly, grouped }) => {
        const inImageRow = posts.length > 1;
        const spacing = grouped ? "mt-0.5" : "mt-3.5 first:mt-0";
        const items = posts.map((m, index) => {
          const item = (
            <MessageItem
              key={m.id}
              message={m}
              grouped={grouped || index > 0}
              inImageRow={inImageRow}
              className={imageOnly ? undefined : spacing}
              expanded={expanded[m.id]}
              onExpand={(value) => onExpand(m.id, value)}
              onEdit={() => onEdit(m)}
              replies={replies?.(m)}
            />
          );
          return channel ? (
            <MeetingSource key={m.id} channel={channel} preview={rootPreview(root ?? m)}>
              {item}
            </MeetingSource>
          ) : (
            item
          );
        });
        const row = !imageOnly ? (
          items[0]
        ) : (
          <li key={posts[0]!.id} className={spacing}>
            <ol
              aria-label={inImageRow ? "Image previews" : undefined}
              tabIndex={inImageRow ? 0 : undefined}
              className={cn(
                inImageRow && "-mx-5 flex items-start gap-2 overflow-x-auto pe-5 pb-1",
                inImageRow && (grouped ? "ps-15.5" : "ps-5"),
              )}
            >
              {items}
            </ol>
          </li>
        );
        return (
          <Fragment key={posts[0]!.id}>
            {posts[0]!.id === firstUnread && (
              <li
                ref={watchDivider}
                role="separator"
                aria-label="New messages"
                className="text-primary mt-3 flex items-center gap-3 text-xs font-medium first:mt-0 before:h-px before:flex-1 before:bg-current after:h-px after:flex-1 after:bg-current"
              >
                New messages
              </li>
            )}
            {row}
          </Fragment>
        );
      })}
      {firstUnread && !dividerVisible && (
        <li
          role="presentation"
          className="absolute right-5 bottom-[calc(var(--composer)+0.5rem)] z-10"
        >
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="rounded-full shadow"
            onClick={jump}
          >
            <ChevronUp />
            Jump to first unread
          </Button>
        </li>
      )}
    </ol>
  );
}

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

function MessageItem({
  message: m,
  grouped,
  inImageRow,
  className,
  expanded,
  onExpand,
  onEdit,
  replies,
}: {
  message: Message;
  /** Continues the previous message without repeating its avatar or name. */
  grouped: boolean;
  inImageRow?: boolean;
  className?: string;
  /** Set only once the user opened or closed the agent box by hand. */
  expanded: boolean | undefined;
  onExpand: (value: boolean) => void;
  onEdit: () => void;
  replies?: ReplyControls;
}) {
  // Only this message's agent conversation, so asks elsewhere don't re-render it.
  const conversation = AppActor.useSelector((s) => s.context.asks[m.id]) ?? [];
  const status = AppActor.useSelector(({ context: { me } }) =>
    me?.username === m.username ? me.customStatus : m.customStatus,
  );
  const { send } = AppActor.useActorRef();
  const pending = isPending(conversation);
  const asked = conversation.length > 0;
  // Open by default once the agent has been asked, until the user collapses it.
  const open = expanded ?? asked;
  const long = isLong(m.text);
  const [full, setFull] = useState(false);
  const agentTrigger = useRef<HTMLButtonElement>(null);
  const action = usePostAction();
  const scrollFiles = (m.files?.filter((file) => file.src !== undefined).length ?? 0) > 1;
  const count = AppActor.useSelector(({ context }) =>
    replies
      ? Math.max(
          m.replies ?? 0,
          context.messages[m.id]?.filter((post) => post.id !== m.id).length ?? 0,
        )
      : 0,
  );
  const canStartThread = !!replies && !count;
  const joinedActions = grouped && (
    <MessageActions
      message={m}
      action={action}
      onEdit={onEdit}
      canStartThread={canStartThread}
      joined={{
        trigger: agentTrigger,
        agentOpen: open,
        agentCount: conversation.length,
        onToggleAgent: () => onExpand(!open),
      }}
    />
  );

  const item = (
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
              <QuickLook handle={m.username}>
                <button
                  type="button"
                  className="text-foreground text-sm font-semibold hover:underline"
                >
                  {m.user}
                </button>
              </QuickLook>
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
              <MessageActions
                canStartThread={canStartThread}
                message={m}
                action={action}
                onEdit={onEdit}
              />
              <AgentToggle
                trigger={agentTrigger}
                user={m.user}
                count={conversation.length}
                open={open}
                pending={pending}
                onClick={() => onExpand(!open)}
              />
            </div>
          ) : (
            inImageRow && <div className="flex min-h-6 justify-end">{joinedActions}</div>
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
                onExpand(false);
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
  return replies ? (
    <Replies root={m} count={count} {...replies}>
      {item}
    </Replies>
  ) : (
    item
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

/** The reply button opens a sheet and loads the thread on demand. */
function Replies({
  root,
  count,
  pane,
  open,
  onOpen,
  children,
}: {
  root: Message;
  count: number;
  pane: HTMLElement;
  open: boolean;
  onOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  // The thread's messages, root post included, once loaded.
  const thread = AppActor.useSelector((s) => s.context.messages[root.id]);
  const earlier = AppActor.useSelector((s) => s.context.older[root.id] !== undefined);
  const focused = AppActor.useSelector((s) => s.context.focused);
  const fetching = AppActor.useSelector((s) => s.context.fetching[root.id] !== undefined);
  const unread = AppActor.useSelector((s) => {
    if (!open) return false;
    for (const list of Object.values(s.context.lists)) {
      const summary = list.threads.find((candidate) => candidate.id === root.id);
      if (summary) return summary.unread;
    }
    return undefined;
  });
  const { send } = AppActor.useActorRef();
  const { edit, onEdit, scroller } = useMessageEdit(open ? root.id : undefined, thread);
  const historyRef = useHistoryScroller(open ? root.id : undefined, scroller);
  useEffect(() => {
    if (open && thread && focused && !fetching && unread !== false)
      send({ type: "readThread", threadId: root.id });
  }, [open, thread, root.id, send, focused, fetching, unread]);
  // Agent boxes the user opened or closed by hand, as in the conversation.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const replies = thread?.filter((m) => m.id !== root.id) ?? [];
  return (
    <Sheet
      modal={false}
      open={open}
      onOpenChange={(next) => {
        if (next && !thread && !fetching) send({ type: "older", id: root.id });
        onOpen(next);
      }}
    >
      {children}
      {open && (
        <SheetContent
          container={pane}
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (
              event.isComposing ||
              (event.target instanceof Element &&
                event.target.closest(
                  '[data-slot="edit-composer"], [data-slot="bot-prompt"], [data-slot="agent-panel"], [data-slot="reply-composer"]:has([role="listbox"])',
                ))
            ) {
              event.preventDefault();
            }
          }}
          onFocusOutside={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => {
            if (!pane.contains(event.target as Node)) event.preventDefault();
          }}
          className="absolute max-h-[85%] gap-0 rounded-t-2xl border-0 bg-[color-mix(in_oklab,var(--background)_45%,var(--card))] shadow-[0_-12px_20px_-14px_#0007] data-[state=open]:duration-200 motion-reduce:animate-none"
        >
          <SheetHeader className="flex-row items-center justify-between px-5 py-2">
            <SheetTitle>Thread</SheetTitle>
            <SheetClose asChild>
              <Button variant="ghost" size="icon" aria-label="Close thread" className="size-11">
                <X />
              </Button>
            </SheetClose>
          </SheetHeader>
          <div
            ref={historyRef}
            className="isolate flex min-h-0 flex-col-reverse overflow-y-auto overscroll-contain pb-(--composer) scroll-pb-(--composer)"
          >
            <div className="shrink-0 px-5 py-4">
              <ul aria-label="Original message">
                <MessageItem
                  message={root}
                  grouped={false}
                  expanded={expanded[root.id]}
                  onExpand={(value) => setExpanded({ ...expanded, [root.id]: value })}
                  onEdit={() => onEdit(root)}
                />
              </ul>
              {earlier && (
                // Styled like the toggle above, as it extends the same list.
                <Button
                  variant="secondary"
                  size="xs"
                  className="mt-4 ml-10.5 self-start rounded-full"
                  onClick={() => send({ type: "older", id: root.id })}
                >
                  {count > replies.length && `${count - replies.length} `}earlier{" "}
                  {count - replies.length === 1 ? "reply" : "replies"}
                  <ChevronUp />
                </Button>
              )}
              {!thread &&
                (fetching ? (
                  <p role="status" className="text-muted-foreground mt-4 text-sm">
                    Loading replies…
                  </p>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-4"
                    onClick={() => send({ type: "older", id: root.id })}
                  >
                    Retry loading replies
                  </Button>
                ))}
              <MessageList
                id={root.id}
                messages={replies}
                label={`Replies to ${root.user}`}
                className="mt-4"
                expanded={expanded}
                onExpand={(messageId, value) => setExpanded({ ...expanded, [messageId]: value })}
                onEdit={onEdit}
              />
            </div>
          </div>
          {((thread && thread.length > 0) || edit) && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 [&>*]:pointer-events-auto"
              ref={padComposer}
            >
              <ReplyComposer
                id={root.id}
                inThread
                edit={edit}
                destination={`Thread · ${root.user} · ${root.text || root.files?.[0]?.name || "Original message"}`}
              />
            </div>
          )}
        </SheetContent>
      )}
    </Sheet>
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
  const ranked = Object.entries(m.reactions ?? {}).sort(
    ([left, a], [right, b]) =>
      Number(mine.has(right)) - Number(mine.has(left)) || b.length - a.length,
  );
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
