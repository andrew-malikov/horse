import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { Archive, ChevronRight, MessageSquare } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { useState } from "react";

import { type Space, spaces } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { Badge } from "@view/components/ui/badge";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";
import { ChannelList } from "./ChannelList";
import { formatAge } from "./format";
import { MarkdownPreview } from "./Markdown";

const item =
  "text-muted-foreground data-[state=on]:bg-sidebar data-[state=on]:text-sidebar-foreground rounded px-2 py-0.5";

export function Sidebar() {
  const [list, setList] = useState<"threads" | "channels">("threads");
  return (
    <SidebarRoot side="right">
      {/* Keeps the window draggable from the sidebar's top edge, level with the titlebar. */}
      <SidebarHeader className="electrobun-webkit-app-region-drag h-10 shrink-0 flex-row items-center">
        <ToggleGroup.Root
          type="single"
          value={list}
          // Pressing the shown list again would clear the value; keep it.
          onValueChange={(value) => value && setList(value as typeof list)}
          aria-label="List"
          className="electrobun-webkit-app-region-no-drag bg-sidebar-accent flex rounded-md p-0.5 text-xs"
        >
          <ToggleGroup.Item value="threads" className={item}>
            Threads
          </ToggleGroup.Item>
          <ToggleGroup.Item value="channels" className={item}>
            Channels
          </ToggleGroup.Item>
        </ToggleGroup.Root>
      </SidebarHeader>
      {/* The toolbar for the shown list. */}
      {list === "threads" && (
        <div className="flex justify-end px-2">
          <SettledToggle />
        </div>
      )}
      <SidebarContent>{list === "threads" ? <ThreadList /> : <ChannelList />}</SidebarContent>
    </SidebarRoot>
  );
}

function SettledToggle() {
  const settled = AppActor.useSelector((s) => s.context.settled);
  const { send } = AppActor.useActorRef();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Settled"
      aria-pressed={settled}
      className="aria-pressed:bg-sidebar-accent"
      onClick={() => send({ type: "settled" })}
    >
      <Archive />
    </Button>
  );
}

function ThreadList() {
  return (
    <nav aria-label="Threads" className="flex flex-col gap-3 p-2">
      {(Object.entries(spaces) as [Space, string][]).map(([space, name]) => (
        <SpaceList key={space} space={space} name={name} />
      ))}
    </nav>
  );
}

function SpaceList({ space, name }: { space: Space; name: string }) {
  const list = AppActor.useSelector((s) => s.context.lists[space]);
  const unread = AppActor.useSelector((s) => s.context.counts[space] ?? 0);
  const collapsed = AppActor.useSelector((s) => s.context.settings.collapsed);
  const selectedId = AppActor.useSelector((s) => s.context.selectedId);
  const { send } = AppActor.useActorRef();
  const open = !collapsed.includes(space);
  const active = list?.threads.some((thread) => thread.id === selectedId) ?? false;
  const toggle = () =>
    send({
      type: "preferences",
      preferences: {
        collapsed: open ? [...collapsed, space] : collapsed.filter((c) => c !== space),
      },
    });
  // Nothing to show in this list, settled or not; collapsed spaces aren't listed, so they stay.
  if (list?.threads.length === 0) return null;
  return (
    <section
      aria-label={name}
      className={cn(
        // Opaque, so the sticky header can inherit it; hover is fainter than the open thread's space.
        "bg-sidebar rounded-xl p-1 transition-colors hover:bg-[color-mix(in_oklch,var(--sidebar-accent)_20%,var(--sidebar))]",
        active && "bg-[color-mix(in_oklch,var(--sidebar-accent)_40%,var(--sidebar))]!",
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        // Sticks while its threads scroll by, so the space they're in stays named.
        className="text-sidebar-foreground sticky bg-inherit top-0 z-10 flex w-full items-center gap-1.5 px-2 py-2.5 text-sm font-semibold"
      >
        <ChevronRight
          className={cn("text-muted-foreground size-4 transition-transform", open && "rotate-90")}
        />
        {name}
        {unread > 0 && (
          <Badge variant="secondary" className="ml-auto">
            {unread}
            <span className="sr-only"> unread</span>
          </Badge>
        )}
      </button>
      {open && list && (
        <>
          <SidebarMenu>
            {list.threads.map((thread) => {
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
                      {thread.unread && (
                        <span
                          role="img"
                          aria-label="Unread"
                          className="bg-primary size-2 rounded-full"
                        />
                      )}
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
          {list.cursor !== undefined && (
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground w-full"
              disabled={list.listing !== null}
              onClick={() => send({ type: "more", space })}
            >
              More threads
            </Button>
          )}
        </>
      )}
    </section>
  );
}
