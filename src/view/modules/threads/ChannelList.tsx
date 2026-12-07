import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { useEffect } from "react";

import { AppActor } from "@view/app-machine";

import { Avatar } from "./Avatar";
import { formatAge } from "./format";

export function ChannelList() {
  const categories = AppActor.useSelector((s) => s.context.channels);
  const channelId = AppActor.useSelector((s) => s.context.channelId);
  const { send } = AppActor.useActorRef();
  // Loads when first shown, and again after a reconnect drops them.
  useEffect(() => {
    if (categories === undefined) send({ type: "channels" });
  }, [categories, send]);
  return (
    <nav aria-label="Channels" className="p-2">
      {categories?.map((category) => (
        <SidebarGroup key={category.name} role="group" aria-label={category.name} className="p-0">
          <SidebarGroupLabel className="uppercase">{category.name}</SidebarGroupLabel>
          <SidebarMenu>
            {category.channels.map((channel) => (
              <SidebarMenuItem key={channel.id}>
                <SidebarMenuButton
                  isActive={channel.id === channelId}
                  aria-current={channel.id === channelId}
                  onClick={() => send({ type: "selectChannel", channelId: channel.id })}
                  className="h-8 gap-2 rounded-lg px-3"
                >
                  <Avatar
                    name={channel.name}
                    src={channel.avatar}
                    className="size-[18px] text-[10px]"
                  />
                  <span className="truncate">{channel.name}</span>
                  <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                    {channel.lastAt > 0 && formatAge(channel.lastAt)}
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </nav>
  );
}
