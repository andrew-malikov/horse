import type { Profile, Status } from "@domain/thread";
import { type ReactNode, createContext, useContext, useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";

import { StatusAvatar } from "./Avatar";
import { formatLocalTime, formatUntil } from "./format";
import { MarkdownPreview } from "./Markdown";

/** Fetches a user's profile by username; the app provides the backend's. */
export const LookUpUser = createContext<(username: string) => Promise<Profile>>(async () => {
  throw new Error("No backend");
});

const statusName: Record<Status, string> = {
  online: "Online",
  away: "Away",
  dnd: "Do Not Disturb",
  offline: "Offline",
};

/** Opens a quick look at the user from its child, the trigger; fetched on each open, as status changes. */
export function UserCard({ username, children }: { username: string; children: ReactNode }) {
  const lookUp = useContext(LookUpUser);
  // Null when the lookup failed; the last one fetched shows until the new one arrives.
  const [user, setUser] = useState<Profile | null>();
  const time = user?.timeZone && formatLocalTime(user.timeZone);
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) lookUp(username).then(setUser, () => setUser(null));
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent aria-label={`@${username}`} align="start" className="w-72 p-0 text-sm">
        {user === undefined ? (
          <p className="text-muted-foreground animate-pulse p-4">Loading…</p>
        ) : user === null ? (
          <p className="text-muted-foreground p-4">Couldn't load @{username}.</p>
        ) : (
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <StatusAvatar
                user={user}
                className="size-20 rounded-xl text-2xl"
                dot="size-4 ring-popover ring-4"
              />
              <div className="min-w-0">
                <p className="truncate text-base font-semibold">{user.name}</p>
                <p className="text-muted-foreground truncate">@{user.username}</p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {statusName[user.status]}
                  {user.status === "dnd" && user.dndUntil && ` until ${formatUntil(user.dndUntil)}`}
                </p>
              </div>
            </div>
            {(user.position || user.customStatus || user.email || time) && (
              <dl className="bg-muted/50 flex flex-col gap-2.5 rounded-lg p-3">
                {user.position && (
                  <div>
                    <dt className="text-muted-foreground text-xs">Position</dt>
                    <dd>
                      {/* People write "Company | Role"; the parts read apart with a quiet slash. */}
                      {user.position.split("|").map((part, i) => (
                        // oxlint-disable-next-line no-array-index-key -- the parts never reorder
                        <span key={i}>
                          {i > 0 && <span className="text-muted-foreground"> / </span>}
                          {part.trim()}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
                {time && (
                  <div>
                    <dt className="text-muted-foreground text-xs">Local time</dt>
                    <dd>{time}</dd>
                  </div>
                )}
                {user.email && (
                  <div>
                    <dt className="text-muted-foreground text-xs">Email</dt>
                    <dd className="truncate">
                      {/* The app opens new windows, mailto ones too, outside it. */}
                      <a
                        href={`mailto:${user.email}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        {user.email}
                      </a>
                    </dd>
                  </div>
                )}
                {user.customStatus && (
                  <div>
                    <dt className="text-muted-foreground text-xs">Status</dt>
                    <dd className="flex items-center gap-2">
                      {user.customStatus.emoji && (
                        <MarkdownPreview text={`:${user.customStatus.emoji}:`} />
                      )}
                      <span className="min-w-0">{user.customStatus.text}</span>
                    </dd>
                    {user.customStatus.until && (
                      <dd className="text-muted-foreground text-xs">
                        Until {formatUntil(user.customStatus.until)}
                      </dd>
                    )}
                  </div>
                )}
              </dl>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
