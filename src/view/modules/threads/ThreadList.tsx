import type { Thread } from "@domain/thread";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { MessageSquare } from "lucide-react";

import { channelHue, formatAge } from "./format";
import { MarkdownPreview } from "./Markdown";

export function ThreadList({
  threads,
  selectedId,
  more,
  onSelect,
  onMore,
}: {
  threads: readonly Thread[];
  selectedId: string | null;
  /** More threads are on the server. */
  more: boolean;
  onSelect: (threadId: string) => void;
  /** Asks for the next page; repeats are fine while one loads. */
  onMore: () => void;
}) {
  return (
    <Sidebar side="right">
      {/* Keeps the window draggable from the sidebar's top edge, level with the titlebar. */}
      <SidebarHeader className="electrobun-webkit-app-region-drag h-10 shrink-0" />
      <SidebarContent>
        <nav aria-label="Threads" className="p-2">
          <SidebarMenu>
            {threads.map((thread) => {
              const replies = thread.replies;
              const hue = channelHue(thread.channel);
              return (
                <SidebarMenuItem key={thread.id}>
                  <SidebarMenuButton
                    isActive={thread.id === selectedId}
                    aria-current={thread.id === selectedId}
                    onClick={() => onSelect(thread.id)}
                    className="h-auto flex-col items-stretch gap-1 rounded-lg px-3 py-2.5"
                  >
                    <div className="text-muted-foreground flex items-center gap-2 text-xs">
                      <span
                        className="rounded px-1 text-[10px] font-bold"
                        style={{
                          color: `oklch(0.7 0.17 ${hue})`,
                          background: `oklch(0.7 0.17 ${hue} / 15%)`,
                        }}
                      >
                        {thread.channel.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="text-sidebar-foreground/80">{thread.channel}</span>
                      <span className="ml-auto">{formatAge(thread.lastAt)}</span>
                    </div>
                    <div className="truncate font-medium">
                      <MarkdownPreview text={thread.text} emojis={thread.emojis} />
                    </div>
                    <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <MessageSquare className="size-3.5" />
                      {replies} {replies === 1 ? "reply" : "replies"}
                    </div>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
          {more && (
            <div
              // A new element per page, so it asks again while the end is still in view.
              key={threads.length}
              className="h-px"
              ref={(end) => {
                if (!end) return;
                const observer = new IntersectionObserver(([entry]) => {
                  if (entry?.isIntersecting) onMore();
                });
                observer.observe(end);
                return () => observer.disconnect();
              }}
            />
          )}
        </nav>
      </SidebarContent>
    </Sidebar>
  );
}
