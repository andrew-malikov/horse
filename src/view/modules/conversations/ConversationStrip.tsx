import { X } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { AppActor } from "@view/app-machine";
import { pageName, selectedThread, type Page } from "@view/inbox";
import { MarkdownPreview } from "../messages/Markdown";
import { ThreadHeader } from "../threads/ThreadHeader";
import { Conversation } from "./Conversation";

type Chat = Extract<Page, { kind: "channel" | "thread" }>;

export function useConversationColumns() {
  const [columns, setColumns] = useState(1);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setColumns(Math.max(1, Math.floor(entry.contentRect.width / 500)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [columns, measure] as const;
}

export function ConversationStrip({ current, columns }: { current: Chat; columns: number }) {
  const strip = useRef<HTMLDivElement>(null);
  // Back/Forward can drop the page we just left. Keep a bounded list of distinct
  // conversations so returning to a channel keeps its thread alongside it.
  const [recent, setRecent] = useState([current]);
  if (recent.at(-1)?.id !== current.id) {
    setRecent([...recent.filter((chat) => chat.id !== current.id).slice(-5), current]);
  }
  const wide = columns > 1;
  // Reuse the single pane across narrow navigation so its measured composer
  // height is available when restoring scroll positions. Keep it on expansion.
  const [single, setSingle] = useState(current.id);
  if (!wide && single !== current.id) setSingle(current.id);
  const chats = wide ? recent : [current];
  const visible = Math.min(columns, chats.length);
  useLayoutEffect(() => {
    const element = strip.current!;
    if (visible > 1 && recent.length > visible) element.scrollLeft = element.scrollWidth;
  }, [recent, visible]);

  return (
    <div
      ref={strip}
      className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
    >
      {chats.map((chat) => (
        <div
          key={chat.id === single ? "single" : chat.id}
          className="faded-divider first:before:hidden relative mx-auto flex min-w-0 shrink-0 snap-end flex-col"
          style={{ width: 100 / visible + "%", maxWidth: wide && visible === 1 ? 960 : undefined }}
        >
          <ChatPane
            chat={chat.id === current.id ? current : chat}
            active={chat.id === current.id}
            wide={wide}
            dismiss={() => setRecent(recent.filter((entry) => entry.id !== chat.id))}
          />
        </div>
      ))}
    </div>
  );
}

function ChatPane({
  chat,
  active,
  wide,
  dismiss,
}: {
  chat: Chat;
  active: boolean;
  wide: boolean;
  dismiss: () => void;
}) {
  const { send } = AppActor.useActorRef();
  const name = AppActor.useSelector((s) => pageName(s.context, chat)) ?? chat.name ?? chat.id;
  const rootText = AppActor.useSelector(({ context }) =>
    chat.kind === "thread"
      ? (context.threadDetails[chat.id]?.rootText ??
        selectedThread({ lists: context.lists, page: chat })?.text ??
        context.messages[chat.id]?.find((m) => m.id === chat.id)?.text ??
        null)
      : undefined,
  );
  const emojis = AppActor.useSelector(({ context }) =>
    wide && chat.kind === "thread"
      ? (context.messages[chat.id]?.find((m) => m.id === chat.id)?.emojis ??
        selectedThread({ lists: context.lists, page: chat })?.emojis)
      : undefined,
  );
  const title = rootText === undefined ? name : rootText || "Thread in " + name;
  const preview = rootText ? <MarkdownPreview text={rootText} emojis={emojis} /> : title;
  return (
    <>
      {wide && (
        <header className="flex h-10 shrink-0 items-center gap-1 px-4 text-sm select-none">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {active ? (
              <span className="truncate font-semibold" title={title}>
                {preview}
              </span>
            ) : (
              <button
                type="button"
                title={title}
                className="truncate text-left font-medium hover:underline"
                onClick={() =>
                  chat.kind === "thread"
                    ? send({ type: "select", threadId: chat.id, name })
                    : send({ type: "selectChannel", channelId: chat.id, link: chat.link })
                }
              >
                {preview}
              </button>
            )}
            {chat.kind === "thread" && <ThreadHeader chat={chat} name={name} compact />}
          </div>
          {!active && (
            <button
              type="button"
              aria-label={"Close " + title}
              className="text-muted-foreground hover:bg-accent rounded-md p-1"
              onClick={dismiss}
            >
              <X className="size-4" />
            </button>
          )}
        </header>
      )}
      <Conversation
        id={chat.id}
        name={name}
        link={chat.link ?? null}
        rootText={rootText}
        active={active}
        wide={wide}
      />
    </>
  );
}
