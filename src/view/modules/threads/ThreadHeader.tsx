import type { Message, Place, Thread, ThreadDetails } from "@domain/thread";
import { settleInterval } from "@domain/settings";
import { AlarmClockOff, Archive, ArchiveRestore, Clock, MessageSquare } from "lucide-react";
import { copyItem, type MenuEntry } from "@view/components/ui/context-menu";
import { MarkdownPreview } from "../messages/Markdown";
import { usePostLink } from "../messages/MessageActions";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { selectedThread, type Page } from "@view/inbox";
import { ThreadBookmark, useSavedPosts } from "../saved/SavedPosts";
import { ThreadSpace } from "../spaces/ThreadSpace";

function usePlacementActions(id: string, place?: Place) {
  const { send } = AppActor.useActorRef();
  const interval = AppActor.useSelector((s) => settleInterval(s.context.settings.autoSettleDays));
  const autoSettle = AppActor.useSelector((s) => s.context.settings.autoSettle !== false);
  if (!place) return [];
  const { space, settled, keepOpen } = place;
  const settle = {
    key: "settle",
    icon: settled ? ArchiveRestore : Archive,
    label: settled ? "Unsettle" : "Settle",
    run: () => send({ type: "place", threadId: id, place: { space, settled: !settled } }),
  };
  if (!autoSettle) return [settle];
  return [
    {
      key: "keepOpen",
      icon: keepOpen ? AlarmClockOff : Clock,
      label: keepOpen
        ? `Allow auto-settling after ${interval}`
        : "Disable auto-settling for this thread",
      run: () =>
        send({ type: "place", threadId: id, place: { space, settled, keepOpen: !keepOpen } }),
    },
    settle,
  ];
}

function threadHeading(name: string, details?: ThreadDetails, selected?: Thread, root?: Message) {
  const rootText = details?.rootText ?? selected?.text ?? root?.text ?? null;
  const emojis = root?.emojis ?? selected?.emojis;
  return {
    rootText,
    title: rootText || "Thread in " + name,
    preview: rootText ? <MarkdownPreview text={rootText} emojis={emojis} /> : "Thread",
    icon: MessageSquare,
  };
}

export function useThreadHeader(chat: Page, name: string) {
  const { send } = AppActor.useActorRef();
  const { id } = chat;
  const selected = AppActor.useSelector(({ context }) =>
    selectedThread({ lists: context.lists, page: chat }),
  );
  const details = AppActor.useSelector(({ context }) => context.threadDetails[id]);
  const root = AppActor.useSelector(({ context }) =>
    chat.kind === "thread" ? context.messages[id]?.find((m) => m.id === id) : undefined,
  );
  const channelId = AppActor.useSelector(
    ({ context }) => context.messages[id]?.find((m) => m.channelId)?.channelId,
  );
  const place = selected ?? details?.place;
  const replies = selected?.replies ?? details?.replies;
  const { ids, pending, change } = useSavedPosts();
  const postLink = usePostLink();
  const placement = usePlacementActions(id, place);
  const openChannel = channelId
    ? () =>
        send({
          type: "selectChannel",
          channelId,
          link: { kind: "channel", id: channelId, name },
        })
    : undefined;
  function items(): MenuEntry[] {
    const link = postLink(id, channelId);
    const saved = ids?.has(id);
    return [
      openChannel && { label: "Open channel", run: openChannel },
      {
        label: saved ? "Unsave thread" : "Save thread",
        disabled: !ids || pending,
        run: () => void change([id], !saved),
      },
      ...placement,
      "separator",
      link ? copyItem("Copy thread link", link) : undefined,
      copyItem("Copy channel name", name),
    ];
  }
  const controls = (
    <div className="flex shrink-0 items-center @max-[34rem]:[&>button:not(:first-child)]:hidden">
      {(details || place) && <ThreadSpace threadId={id} place={place} />}
      {placement.map(({ key, label, run, icon: Icon }) => (
        <Button
          key={key}
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          title={label}
          onClick={run}
        >
          <Icon />
        </Button>
      ))}
      <ThreadBookmark id={id} />
    </div>
  );
  const description = (
    <div className="text-muted-foreground flex items-center gap-1.5 px-5 pb-2 text-xs">
      {openChannel ? (
        <button
          type="button"
          title={name}
          className="electrobun-webkit-app-region-no-drag truncate hover:underline"
          onClick={openChannel}
        >
          {name}
        </button>
      ) : (
        <span className="truncate" title={name}>
          {name}
        </span>
      )}
      {replies !== undefined && (
        <small className="shrink-0 text-xs tabular-nums before:mr-1.5 before:content-['·']">
          {replies === 0 ? "1 message" : `${replies + 1} messages`}
        </small>
      )}
    </div>
  );
  const heading = chat.kind === "thread" ? threadHeading(name, details, selected, root) : undefined;
  return { controls, description, items, root, heading };
}
