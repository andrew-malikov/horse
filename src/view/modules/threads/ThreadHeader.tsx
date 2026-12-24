import { settleInterval } from "@domain/settings";
import { AlarmClockOff, Archive, ArchiveRestore, Clock } from "lucide-react";
import { copyItem, showContextMenu, type MenuEntry } from "@view/components/ui/context-menu";
import { usePostLink } from "../messages/MessageActions";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { selectedThread, type Page } from "@view/inbox";
import { ThreadBookmark, useSavedPosts } from "../saved/SavedPosts";
import { ThreadSpace } from "../spaces/ThreadSpace";

export function ThreadHeader({ chat, name }: { chat: Page; name: string }) {
  const { controls, items } = useThreadHeader(chat, name, false);
  return (
    <div className="contents" onContextMenu={(event) => showContextMenu(event, items())}>
      {controls}
    </div>
  );
}

export function useThreadHeader(chat: Page, name: string, compact: boolean) {
  const { send } = AppActor.useActorRef();
  const { id } = chat;
  const selected = AppActor.useSelector(({ context }) =>
    selectedThread({ lists: context.lists, page: chat }),
  );
  const details = AppActor.useSelector(({ context }) => context.threadDetails[id]);
  const channelId = AppActor.useSelector(
    ({ context }) => context.messages[id]?.find((m) => m.channelId)?.channelId,
  );
  const place = selected ?? details?.place;
  const replies = selected?.replies ?? details?.replies;
  const { ids, pending, change } = useSavedPosts();
  const postLink = usePostLink();
  const interval = AppActor.useSelector((s) => settleInterval(s.context.settings.autoSettleDays));
  const autoSettle = AppActor.useSelector((s) => s.context.settings.autoSettle !== false);
  const openChannel = channelId
    ? () =>
        send({
          type: "selectChannel",
          channelId,
          link: { kind: "channel", id: channelId, name },
        })
    : undefined;
  const keepOpen = place &&
    autoSettle && {
      label: place.keepOpen
        ? `Allow auto-settling after ${interval}`
        : "Disable auto-settling for this thread",
      run: () =>
        send({
          type: "place",
          threadId: id,
          place: { space: place.space, settled: place.settled, keepOpen: !place.keepOpen },
        }),
    };
  const settle = place && {
    label: place.settled ? "Unsettle" : "Settle",
    run: () =>
      send({ type: "place", threadId: id, place: { space: place.space, settled: !place.settled } }),
  };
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
      keepOpen,
      settle,
      "separator",
      link ? copyItem("Copy thread link", link) : undefined,
      copyItem("Copy channel name", name),
    ];
  }
  const controls = (
    <>
      <div
        className={
          compact
            ? "order-last ml-auto flex shrink-0 items-center"
            : "electrobun-webkit-app-region-no-drag mr-2 flex shrink-0 items-center"
        }
      >
        {(details || place) && <ThreadSpace threadId={id} place={place} />}
        {keepOpen && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={keepOpen.label}
            title={keepOpen.label}
            onClick={keepOpen.run}
          >
            {place.keepOpen ? <AlarmClockOff /> : <Clock />}
          </Button>
        )}
        {settle && (
          <Button variant="ghost" size="icon-sm" aria-label={settle.label} onClick={settle.run}>
            {place.settled ? <ArchiveRestore /> : <Archive />}
          </Button>
        )}
        <ThreadBookmark id={id} />
      </div>
      <div
        className={
          compact ? "text-muted-foreground flex max-w-48 shrink-0 items-center text-xs" : "contents"
        }
      >
        {openChannel ? (
          <button
            type="button"
            className="electrobun-webkit-app-region-no-drag truncate hover:underline"
            onClick={openChannel}
          >
            {name}
          </button>
        ) : (
          <span className="truncate">{name}</span>
        )}
        {replies !== undefined && (
          <small
            className={
              compact
                ? "ml-2 shrink-0 text-xs"
                : "text-muted-foreground ml-2 shrink-0 font-normal @max-[30rem]:sr-only"
            }
          >
            {replies + 1} messages
          </small>
        )}
      </div>
    </>
  );
  return { controls, items };
}
