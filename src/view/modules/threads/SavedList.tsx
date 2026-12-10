import { useEffect, useState } from "react";

import type { SavedMessage } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@view/components/ui/sidebar";

import { formatAge, formatTime } from "./format";
import { MarkdownPreview } from "./Markdown";

export function SavedList({ savedMessages }: Pick<Backend, "savedMessages">) {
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
      <SidebarMenu aria-busy={status === "loading"}>
        {messages.map(({ id, channel, user, at, text, emojis }) => (
          <SidebarMenuItem key={id}>
            <SidebarMenuButton
              isActive={id === selectedId}
              aria-current={id === selectedId}
              className="h-auto flex-col items-stretch gap-1 rounded-lg px-3 py-2.5"
              onClick={() => send({ type: "openSearchResult", result: { kind: "message", id } })}
            >
              <div className="text-muted-foreground flex items-baseline gap-2 text-xs">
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
