import { ArrowUp, Bot, Check, Expand, History, Plus, Shrink, Square, X } from "lucide-react";
import {
  lazy,
  Suspense,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { LexicalEditor } from "lexical";
import { AppActor, isPending } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { HeightHandle } from "@view/components/ui/height-handle";
import { preference, remember } from "@view/preferences";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { Textarea } from "@view/components/ui/textarea";
import { cn } from "@view/lib/tw";
import { Avatar } from "../messages/Avatar";
import { $appendDraft } from "../composer/PreparedDraft";
import { splitReply } from "@domain/agent";
import type { Ask } from "@domain/thread";
import { hasProvider } from "@domain/settings";
import { defaults, useChats, ProviderSettings } from "./chats";
import { AgentActivity } from "./AgentActivity";
import { RichPanel } from "./RichPanel";
import { AgentModel, names } from "./AgentModel";
const heightKey = "horse.threadChatHeight";
const AgentAnswer = lazy(() => import("./AgentAnswer"));

export function ThreadAgentButton({
  open,
  paired,
  onClick,
}: {
  open: boolean;
  paired: boolean;
  onClick: () => void;
}) {
  const label = open ? "Hide thread chats" : "Ask about this thread";
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        open && "bg-secondary",
        paired &&
          "relative -mr-3.5 w-10 rounded-l-xl rounded-r-none border border-r-0 bg-(--agent-surface)!",
      )}
    >
      <Bot className="size-4" />
    </Button>
  );
}

const layouts = {
  expanded: "absolute inset-0 z-20",
  side: "col-start-2 row-start-1 row-span-2 border-l",
  dock: "@container-size mt-auto h-[min(68%,34rem)] max-h-[min(80%,100%-8rem)] min-h-[min(60%,14rem)] shrink-0 border-t",
};

