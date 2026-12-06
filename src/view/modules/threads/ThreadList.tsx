import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@view/components/ui/select";
import { Archive, MessageSquare } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { useState } from "react";

import { type Space, spaces } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";

import { Avatar } from "./Avatar";
import { ChannelList } from "./ChannelList";
import { formatAge } from "./format";
import { MarkdownPreview } from "./Markdown";
import { whenVisible } from "./whenVisible";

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
      <SidebarContent>{list === "threads" ? <ThreadList /> : <ChannelList />}</SidebarContent>
    </SidebarRoot>
  );
}

function ThreadList() {
  const threads = AppActor.useSelector((s) => s.context.threads);
  const selectedId = AppActor.useSelector((s) => s.context.selectedId);
  // More threads are on the server.
  const more = AppActor.useSelector((s) => s.context.cursor !== undefined);
  const place = AppActor.useSelector((s) => s.context.place);
  const { send } = AppActor.useActorRef();
  return (
    <nav aria-label="Threads" className="p-2">
      <div className="flex items-center gap-1 pb-2">
        <Select
          value={place.space}
          onValueChange={(space) =>
            send({ type: "show", place: { ...place, space: space as Space } })
          }
        >
          <SelectTrigger aria-label="Space" size="sm" className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(spaces).map(([space, name]) => (
              <SelectItem key={space} value={space}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Settled"
          aria-pressed={place.settled}
          className="aria-pressed:bg-sidebar-accent"
          onClick={() => send({ type: "show", place: { ...place, settled: !place.settled } })}
        >
          <Archive />
        </Button>
      </div>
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
          ref={whenVisible(() => send({ type: "more" }))}
        />
      )}
    </nav>
  );
}
