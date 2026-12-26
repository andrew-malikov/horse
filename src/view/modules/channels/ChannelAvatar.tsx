import type { ListedChannel } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { Avatar, StatusAvatar } from "../messages/Avatar";

export function ChannelAvatar({
  channel,
  large = false,
}: {
  channel: ListedChannel;
  large?: boolean;
}) {
  const status = AppActor.useSelector(
    (s) => channel.contactId && s.context.presence[channel.contactId],
  );
  const className = large ? "size-9 shrink-0" : "size-[18px] text-[10px]";
  if (!status)
    return (
      <Avatar
        name={channel.name}
        src={channel.avatar}
        accent={!channel.contactId}
        className={className}
      />
    );
  return (
    <StatusAvatar
      user={{ name: channel.name, avatar: channel.avatar, status }}
      className={className}
      dot={large ? "size-3 ring-sidebar" : "size-2 ring-1 ring-sidebar"}
    />
  );
}