type Props = {
  threadId: string;
  paired: boolean;
  expanded: boolean;
  expand: (on: boolean) => void;
  close: () => void;
  editor: RefObject<LexicalEditor | null>;
  onSource: (id: string) => void;
};
export function ThreadAgent({
  threadId,
  paired,
  expanded,
  expand,
  close,
  editor,
  onSource,
}: Props) {
  const chats = useChats(threadId);
  const { current, turns, patch, ask, settings } = chats;
  const { stopAgent } = useConversationServices();
  const configure = useContext(ProviderSettings);
  const me = AppActor.useSelector((s) => s.context.me);
  const pending = isPending(turns);
  const installed = hasProvider(settings, current.config.provider);
  const [warning, warn] = useState("");
  const layout = expanded ? "expanded" : paired ? "side" : "dock";
  const docked = layout === "dock";
  const panel = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(() => Number(preference(heightKey)) || undefined);
  const input = useRef<HTMLTextAreaElement>(null);
  const history = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const last = turns.at(-1);
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    const tab = history.current?.parentElement?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (tab?.parentElement)
      tab.parentElement.scrollLeft = tab.offsetLeft - tab.parentElement.offsetLeft;
    follow.current = true;
    const viewport = history.current!;
    const bottom = () => {
      if (follow.current) viewport.scrollTop = viewport.scrollHeight;
    };
    bottom();
    const observer = new ResizeObserver(bottom);
    observer.observe(viewport);
    observer.observe(viewport.firstElementChild!);
    return () => observer.disconnect();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Reset focus and follow when switching chats.
  }, [current.id]);
  function insert(text: string) {
    const target = editor.current;
    if (!target) {
      warn("Finish editing or wait for the thread to load before inserting.");
      return;
    }
    warn("");
    if (!paired) close();
    else expand(false);
    target.update(() => $appendDraft(text), { discrete: true });
    requestAnimationFrame(() => target.focus());
  }
  const send =
    installed && !pending
      ? (text?: string) => {
          follow.current = true;
          ask(text);
        }
      : undefined;
  return (
    <aside
      ref={panel}
      style={docked ? { height } : undefined}
      aria-label="Private thread chat"
      data-slot="thread-chat"
      data-layout={layout}
      className={cn(
        "bg-(--agent-surface) @container flex min-h-0 min-w-0 flex-col text-sm",
        layouts[layout],
      )}
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          !e.nativeEvent.isComposing &&
          e.currentTarget.contains(e.target as Node)
        ) {
          e.preventDefault();
          e.stopPropagation();
          if (expanded) expand(false);
          else close();
        }
      }}
    >
      {docked && (
        <HeightHandle
          label="Resize thread chat"
          panel={panel}
          className="-my-2.5"
          resize={(value, save) => {
            const available = panel.current!.parentElement!.clientHeight;
            const next = Math.max(
              Math.min(224, available * 0.6),
              Math.min(value, available * 0.8, available - 128),
            );
            setHeight(next);
            if (save) remember(heightKey, String(next));
          }}
          reset={() => {
            setHeight(undefined);
            remember(heightKey, null);
          }}
        />
      )}
      <div className="flex h-11 shrink-0 items-center gap-0.5 px-2 text-muted-foreground">
        <ChatTabs {...chats} />
        <Button
          aria-label={expanded ? "Restore chat" : "Expand chat"}
          variant="ghost"
          size="icon-xs"
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Shrink /> : <Expand />}
        </Button>
        <Button
          aria-label="Close thread chat"
          title="Close chat (Esc)"
          variant="ghost"
          size="icon-xs"
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div
        className="scroll-fade min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2"
        ref={history}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        <div className="space-y-4">
          {!turns.length && (
            <div className="mx-auto flex max-w-sm flex-col gap-1.5 py-3">
              <p className="font-semibold">Ask about this thread</p>
              <p className="mb-2 text-xs text-muted-foreground">
                {names[current.config.provider]} receives thread text and chat history, and can view
                attached images. It can run commands, edit files and use your connected tools
                without asking first.
              </p>
              {installed
                ? [
                    "Summarize the discussion",
                    "List action items",
                    "What’s still open?",
                    "Draft a reply",
                  ].map((text) => (
                    <Button
                      key={text}
                      size="sm"
                      variant="secondary"
                      className="justify-between font-normal"
                      onClick={() => send?.(text)}
                    >
                      {text}
                      <ArrowUp className="size-3 text-muted-foreground" />
                    </Button>
                  ))
                : null}
            </div>
          )}
          {turns.map((turn, i) => (
            <div
              // oxlint-disable-next-line react/no-array-index-key -- turns are append-only in this chat
              key={current.id + i}
              className="space-y-3"
            >
              <div className="flex items-start gap-2">
                <Avatar name={me?.name ?? "You"} src={me?.avatar} className="size-7 text-xs" />
                <div className="min-w-0">
                  <b>You</b>
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{turn.question}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-md bg-secondary text-foreground">
                  <Bot className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <b>{names[turn.chat!.provider]}</b>
                  {turn.work && (
                    <AgentActivity
                      work={turn.work}
                      chatId={current.id}
                      appOnly={turn.answer === "" && !turn.visuals?.length}
                      send={send}
                    />
                  )}
                  {turn.visuals?.map((visual, index) => (
                    // oxlint-disable-next-line react/no-array-index-key -- Immutable publication order, including duplicate titles.
                    <RichPanel key={index} panel={{ kind: "Visual", ...visual }} />
                  ))}
                  <TurnAnswer
                    turn={turn}
                    pending={pending && turn === last}
                    send={send}
                    threadId={threadId}
                    insert={insert}
                    onSource={onSource}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {!installed && (
        <Button className="mx-3 mb-1" variant="outline" size="sm" onClick={configure}>
          Set up {names[current.config.provider]} in Providers
        </Button>
      )}
      {warning && (
        <p role="alert" className="px-3 text-xs text-destructive">
          {warning}
        </p>
      )}
      <div className="composer-surface mt-1.5 shrink-0">
        <Textarea
          ref={input}
          rows={1}
          className={cn(
            "max-h-60 min-h-11 resize-none border-0 bg-transparent px-4 pt-3 pb-0 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent",
            docked && "max-h-[min(15rem,35cqh)]",
          )}
          aria-label="Private question"
          placeholder={turns.length ? "Ask a follow-up…" : "Ask about this thread…"}
          value={current.draft}
          onChange={(e) => patch({ draft: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send?.();
            }
          }}
        />
        <div className="flex items-center gap-1 p-2">
          <AgentModel
            key={JSON.stringify([current.config.provider, current.config.model, installed])}
            config={current.config}
            settings={settings}
            configure={configure}
            switchProvider={(provider) => patch({ config: defaults(settings, provider) })}
            change={(config) => patch({ config })}
          />
          <Button
            className="ml-auto rounded-full"
            size="icon-sm"
            disabled={pending ? !stopAgent : !installed || !current.draft.trim()}
            aria-label={pending ? "Stop agent" : "Send privately"}
            onClick={() => (pending ? stopAgent?.(current.id) : send?.())}
          >
            {pending ? <Square className="size-3" fill="currentColor" /> : <ArrowUp />}
          </Button>
        </div>
      </div>
    </aside>
  );
}

function ChatTabs({ tabs, asks, current, select, add }: ReturnType<typeof useChats>) {
  const items = tabs.map(({ id, draft, config }) => {
    const first = asks[id]?.[0];
    return {
      id,
      label: first?.title || first?.question || draft.trim() || "New chat",
      provider: config.provider,
    };
  });
  return (
    <>
      <div className="relative flex min-w-0 gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {items.map((tab) => (
          <Button
            key={tab.id}
            title={tab.label}
            size="xs"
            variant="ghost"
            aria-pressed={tab.id === current.id}
            className="h-7 max-w-[9rem] aria-pressed:bg-secondary aria-pressed:text-foreground @max-[24rem]:max-w-24"
            onClick={() => select(tab.id)}
          >
            {isPending(asks[tab.id]) && (
              <span className="bg-workspace-focus size-1.5 shrink-0 rounded-full motion-safe:animate-pulse" />
            )}
            <span className="truncate">{tab.label}</span>
          </Button>
        ))}
      </div>
      <Button
        aria-label="New private chat"
        title="New private chat"
        variant="ghost"
        size="icon-xs"
        onClick={add}
      >
        <Plus />
      </Button>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label="All thread chats"
            title="All thread chats"
            className="ml-auto"
            size="icon-xs"
            variant="ghost"
          >
            <History />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-72 w-64 overflow-auto">
          {items.map((tab) => (
            <DropdownMenuItem key={tab.id} onSelect={() => select(tab.id)}>
              <span className="truncate">{tab.label}</span>
              <small className="ml-auto text-muted-foreground">{names[tab.provider]}</small>
              {current.id === tab.id && <Check />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function TurnAnswer({
  turn,
  pending,
  send,
  threadId,
  insert,
  onSource,
}: {
  turn: Ask;
  pending: boolean;
  send?: (text: string) => void;
  threadId: string;
  insert: (text: string) => void;
  onSource: (id: string) => void;
}) {
  const partial = pending && turn.work ? splitReply(turn.work.steps).answer : "";
  if (turn.answer !== undefined || partial)
    return (
      <Suspense fallback={null}>
        <AgentAnswer
          streaming={turn.answer === undefined}
          text={turn.answer ?? partial}
          send={send}
          threadId={threadId}
          insert={insert}
          onSource={onSource}
        />
      </Suspense>
    );
  if (!turn.error) return null;
  return (
    <div role="alert" className="break-words text-xs text-destructive">
      {turn.error}
      <Button variant="ghost" size="xs" disabled={!send} onClick={() => send?.(turn.question)}>
        Retry
      </Button>
    </div>
  );
}
