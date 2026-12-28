import type { Profile, Status } from "@domain/thread";

import { Avatar as AvatarRoot, AvatarFallback, AvatarImage } from "@view/components/ui/avatar";
import { cn } from "@view/lib/tw";

import { hue } from "./format";

function initialsStyle(name: string) {
  const h = hue(name);
  return { color: `oklch(0.7 0.17 ${h})`, background: `oklch(0.7 0.17 ${h} / 15%)` };
}

/** A picture with initials as a fallback. */
export function Avatar({
  name,
  src,
  accent,
  onLoad,
  className,
}: {
  name: string;
  src?: string;
  accent?: boolean;
  onLoad?: (image: HTMLImageElement) => void;
  className?: string;
}) {
  const words = name.match(/[\p{L}\p{N}]\S*/gu) ?? [];
  const initials =
    words.length > 1
      ? [Array.from(words[0]!)[0], Array.from(words.at(-1)!)[0]].join("")
      : Array.from(words[0] ?? name)
          .slice(0, 2)
          .join("");
  // Decorative: the name is always shown next to it.
  return (
    <AvatarRoot aria-hidden className={cn("rounded-[25%]", className)}>
      <AvatarImage
        onLoad={(event) => onLoad?.(event.currentTarget)}
        src={src}
        alt=""
        className="object-cover"
      />
      <AvatarFallback
        className="rounded-none bg-accent text-[length:inherit] font-bold text-accent-foreground"
        style={accent ? undefined : initialsStyle(name)}
      >
        {initials.toUpperCase()}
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
  user: Pick<Profile, "name" | "avatar" | "status">;
  className: string;
  dot: string;
}) {
  return (
    <span
      className="relative inline-flex shrink-0"
      title={user.status === "dnd" ? "Do not disturb" : user.status}
    >
      <Avatar name={user.name} src={user.avatar} className={className} />
      <StatusDot
        status={user.status}
        className={cn("absolute -right-0.5 -bottom-0.5 ring-2", dot)}
      />
    </span>
  );
}
