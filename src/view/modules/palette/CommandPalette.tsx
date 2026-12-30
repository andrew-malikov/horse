import {
  Archive,
  Bookmark,
  Clock,
  FilePenLine,
  ArchiveRestore,
  FolderInput,
  GitPullRequest,
  Hash,
  Rocket,
  Search,
  Settings,
} from "lucide-react";
import { defaultFilter } from "cmdk";
import { useEffect, useEffectEvent, useState } from "react";

import { isChatZone } from "@domain/settings";
import { parseMR } from "@domain/reviews";
import { doublePress } from "@shared/double-press";
import { selectedThread } from "@view/inbox";
import { scribbleLine } from "@view/lib/scribble";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@view/components/ui/command";
import type { SettingsPage } from "../settings/SettingsDialog";
import { ThreadCollection } from "./ThreadCollection";
import { Scheduled } from "./Scheduled";
import { GlobalSearch } from "./GlobalSearch";
import { FrequentThreads } from "./FrequentThreads";
import { Reviews } from "./Reviews";

type Page =
  | "commands"
  | "reviews"
  | "search"
  | "Saved"
  | "Drafts"
  | "Scheduled"
  | { threadId: string }
  | null;

function filterCommands(value: string, search: string, keywords?: string[]) {
  if (!value.startsWith("frequent:")) return defaultFilter(value, search, keywords);
  // Thread IDs distinguish posts in the same channel, but shouldn't match the query.
  const preview = keywords?.join(" ").toLowerCase() ?? "";
  const words = search.trim().toLowerCase().split(/\s+/);
  return words.every((word) => preview.includes(word)) ? 0.1 : 0;
}

function pageDetails(page: Page, canSearch: boolean) {
  if (!page || page === "commands") return { page, shouldFilter: true, filter: filterCommands };
  if (typeof page === "object")
    return {
      page,
      title: "Move thread",
      description: "Choose a destination space.",
      shouldFilter: true,
    };
  if (page === "reviews") return { page, title: "Send MR to review", shouldFilter: false };
  if (!canSearch) return { page: "commands" as const, shouldFilter: true };
  if (page === "search")
    return {
      page,
      title: "Search Mattermost",
      description:
        "Search messages, channels, and people. Type a colon for filters. Escape returns to commands.",
      shouldFilter: false,
    };
  return {
    page,
    title: page,
    description: "Search or select items. Escape returns to commands.",
    shouldFilter: false,
  };
}

function useThreadCommands(close: () => void, move: (threadId: string) => void) {
  const thread = AppActor.useSelector((s) => selectedThread(s.context));
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const { send } = AppActor.useActorRef();
  if (!thread) return [];

  const commands = [
    {
      key: "S",
      label: thread.settled ? "Unsettle" : "Settle",
      Icon: thread.settled ? ArchiveRestore : Archive,
      run: () => {
        close();
        send({
          type: "place",
          threadId: thread.id,
          place: { space: thread.space, settled: !thread.settled },
        });
      },
    },
  ];
  if (spaces.some((space) => space.id !== thread.space))
    commands.push({ key: "M", label: "Move", Icon: FolderInput, run: () => move(thread.id) });
  return commands;
}

