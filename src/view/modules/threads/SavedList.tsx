import { BookmarkMinus, Square, SquareCheck } from "lucide-react";
import { useSavedPosts } from "./SavedPosts";
import { useEffect, useState } from "react";

import type { SavedMessage } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  SidebarMenuAction,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";

import { formatAge, formatTime } from "./format";
import { MarkdownPreview } from "./Markdown";

export function SavedList({ savedMessages }: Pick<Backend, "savedMessages">) {
  const { revision } = useSavedPosts();
  return <SavedRows key={revision} savedMessages={savedMessages} />;
}

function SavedRows({ savedMessages }: Pick<Backend, "savedMessages">) {
  const { ids, pending, change } = useSavedPosts();
  const [selection, select] = useState<string[] | null>(null);
  const { send } = AppActor.useActorRef();
  const selectedId = AppActor.useSelector(({ context }) => {
    const link = context.page?.link;
    return link?.kind === "thread" ? link.messageId : undefined;
  });
  const [{ messages, offset, status }, setList] = useState<{
    messages: readonly SavedMessage[];
    offset?: number;
    status: "loading" | "loaded" | "failed";
  }>({ messages: [], offset: 0, status: "loading" });

  useEffect(() => {
    if (status !== "loading" || offset === undefined) return;
    let current = true;
    void savedMessages(offset).then(
      (result) => {
        if (!current) return;
        setList((previous) => ({
          messages: [
            ...new Map(
              [...previous.messages, ...result.messages].map((message) => [message.id, message]),
            ).values(),
          ],
          offset: result.nextOffset,
          status: "loaded",
        }));
      },
      () => {
        if (current) setList((previous) => ({ ...previous, status: "failed" }));
      },
    );
    return () => {
      current = false;
    };
  }, [offset, savedMessages, status]);

  return (
    <nav aria-label="Saved messages" className="p-2">
      {!!messages.length && (
        <div className="bg-sidebar sticky top-0 z-10 flex gap-1 py-1">
          <Button
            size="xs"
            variant="ghost"
            disabled={!ids || pending}
            onClick={() => select(selection ? null : [])}
          >
            {!selection && <SquareCheck />}
            {selection ? "Cancel" : "Select"}
          </Button>
          {selection && (
            <Button
              size="xs"
              disabled={!selection.length || pending}
              onClick={() => void change(selection, false)}
            >
              <BookmarkMinus />
              Unsave ({selection.length})
            </Button>
          )}
        </div>
      )}
      <SidebarMenu aria-busy={status === "loading"}>
        {messages.map(({ id, channel, user, at, text, emojis }) => (
          <SidebarMenuItem key={id}>
            <SidebarMenuButton
              isActive={selection ? selection.includes(id) : id === selectedId}
              aria-pressed={selection?.includes(id)}
              aria-current={id === selectedId}
              className="h-auto flex-col items-stretch gap-1 rounded-lg px-3 py-2.5"
              onClick={() =>
                selection
                  ? select(
                      selection.includes(id)
                        ? selection.filter((item) => item !== id)
                        : [...selection, id],
                    )
                  : send({ type: "openSearchResult", result: { kind: "message", id } })
              }
            >
              <div className="text-muted-foreground flex items-baseline gap-2 text-xs">
                {selection &&
                  (selection.includes(id) ? (
                    <SquareCheck className="size-4 shrink-0 self-center" />
                  ) : (
                    <Square className="size-4 shrink-0 self-center" />
                  ))}
                <span className="text-sidebar-foreground/80 truncate">{user}</span>
                {channel && <span className="truncate">{channel}</span>}
                <time
                  className="ml-auto shrink-0"
                  dateTime={new Date(at).toISOString()}
                  title={formatTime(at)}
                >
                  {formatAge(at)}
                </time>
              </div>
              <div className="line-clamp-2 wrap-anywhere font-medium">
                <MarkdownPreview text={text} emojis={emojis} />
              </div>
            </SidebarMenuButton>
            {!selection && (
              <SidebarMenuAction
                aria-label="Unsave message"
                title="Unsave message"
                className="top-2!"
                disabled={!ids || pending}
                onClick={() => void change([id], false)}
              >
                <BookmarkMinus />
              </SidebarMenuAction>
            )}
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
      <div role="status" className="text-muted-foreground text-sm">
        {status === "loading" && <p className="px-3 py-2">Loading saved messages…</p>}
        {status === "failed" && <p className="px-3 py-2">Could not load saved messages.</p>}
        {status === "loaded" && !messages.length && offset === undefined && (
          <p className="px-3 py-2">No saved messages.</p>
        )}
      </div>
      {offset !== undefined && status !== "loading" && (
        <Button
          variant="ghost"
          size="xs"
          className="text-muted-foreground w-full"
          onClick={() => setList((previous) => ({ ...previous, status: "loading" }))}
        >
          {status === "failed" ? "Retry" : "More saved messages"}
        </Button>
      )}
    </nav>
  );
}
