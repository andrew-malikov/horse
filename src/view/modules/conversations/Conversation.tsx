import { MessageSkeleton } from "./Loading";
import { PaperPlane } from "./PaperPlane";
import { PreviewStrip } from "../attachments/PreviewStrip";
import { ThreadAgentButton } from "../agent/ThreadAgent";
import { ThreadEditor } from "../composer/PreparedDraft";
import type { LexicalEditor } from "lexical";
import { ThreadSpace } from "@view/modules/spaces/ThreadSpace";
import type { ChatDestination, Message } from "@domain/thread";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import {
  Fragment,
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { Button } from "@view/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@view/components/ui/sheet";
import { cn } from "@view/lib/tw";

import { Composer, EditComposer, type MessageEdit } from "../composer/Composer";
import { formatTime, systemSummary } from "../messages/format";
import { MarkdownPreview } from "../messages/Markdown";
import { MeetingSource } from "../meetings/Meeting";
import { MessageItem, MessageBodyResize, type MessageItemProps } from "../messages/MessageItem";
import { useMessageWindow } from "./useMessageWindow";
import { useFirstUnread } from "./useFirstUnread";
import { BotPrompt } from "../bot/BotDialogs";
import { padComposer, useHistoryScroller, useReadingPosition } from "./useHistoryScroller";

type ConversationProps = {
  paneIndex: number;
  threadEditor: React.RefObject<LexicalEditor | null>;
  docked: boolean;
  source?: string;
  onAskThread: (id: string) => void;
  id: string;
  name: string;
  link: ChatDestination | null;
  rootText?: string | null;
  active: boolean;
  wide: boolean;
  space: string;
};

function useReplySheet(
  { id, name, space, active, wide, link, onAskThread }: ConversationProps,
  messages: readonly Message[] | undefined,
) {
  const { send } = AppActor.useActorRef();
  const [pane, setPane] = useState<HTMLElement | null>(null);
  const [thread, setThread] = useState<{
    conversationId: string;
    rootId: string;
    link: ChatDestination | null;
  } | null>(null);
  const openRoot =
    thread?.conversationId === id &&
    thread.link === link &&
    messages?.some((m) => m.id === thread.rootId)
      ? thread.rootId
      : undefined;
  if (thread && (!openRoot || !active)) setThread(null);
  const selectThread = useCallback(
    (threadId: string) => send({ type: "select", threadId, name, space }),
    [send, name, space],
  );
  // Widening a window with an open sheet should keep the reader in that thread.
  useLayoutEffect(() => {
    if (wide && active && openRoot) selectThread(openRoot);
  }, [wide, active, openRoot, selectThread]);
  const replies = useCallback(
    (m: Message): ReplyControls | undefined =>
      pane
        ? {
            pane,
            askThread: () => {
              selectThread(m.id);
              onAskThread(m.id);
            },
            open: openRoot === m.id,
            onOpen: (open) => {
              if (wide && open) selectThread(m.id);
              else setThread(open ? { conversationId: id, rootId: m.id, link } : null);
            },
          }
        : undefined,
    [pane, openRoot, wide, selectThread, id, link, onAskThread],
  );

  return { setPane, openRoot, replies };
}

/** A thread's or a direct message channel's messages, by its id, with the box to reply in. */
export function Conversation(props: ConversationProps) {
  const { paneIndex, id, name, link, rootText, active, threadEditor, docked, source } = props;
  // Undefined while they load.
  const messages = AppActor.useSelector((s) => s.context.messages[id]);
  const loading = AppActor.useSelector((s) => !s.context.messages[id] && !!s.context.fetching[id]);
  const original =
    rootText === undefined ? undefined : messages?.find((message) => message.id === id);
  const root = useMemo(
    () => (rootText === undefined ? undefined : (original ?? { text: rootText ?? "" })),
    [original, rootText],
  );
  const { edit, onEdit, scroller } = useMessageEdit(id, messages);

  const historyRef = useHistoryScroller(id, scroller, messages?.at(-1), root === undefined);
  const { setPane, openRoot, replies } = useReplySheet(props, messages);
  useReadingPosition(id, link, messages, scroller, active);
  useEffect(() => {
    if (
      !source ||
      link?.kind !== "thread" ||
      link.messageId !== source ||
      !messages?.some((m) => m.id === source)
    )
      return;
    const node = scroller.current?.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(source)}"]`,
    );
    if (node)
      node.animate(
        [{ backgroundColor: "var(--workspace-focus)" }, { backgroundColor: "transparent" }],
        { duration: 1200 },
      );
  }, [source, link, messages, scroller]);
  return (
    <ThreadEditor value={root && !edit ? threadEditor : null}>
      <section
        ref={setPane}
        aria-label={name}
        // A short thread reads from the top, with its reply box just after the last post.
        // Once it fills the pane it shrinks into the same reversed scroller as a channel.
        className={cn("relative flex min-h-0 min-w-0 flex-col", !root && "flex-1")}
      >
        {/* Reversed scroller starts at, and stays pinned to, the newest message; it pads by the
          composer's height so messages slide under the composer yet the last one stays reachable. */}
        <div
          key={id}
          data-history
          ref={historyRef}
          className="flex min-h-0 flex-auto flex-col-reverse scroll-fade scroll-fade-reverse overflow-x-hidden overflow-y-auto pb-(--composer) scroll-pb-(--composer)"
          inert={!!openRoot}
        >
          {loading && <MessageSkeleton thread={!!root} />}
          <MessageList
            active={active}
            id={id}
            messages={messages}
            editing={edit?.message.id}
            openRoot={openRoot}
            channel={name}
            root={root}
            className="overflow-x-clip px-5 pt-1 pb-4"
            onEdit={onEdit}
            replies={root ? undefined : replies}
          />
          {!root && messages && <PaperPlane index={paneIndex} above />}
        </div>
        {/* Outside the scroller: the mention menu closes when its caret sits in a scrolling box. */}
        <div
          className={cn("absolute inset-x-0 bottom-0", openRoot && "invisible", docked && "hidden")}
          inert={!!openRoot}
          aria-hidden={!!openRoot}
          ref={padComposer}
        >
          <ReplyComposer
            key={id}
            id={id}
            edit={edit}
            active={active && !openRoot}
            threadReply={rootText !== undefined}
            destination={root ? `Thread in ${name} · ${root.text || "Original message"}` : name}
          />
        </div>
        {openRoot && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 bg-black/30"
          />
        )}
      </section>
    </ThreadEditor>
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
    onEdit: useCallback(
      (message: Message) => {
        if (conversationId) {
          setTarget((current) =>
            current?.conversationId === conversationId && current.message.id === message.id
              ? current
              : { conversationId, message },
          );
        }
      },
      [conversationId],
    ),
  };
}