/** Opens on a double Shift press. */
export function CommandPalette({
  backend,
  onSettings,
  onDraft,
}: {
  backend: Backend;
  onSettings: (page: SettingsPage) => void;
  onDraft: (draft: { channelId: string; text: string }) => void;
}) {
  const [page, setPage] = useState<Page>(null);
  const [command, setCommand] = useState("");
  const server = AppActor.useSelector((s) => s.context.settings.gitlabServer);
  const canManageScheduled = AppActor.useSelector(
    (s) => s.context.canSchedule && !isChatZone(s.context.settings.server),
  );
  const canSearch = AppActor.useSelector((s) => s.context.me !== null && s.matches("ready"));
  const { send } = AppActor.useActorRef();
  const { page: activePage, ...details } = pageDetails(page, canSearch);

  useEffect(() => {
    let pressed = doublePress(400);
    const reset = () => {
      pressed = doublePress(400);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Shift") reset();
      else if (!event.repeat && pressed()) setPage((current) => current ?? "commands");
    };
    addEventListener("keydown", onKeyDown);
    addEventListener("pointerdown", reset, true);
    return () => {
      removeEventListener("keydown", onKeyDown);
      removeEventListener("pointerdown", reset, true);
    };
  }, []);

  const close = () => {
    setPage(null);
    setCommand("");
  };
  const run = (action: () => void) => () => {
    close();
    action();
  };
  const openSettings = run(() => onSettings({ fromCommand: true }));
  const showSettings = useEffectEvent(() => {
    if (page === null) onSettings({});
    else openSettings();
  });
  useEffect(
    () =>
      backend.subscribe((event) => {
        if (event.type !== "menu") return;
        if (event.command === "settings") showSettings();
        else setPage("commands");
      }),
    [backend],
  );

  const threadCommands = useThreadCommands(close, (threadId) => setPage({ threadId }));

  function renderCommands() {
    const typed = command.trim();
    const [shortcutPrefix, shiftedPrefix] = navigator.platform.startsWith("Mac")
      ? ["⌘", "⌘⇧"]
      : ["Ctrl+", "Ctrl+Shift+"];

    return (
      <>
        <CommandInput
          placeholder="Type a command…"
          value={command}
          onValueChange={(value) => {
            setCommand(value);
            if (canSearch && server && parseMR(server, value.trim())) setPage("reviews");
          }}
          onKeyDown={(event) => {
            if (
              canSearch &&
              typed &&
              event.key === "Tab" &&
              !event.shiftKey &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              setPage("search");
            }
          }}
          autoFocus
        />
        <CommandList className="command-actions scroll-fade @container max-h-[min(27.25rem,calc(100dvh-9rem))]">
          <CommandEmpty className="grid justify-items-center gap-3 py-8 text-sm text-muted-foreground">
            <svg
              aria-hidden="true"
              viewBox="0 0 180 55"
              className="w-40 fill-none stroke-current stroke-[1.5] opacity-40"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={scribbleLine(4, 34, [23, 19])} />
              <path strokeDasharray="3 5" d="M62 33C114 28 100 2 86 14S91 63 135 31" />
              <path d="M134 23 174 8 162 40 149 31 141 37 143 29Z M143 29 174 8 149 31 141 37" />
            </svg>
            No matches
          </CommandEmpty>
          {threadCommands.length > 0 && (
            <CommandGroup heading="This thread">
              {threadCommands.map(({ label, key, Icon, run: execute }) => (
                <CommandItem
                  key={key}
                  value={label}
                  aria-keyshortcuts={`Meta+Shift+${key} Control+Shift+${key}`}
                  onSelect={execute}
                >
                  <Icon />
                  {label}
                  <CommandShortcut aria-hidden>
                    {shiftedPrefix}
                    {key}
                  </CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup heading="Workflows">
            <CommandItem onSelect={close}>
              <Rocket />
              Deploy
            </CommandItem>
            {canSearch && (
              <CommandItem
                keywords={["GitLab", "merge request", "presets"]}
                onSelect={() => {
                  setCommand("");
                  setPage("reviews");
                }}
              >
                <GitPullRequest />
                Send MR to review
              </CommandItem>
            )}
          </CommandGroup>
          <CommandGroup heading="Go to">
            {canSearch && (
              <>
                <CommandItem onSelect={() => setPage("Saved")}>
                  <Bookmark />
                  Saved
                </CommandItem>
                <CommandItem onSelect={() => setPage("Drafts")}>
                  <FilePenLine />
                  Drafts
                </CommandItem>
                {canManageScheduled && (
                  <CommandItem onSelect={() => setPage("Scheduled")}>
                    <Clock />
                    Scheduled
                  </CommandItem>
                )}
                <CommandItem
                  keywords={["discover", "join"]}
                  onSelect={() => {
                    setCommand(":channel ");
                    setPage("search");
                  }}
                >
                  <Hash />
                  Find channels
                </CommandItem>
              </>
            )}
            <CommandItem
              value="Settings"
              aria-keyshortcuts="Meta+, Control+,"
              onSelect={openSettings}
            >
              <Settings />
              Settings
              <CommandShortcut aria-hidden>{shortcutPrefix},</CommandShortcut>
            </CommandItem>
          </CommandGroup>
          {page === "commands" && canSearch && (
            <FrequentThreads frequentThreads={backend.frequentThreads} onOpen={close} />
          )}
        </CommandList>
        {canSearch && (
          <Button
            type="button"
            variant="ghost"
            className="mt-1.5 w-full justify-start gap-2.5 bg-foreground/6 text-[13px] font-normal text-muted-foreground hover:bg-foreground/10 has-[>svg]:px-2.5"
            onKeyDown={(event) => {
              if (event.key === "Enter") event.stopPropagation();
            }}
            onClick={() => setPage("search")}
          >
            <Search />
            Search Mattermost
            {typed && <CommandShortcut aria-hidden>Tab</CommandShortcut>}
          </Button>
        )}
      </>
    );
  }

  return (
    <CommandDialog
      open={page !== null}
      className={
        page === "commands" ? "top-[max(1rem,calc(50dvh-17rem))] translate-y-0" : undefined
      }
      onOpenChange={(open) => {
        if (!open) close();
      }}
      {...details}
      onCommandKeyDown={
        page === "commands"
          ? (event) => {
              if (
                event.defaultPrevented ||
                event.repeat ||
                event.altKey ||
                event.nativeEvent.isComposing ||
                (!event.metaKey && !event.ctrlKey)
              )
                return;
              const action = event.shiftKey
                ? threadCommands.find(({ key }) => key.toLowerCase() === event.key.toLowerCase())
                    ?.run
                : event.key === ","
                  ? openSettings
                  : undefined;
              if (!action) return;
              event.preventDefault();
              action();
            }
          : undefined
      }
      onEscapeKeyDown={(event) => {
        if (details.shouldFilter) return;
        event.preventDefault();
        if (page === "reviews") setCommand("");
        setPage("commands");
      }}
    >
      {page === "reviews" ? (
        <Reviews
          reviews={backend.reviews}
          users={backend.users}
          server={server}
          initialUrl={command}
          onSettings={run(() => onSettings({ fromCommand: true, section: "gitlab" }))}
          onDraft={(draft) => {
            onDraft(draft);
            close();
          }}
        />
      ) : activePage === "Scheduled" ? (
        <Scheduled backend={backend} onOpen={close} />
      ) : activePage === "Saved" || activePage === "Drafts" ? (
        <ThreadCollection
          kind={activePage}
          backend={backend}
          onOpen={close}
          onBack={() => setPage("commands")}
        />
      ) : activePage === "search" ? (
        <GlobalSearch
          initialQuery={command}
          search={backend.search}
          searchValues={backend.searchValues}
          onSelect={(result) => {
            close();
            send({ type: "openSearchResult", result });
          }}
        />
      ) : activePage && typeof activePage === "object" ? (
        <MoveThread threadId={activePage.threadId} close={close} />
      ) : (
        renderCommands()
      )}
    </CommandDialog>
  );
}

function MoveThread({ threadId, close }: { threadId: string; close: () => void }) {
  const { send } = AppActor.useActorRef();
  const thread = AppActor.useSelector((s) => selectedThread(s.context));
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const movingThread = thread?.id === threadId ? thread : undefined;
  const source = spaces.find((space) => space.id === movingThread?.space);
  const destinations = spaces.filter((space) => space.id !== movingThread?.space);
  return (
    <>
      <CommandInput placeholder="Search destinations…" autoFocus />
      {source && <p className="px-4 pt-3 text-xs text-muted-foreground">From {source.name}</p>}
      <CommandList>
        <CommandEmpty>
          {movingThread ? "No matching spaces." : "Thread is no longer selected."}
        </CommandEmpty>
        <CommandGroup heading="To">
          {movingThread &&
            destinations.map(({ id: space, name }) => (
              <CommandItem
                key={space}
                value={space}
                keywords={[name]}
                onSelect={() => {
                  close();
                  send({
                    type: "place",
                    threadId: movingThread.id,
                    place: { space, settled: false },
                  });
                }}
              >
                <FolderInput />
                {name}
                {hidden.includes(space) && " (hidden)"}
              </CommandItem>
            ))}
        </CommandGroup>
      </CommandList>
    </>
  );
}
