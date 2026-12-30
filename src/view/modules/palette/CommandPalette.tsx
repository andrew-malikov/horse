import {
  Archive,
  Bookmark,
  Clock,
  FilePenLine,
  ArchiveRestore,
  FolderInput,
  GitPullRequest,
  Rocket,
  Search,
  Settings,
} from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";

import { isChatZone } from "@domain/settings";
import { parseMR } from "@domain/reviews";
import { doublePress } from "@shared/double-press";
import { selectedThread } from "@view/inbox";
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

function pageDetails(page: Page, canSearch: boolean) {
  if (!page || page === "commands") return { page, shouldFilter: true };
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
  onSettings: (section?: "appearance" | "gitlab") => void;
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
  const openSettings = run(onSettings);
  const showSettings = useEffectEvent(openSettings);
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
        <CommandList className="max-h-[min(65vh,32rem)]">
          <CommandEmpty>No results.</CommandEmpty>
          {page === "commands" && !typed && canSearch && (
            <FrequentThreads frequentThreads={backend.frequentThreads} onOpen={close} />
          )}
          {threadCommands.length > 0 && (
            <CommandGroup heading="Thread">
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
          {canSearch && (
            <CommandGroup heading="Threads">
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
                <Search />
                Find channels
              </CommandItem>
            </CommandGroup>
          )}
          <CommandGroup heading="Horse">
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
        </CommandList>
        {canSearch && (
          <div className="border-t p-1">
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start"
              onClick={() => setPage("search")}
            >
              <Search />
              Search Mattermost
              {typed && <CommandShortcut aria-hidden>Tab</CommandShortcut>}
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <CommandDialog
      open={page !== null}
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
          onSettings={run(() => onSettings("gitlab"))}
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