function ReplyComposer({
  id,
  destination,
  inThread = false,
  threadReply = inThread,
  active = true,
  edit,
}: {
  id: string;
  destination: string;
  inThread?: boolean;
  threadReply?: boolean;
  active?: boolean;
  edit?: MessageEdit;
}) {
  const prompt = useContext(BotPrompt);
  const activePrompt = active && prompt;
  const replyHidden = !!edit || !!activePrompt;
  const { users } = useConversationServices();
  const findUsers = useCallback((term: string) => users(term, id), [users, id]);
  const ready = AppActor.useSelector((s) => s.matches({ ready: "idle" }));
  const canSchedule = AppActor.useSelector((s) => s.context.canSchedule);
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
      <div ref={reply} className={replyHidden ? "hidden" : "contents"}>
        <Composer
          id={id}
          label={label}
          destination={destination}
          placeholder={`${label}… @ to mention`}
          disabled={!ready}
          canSchedule={canSchedule}
          threadReply={threadReply}
          users={findUsers}
          onSend={(text, files, scheduledAt, onSent, priority) => {
            const event = {
              type: "reply",
              threadId: id,
              text,
              files,
              scheduledAt,
              priority,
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
          <EditComposer key={edit.message.id} edit={edit} disabled={!ready} users={findUsers} />
        </div>
      )}
    </>
  );
}

type ReplyControls = {
  askThread: () => void;
  pane: HTMLElement;
  open: boolean;
  onOpen: (open: boolean) => void;
};
type RootPreview = Pick<Message, "text" | "emojis" | "attachments">;

function rootPreview(root: RootPreview) {
  const text = root.text.trim() || root.attachments?.find((card) => card.text.trim())?.text;
  return text ? <MarkdownPreview text={text} emojis={root.emojis} /> : undefined;
}

type MessageRowProps = {
  channel?: string;
  root?: RootPreview;
  onEdit: (message: Message) => void;
  replies?: (message: Message) => ReplyControls | undefined;
};

