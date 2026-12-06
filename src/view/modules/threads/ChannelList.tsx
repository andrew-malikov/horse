import { SidebarMenu, SidebarMenuItem } from "@view/components/ui/sidebar";
import { useEffect } from "react";

import { AppActor } from "@view/app-machine";

import { Avatar } from "./Avatar";
import { formatAge } from "./format";

export function ChannelList() {
  const channels = AppActor.useSelector((s) => s.context.channels);
  const { send } = AppActor.useActorRef();
  // Loads when first shown, and again after a reconnect drops them.
  useEffect(() => {
    if (channels === undefined) send({ type: "channels" });
  }, [channels, send]);
  return (
    <nav aria-label="Channels" className="p-2">
      <SidebarMenu>
        {channels?.map((channel) => (
          <SidebarMenuItem
            key={channel.id}
            className="flex h-8 items-center gap-2 rounded-lg px-3 text-sm"
          >
            <Avatar name={channel.name} src={channel.avatar} className="size-[18px] text-[10px]" />
            <span className="truncate">{channel.name}</span>
            <span className="text-muted-foreground ml-auto shrink-0 text-xs">
              {formatAge(channel.lastAt)}
            </span>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </nav>
  );
}
