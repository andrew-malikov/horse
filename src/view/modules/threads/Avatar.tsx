import type { Profile, Status } from "@domain/thread";

import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "@view/components/ui/avatar";
import { cn } from "@view/lib/tw";

import { hue } from "./format";

/** A picture, or the name's initials on a color of its own when there is none or it fails to load. */
export function Avatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string;
  className?: string;
}) {
  const h = hue(name);
  // Decorative: the name is always shown next to it.
  return (
    <AvatarRoot aria-hidden className={cn("rounded", className)}>
      <AvatarImage src={src} alt="" className="object-cover" />
      <AvatarFallback
        className="rounded-none text-[length:inherit] font-bold"
        style={{ color: `oklch(0.7 0.17 ${h})`, background: `oklch(0.7 0.17 ${h} / 15%)` }}
      >
        {name.slice(0, 2).toUpperCase()}
      </AvatarFallback>
    </AvatarRoot>
  );
}

const statusColor: Record<Status, string> = {
  online: "bg-green-600",
  away: "bg-amber-500",
  dnd: "bg-red-600",
  offline: "bg-popover border-2 border-muted-foreground",
};

export function StatusDot({ status, className }: { status: Status; className: string }) {
  return <span aria-hidden className={cn("rounded-full", statusColor[status], className)} />;
}

/** The user's picture with their status as a dot on its corner; screen readers get the status elsewhere. */
export function StatusAvatar({
  user,
  className,
  dot,
}: {
  user: Profile;
  className: string;
  dot: string;
}) {
  return (
    <span className="relative inline-flex">
      <Avatar name={user.name} src={user.avatar} className={className} />
      <StatusDot
        status={user.status}
        className={cn("absolute -right-0.5 -bottom-0.5 ring-2", dot)}
      />
    </span>
  );
}
