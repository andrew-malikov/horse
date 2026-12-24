import { showContextMenu, copyItem } from "@view/components/ui/context-menu";
import type { MentionTarget, Status } from "@domain/thread";
import { ChevronRight, TreePalm } from "lucide-react";
import { type ReactNode, createContext, useContext, useRef, useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";

import { Avatar, StatusDot } from "./Avatar";
import { CopyButton } from "./CopyButton";
import { formatLocalTime, formatUntil } from "./format";
import { CustomStatusEmoji, Markdown } from "./Markdown";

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

function Handle({ name }: { name: string }) {
  const handle = "@" + name;
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-2">
      <span className="truncate">{handle}</span>
      <CopyButton size="icon-xs" label="Copy handle" value={handle} />
    </div>
  );
}

// Pick the roomier side before the small loading state constrains the loaded card.
function cardSide(trigger: HTMLButtonElement) {
  const parent = trigger.closest('[data-slot="popover-content"]')?.getBoundingClientRect();
  if (parent) {
    // Nested cards have the same width as their parent.
    if (window.innerWidth - parent.right >= parent.width + 12) return "right";
    if (parent.left >= parent.width + 12) return "left";
  }
  const rect = trigger.getBoundingClientRect();
  return rect.top > window.innerHeight - rect.bottom ? "top" : "bottom";
}

/** Opens a quick look from its child, the trigger. Fetches fresh details on each open. */
export function QuickLook({ handle, children }: { handle: string; children: ReactNode }) {
  const lookUp = useContext(LookUpMention);
  const trigger = useRef<HTMLButtonElement>(null);
  const [side, setSide] = useState<ReturnType<typeof cardSide>>("bottom");
  const request = useRef<Promise<MentionTarget> | null>(null);
  const [details, setDetails] = useState<MentionTarget | null>();
  const time =
    details && "timeZone" in details && details.timeZone && formatLocalTime(details.timeZone);
  return (
    <Popover
      key={handle}
      onOpenChange={(open) => {
        if (!open) {
          request.current = null;
          return;
        }
        if (trigger.current) setSide(cardSide(trigger.current));
        setDetails(undefined);
        const pending = (request.current = lookUp(handle));
        void pending.then(
          (value) => {
            if (request.current === pending) setDetails(value);
          },
          () => {
            if (request.current === pending) setDetails(null);
          },
        );
      }}
    >
      <PopoverTrigger
        onContextMenu={(event) =>
          showContextMenu(event, [
            { label: "View profile", run: () => trigger.current?.click() },
            copyItem("Copy handle", "@" + handle),
          ])
        }
        ref={trigger}
        asChild
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        aria-label={`@${handle}`}
        align="start"
        side={side}
        sideOffset={side === "right" || side === "left" ? 20 : 4}
        collisionPadding={8}
        className="max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-xl p-0 text-sm"
      >
        {details === undefined ? (
          <p className="text-muted-foreground animate-pulse p-4">Loading…</p>
        ) : details === null ? (
          <p className="text-muted-foreground p-4">Couldn't load @{handle}.</p>
        ) : "handle" in details ? (
          <GroupCard group={details} />
        ) : (
          <div className="flex flex-col gap-3 p-4">
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">{details.name}</p>
              <Handle name={details.username} />
              <p className="text-muted-foreground mt-1 flex items-center gap-1.5 text-xs">
                <StatusDot status={details.status} className="size-2 shrink-0" />
                {statusName[details.status]}
                {details.status === "dnd" &&
                  details.dndUntil &&
                  ` until ${formatUntil(details.dndUntil)}`}
              </p>
            </div>
            {details.onVacation && (
              <div className="bg-muted/50 flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-xs">
                <TreePalm className="size-4" aria-hidden /> On vacation
              </div>
            )}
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
                    <dd className="flex items-center justify-between gap-2">
                      {/* The app opens new windows, mailto ones too, outside it. */}
                      <a
                        href={`mailto:${details.email}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary truncate underline-offset-2 hover:underline"
                      >
                        {details.email}
                      </a>
                      <CopyButton size="icon-xs" label="Copy email" value={details.email} />
                    </dd>
                  </div>
                )}
                {details.customStatus && (
                  <div>
                    <dt className="text-muted-foreground text-xs">
                      Status
                      {details.customStatus.until &&
                        ` until ${formatUntil(details.customStatus.until)}`}
                    </dt>
                    <dd className="flex items-center gap-2">
                      <CustomStatusEmoji {...details.customStatus} />
                      <span className="min-w-0">{details.customStatus.text}</span>
                    </dd>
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

function GroupCard({ group }: { group: Extract<MentionTarget, { handle: string }> }) {
  const { mainGroup, members, memberCount, managedBy, managementUrl } = group;
  return (
    <article className="flex flex-col gap-3 p-4 wrap-anywhere">
      <header>
        <p className="text-base font-semibold">{group.name}</p>
        <Handle name={group.handle} />
      </header>
      {group.description && <Markdown text={group.description} />}
      {mainGroup && (
        <QuickLook handle={mainGroup.handle}>
          <button
            type="button"
            className="bg-muted/50 hover:bg-muted flex items-center justify-between gap-2 rounded-lg p-3 text-left"
          >
            <span>
              <span className="text-muted-foreground block text-xs">Main group</span>
              {mainGroup.name && <span className="block font-medium">{mainGroup.name}</span>}@
              {mainGroup.handle}
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0" />
          </button>
        </QuickLook>
      )}
      {!!group.hierarchy?.length && <p>{group.hierarchy.join(" / ")}</p>}
      {!!group.owners?.length && (
        <Markdown text={"Owned by " + group.owners.map((name) => "@" + name).join(", ")} />
      )}
      <section className="border-t pt-3">
        <p className="text-muted-foreground text-xs font-medium tabular-nums">
          {members && members.length < memberCount && `${members.length} of `}
          {memberCount} {memberCount === 1 ? "member" : "members"}
        </p>
        {members === undefined ? (
          <p className="text-muted-foreground mt-2 text-xs">Member list unavailable.</p>
        ) : (
          members.length > 0 && (
            <ul
              aria-label="Group members"
              className="mt-1 max-h-56 overflow-y-auto overscroll-contain"
            >
              {members.map(({ name, username, avatar }) => (
                <li key={username}>
                  <QuickLook handle={username}>
                    <button
                      className="hover:bg-muted flex w-full items-center gap-1 rounded py-1 text-left"
                      title={name + " @" + username}
                      type="button"
                    >
                      <Avatar
                        name={name}
                        src={avatar}
                        className="mr-1 size-5 rounded-full text-[9px]"
                      />
                      <span className="truncate">{name}</span>{" "}
                      <span className="text-muted-foreground truncate text-xs">@{username}</span>
                    </button>
                  </QuickLook>
                </li>
              ))}
            </ul>
          )
        )}
      </section>
      {(managedBy || managementUrl) && (
        <p className="text-muted-foreground border-t pt-3 text-xs">
          {managedBy && "Managed by "}
          {managementUrl ? (
            <a
              className="text-primary truncate underline-offset-2 hover:underline"
              target="_blank"
              rel="noreferrer"
              href={managementUrl}
            >
              {managedBy || "Manage group"} ↗
            </a>
          ) : (
            managedBy
          )}
        </p>
      )}
    </article>
  );
}
