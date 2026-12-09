import type { MentionTarget, Status } from "@domain/thread";
import { Users } from "lucide-react";
import { type ReactNode, createContext, useContext, useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";

import { Avatar, StatusAvatar } from "./Avatar";
import { formatLocalTime, formatUntil } from "./format";
import { CustomStatusEmoji } from "./Markdown";

/** The app supplies the lookup for people and groups. */
export const LookUpMention = createContext<(handle: string) => Promise<MentionTarget>>(async () => {
  throw new Error("No backend");
});

const statusName: Record<Status, string> = {
  online: "Online",
  away: "Away",
  dnd: "Do Not Disturb",
  offline: "Offline",
};

/** Opens a quick look from its child, the trigger. Fetches fresh details on each open. */
export function QuickLook({ handle, children }: { handle: string; children: ReactNode }) {
  const lookUp = useContext(LookUpMention);
  // Null when the lookup failed; the last one fetched shows until the new one arrives.
  const [details, setDetails] = useState<MentionTarget | null>();
  const time =
    details && "timeZone" in details && details.timeZone && formatLocalTime(details.timeZone);
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) lookUp(handle).then(setDetails, () => setDetails(null));
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        aria-label={`@${handle}`}
        align="start"
        className="max-w-[calc(100vw-1rem)] rounded-xl p-0 text-sm"
      >
        {details === undefined ? (
          <p className="text-muted-foreground animate-pulse p-4">Loading…</p>
        ) : details === null ? (
          <p className="text-muted-foreground p-4">Couldn't load @{handle}.</p>
        ) : "handle" in details ? (
          <article className="overflow-hidden rounded-[inherit]">
            <header className="bg-muted/35 flex items-center gap-3 border-b p-4">
              <div className="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-lg">
                <Users aria-hidden="true" className="size-5" />
              </div>
              <div className="min-w-0 wrap-anywhere">
                <p className="text-base leading-tight font-semibold">{details.name}</p>
                <p className="text-muted-foreground mt-0.5 text-xs">@{details.handle}</p>
              </div>
            </header>
            <div className="px-4 py-3">
              <p className="text-muted-foreground text-xs font-medium tabular-nums">
                {details.memberCount} {details.memberCount === 1 ? "member" : "members"}
              </p>
              {details.members === undefined ? (
                <p className="text-muted-foreground mt-2 text-xs">Member list unavailable.</p>
              ) : (
                details.members.length > 0 && (
                  <ul
                    aria-label="Group members"
                    className="mt-1 max-h-56 divide-y overflow-y-auto overscroll-contain"
                  >
                    {details.members.map(({ name, username, avatar }) => (
                      <li key={username} className="flex items-center gap-3 py-2">
                        <Avatar name={name} src={avatar} className="size-8 rounded-md text-xs" />
                        <span className="min-w-0 font-medium wrap-anywhere">{name}</span>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </div>
          </article>
        ) : (
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <StatusAvatar
                user={details}
                className="size-20 rounded-xl text-2xl"
                dot="size-4 ring-popover ring-4"
              />
              <div className="min-w-0">
                <p className="truncate text-base font-semibold">{details.name}</p>
                <p className="text-muted-foreground truncate">@{details.username}</p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {statusName[details.status]}
                  {details.status === "dnd" &&
                    details.dndUntil &&
                    ` until ${formatUntil(details.dndUntil)}`}
                </p>
              </div>
            </div>
            {(details.position || details.customStatus || details.email || time) && (
              <dl className="bg-muted/50 flex flex-col gap-2.5 rounded-lg p-3">
                {details.position && (
                  <div>
                    <dt className="text-muted-foreground text-xs">Position</dt>
                    <dd>
                      {/* People write "Company | Role"; the parts read apart with a quiet slash. */}
                      {details.position.split("|").map((part, i) => (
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
                {details.email && (
                  <div>
                    <dt className="text-muted-foreground text-xs">Email</dt>
                    <dd className="truncate">
                      {/* The app opens new windows, mailto ones too, outside it. */}
                      <a
                        href={`mailto:${details.email}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline-offset-2 hover:underline"
                      >
                        {details.email}
                      </a>
                    </dd>
                  </div>
                )}
                {details.customStatus && (
                  <div>
                    <dt className="text-muted-foreground text-xs">Status</dt>
                    <dd className="flex items-center gap-2">
                      <CustomStatusEmoji {...details.customStatus} />
                      <span className="min-w-0">{details.customStatus.text}</span>
                    </dd>
                    {details.customStatus.until && (
                      <dd className="text-muted-foreground text-xs">
                        Until {formatUntil(details.customStatus.until)}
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