function MessageList({
  active = true,
  editing,
  openRoot,
  id,
  messages,
  label,
  className,
  ...rowProps
}: MessageRowProps & {
  active?: boolean;
  id: string;
  messages: readonly Message[] | undefined;
  editing?: string;
  openRoot?: string;
  label?: string;
  className?: string;
}) {
  const { list, firstUnread, watchDivider, dividerVisible, jump } = useFirstUnread(
    id,
    messages,
    active,
  );
  const { measure, resize, visible, before } = useMessageWindow(
    id,
    list,
    messages,
    firstUnread,
    editing,
    openRoot,
  );
  return (
    <ol ref={list} aria-label={label} className={cn("flex shrink-0 flex-col", className)}>
      {before > 0 && <li role="presentation" style={{ height: before }} />}
      {visible.map(({ row, index: rowIndex, gap }) => {
        const { posts } = row;
        return (
          <Fragment key={posts[0]!.id}>
            <li role="presentation" data-index={rowIndex} ref={measure}>
              <ul className="flex flex-col">
                {posts[0]!.id === firstUnread && (
                  <li
                    ref={watchDivider}
                    role="separator"
                    aria-label="New messages"
                    className="text-muted-foreground mt-4 ps-10.5 text-xs font-semibold"
                  >
                    New messages
                  </li>
                )}
                <MessageBodyResize value={resize}>
                  <MessageRow
                    {...rowProps}
                    grouped={row.grouped}
                    imageOnly={row.imageOnly}
                    messages={posts.length === 1 ? posts[0]! : posts}
                  />
                </MessageBodyResize>
              </ul>
            </li>
            {gap > 0 && <li role="presentation" style={{ height: gap }} />}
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
            size="icon-sm"
            variant="secondary"
            aria-label="Jump to first unread"
            title="Jump to first unread"
            className="rounded-full shadow-sm"
            onClick={jump}
          >
            <ChevronUp />
          </Button>
        </li>
      )}
    </ol>
  );
}

// Single posts keep their identity when loading a page rebuilds the row groups.
const MessageRow = memo(function MessageRow({
  messages,
  imageOnly,
  grouped,
  channel,
  root,
  onEdit,
  replies,
}: MessageRowProps & { messages: Message | Message[]; imageOnly: boolean; grouped: boolean }) {
  const posts = Array.isArray(messages) ? messages : [messages];
  const inImageRow = imageOnly && posts.length > 1;
  const spacing = grouped ? "mt-0.5" : "mt-3.5";
  const renderItem = (m: Message, index: number) => {
    const item = (
      <ConversationItem
        key={m.id}
        message={m}
        grouped={grouped || index > 0}
        inImageRow={inImageRow}
        className={imageOnly ? undefined : spacing}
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
  };
  return posts[0]!.systemType ? (
    <SystemMessages posts={posts} className={spacing} />
  ) : !imageOnly ? (
    renderItem(posts[0]!, 0)
  ) : (
    <li key={posts[0]!.id} className={spacing}>
      {inImageRow ? (
        <PreviewStrip posts grouped={grouped}>
          {posts.map(renderItem)}
        </PreviewStrip>
      ) : (
        <ol>{posts.map(renderItem)}</ol>
      )}
    </li>
  );
});

function SystemMessages({ posts, className }: { posts: Message[]; className: string }) {
  const first = posts[0]!;
  const summary = systemSummary(first, posts.length);
  return (
    <li
      data-message-id={first.id}
      data-message-ids={posts.length > 1 ? posts.map((post) => post.id).join(" ") : undefined}
      tabIndex={-1}
      className={cn("ps-10.5", className)}
    >
      <Popover>
        <PopoverTrigger className="text-muted-foreground hover:text-foreground data-[state=open]:text-foreground flex max-w-full items-center gap-1 rounded-sm py-0.5 text-left text-xs">
          <span className="truncate">{summary}</span>
          <ChevronDown aria-hidden className="size-3 shrink-0" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label="System activity"
          className="max-h-[min(24rem,60vh)] w-[min(23rem,90vw)] overflow-y-auto overscroll-contain p-0"
        >
          <ol className="divide-y">
            {posts.map((post) => (
              <li key={post.id} className="px-3 py-2 text-sm">
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{post.text}</p>
                <time className="text-muted-foreground text-xs tabular-nums">
                  {formatTime(post.at)}
                </time>
              </li>
            ))}
          </ol>
        </PopoverContent>
      </Popover>
    </li>
  );
}

function ConversationItem({ replies, ...props }: MessageItemProps & { replies?: ReplyControls }) {
  if (!replies) return <MessageItem {...props} />;
  return <Replies item={props} {...replies} />;
}

/** The reply button opens a sheet and loads the thread on demand. */
function Replies({
  item,
  pane,
  open,
  onOpen,
  askThread,
}: ReplyControls & { item: MessageItemProps }) {
  const root = item.message;
  const { send } = AppActor.useActorRef();
  const thread = AppActor.useSelector((s) => s.context.messages[root.id]);
  const fetching = AppActor.useSelector((s) => s.context.fetching[root.id] !== undefined);
  const replies = thread?.filter((message) => message.id !== root.id) ?? [];
  const count = Math.max(root.replies ?? 0, replies.length);
  function changeOpen(next: boolean) {
    if (next && !thread && !fetching) send({ type: "older", id: root.id });
    onOpen(next);
  }
  return (
    <Sheet modal={false} open={open} onOpenChange={changeOpen}>
      <MessageItem
        {...item}
        replyCount={count}
        onReply={count ? undefined : () => changeOpen(true)}
      />
      {open && (
        <ReplySheet
          root={root}
          pane={pane}
          askThread={askThread}
          thread={thread}
          replies={replies}
          earlierCount={count - replies.length}
          fetching={fetching}
        />
      )}
    </Sheet>
  );
}

function ReplySheet({
  root,
  pane,
  askThread,
  thread,
  replies,
  earlierCount,
  fetching,
}: Pick<ReplyControls, "pane" | "askThread"> & {
  root: Message;
  thread: readonly Message[] | undefined;
  replies: readonly Message[];
  earlierCount: number;
  fetching: boolean;
}) {
  const details = AppActor.useSelector((s) => s.context.threadDetails[root.id]);
  const earlier = AppActor.useSelector((s) => s.context.older[root.id] !== undefined);
  const focused = AppActor.useSelector((s) => s.context.focused);
  const unread = AppActor.useSelector((s) => {
    for (const list of Object.values(s.context.lists)) {
      const summary = list.threads.find((candidate) => candidate.id === root.id);
      if (summary) return summary.unread;
    }
    return undefined;
  });
  const { send } = AppActor.useActorRef();
  const { edit, onEdit, scroller } = useMessageEdit(root.id, thread);
  const threadEditor = useRef<LexicalEditor | null>(null);
  const historyRef = useHistoryScroller(root.id, scroller, thread?.at(-1));
  useEffect(() => {
    if (thread && focused && !fetching && unread !== false)
      send({ type: "readThread", threadId: root.id });
  }, [thread, root.id, send, focused, fetching, unread]);
  const loaded = !!thread?.length;
  const load = () => send({ type: "older", id: root.id });
  return (
    <ThreadEditor value={loaded && !edit ? threadEditor : null}>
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
                '[data-slot="edit-composer"], [data-slot="bot-prompt"], [data-slot="reply-composer"]:has([role="listbox"])',
              ))
          ) {
            event.preventDefault();
          }
        }}
        onFocusOutside={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => {
          if (!pane.contains(event.target as Node)) event.preventDefault();
        }}
        className="absolute max-h-[85%] gap-0 rounded-t-2xl border-0 bg-[color-mix(in_oklab,var(--background)_45%,var(--card))] shadow-[0_-12px_20px_-14px_#0007]"
      >
        <SheetHeader className="flex-row items-center justify-between px-5 py-2">
          <SheetTitle className="mr-auto">Thread</SheetTitle>
          <ThreadAgentButton open={false} paired={false} onClick={askThread} />
          {details && <ThreadSpace threadId={root.id} place={details.place} />}
          <SheetClose asChild>
            <Button variant="ghost" size="icon" aria-label="Close thread" className="size-11">
              <X />
            </Button>
          </SheetClose>
        </SheetHeader>
        <div
          data-history
          ref={historyRef}
          className="isolate flex min-h-0 flex-col-reverse scroll-fade scroll-fade-reverse overflow-x-hidden overflow-y-auto overscroll-contain pb-(--composer) scroll-pb-(--composer)"
        >
          <div className="shrink-0 overflow-x-clip px-5 py-4">
            <ul aria-label="Original message">
              <MessageItem message={root} grouped={false} onEdit={() => onEdit(root)} />
            </ul>
            {earlier && (
              // Styled like the toggle above, as it extends the same list.
              <Button
                variant="secondary"
                size="xs"
                className="mt-4 ml-10.5 self-start rounded-full"
                onClick={load}
              >
                {earlierCount > 0 && `${earlierCount} `}earlier{" "}
                {earlierCount === 1 ? "reply" : "replies"}
                <ChevronUp />
              </Button>
            )}
            {!thread &&
              (fetching ? (
                <MessageSkeleton thread className="px-0" />
              ) : (
                <Button variant="secondary" size="sm" className="mt-4" onClick={load}>
                  Retry loading replies
                </Button>
              ))}
            <MessageList
              id={root.id}
              messages={replies}
              editing={edit?.message.id}
              label={`Replies to ${root.user}`}
              className="mt-4"
              onEdit={onEdit}
            />
          </div>
        </div>
        {(loaded || edit) && (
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
    </ThreadEditor>
  );
}
