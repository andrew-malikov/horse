import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { MessageSquare } from "lucide-react";

import { AppActor } from "@view/app-machine";

import { Avatar } from "./Avatar";
import { formatAge } from "./format";
import { MarkdownPreview } from "./Markdown";

export function ThreadList() {
  const threads = AppActor.useSelector((s) => s.context.threads);
  const selectedId = AppActor.useSelector((s) => s.context.selectedId);
  // More threads are on the server.
  const more = AppActor.useSelector((s) => s.context.cursor !== undefined);
  const { send } = AppActor.useActorRef();
  return (
    <Sidebar side="right">
      {/* Keeps the window draggable from the sidebar's top edge, level with the titlebar. */}
      <SidebarHeader className="electrobun-webkit-app-region-drag h-10 shrink-0" />
      <SidebarContent>
        <nav aria-label="Threads" className="p-2">
          <SidebarMenu>
            {threads.map((thread) => {
              const replies = thread.replies;
              return (
                <SidebarMenuItem key={thread.id}>
                  <SidebarMenuButton
                    isActive={thread.id === selectedId}
                    aria-current={thread.id === selectedId}
                    onClick={() => send({ type: "select", threadId: thread.id })}
                    className="h-auto flex-col items-stretch gap-1 rounded-lg px-3 py-2.5"
                  >
                    <div className="text-muted-foreground flex items-center gap-2 text-xs">
                      <Avatar
                        name={thread.channel}
                        src={thread.avatar}
                        className="size-[18px] text-[10px]"
                      />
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
                  // Repeats are fine while a page loads.
                  if (entry?.isIntersecting) send({ type: "more" });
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
