import { settleInterval } from "@domain/settings";
import { AlarmClockOff, Archive, ArchiveRestore, Clock } from "lucide-react";
import { copyItem, type MenuEntry } from "@view/components/ui/context-menu";
import { usePostLink } from "../messages/MessageActions";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { selectedThread, type Page } from "@view/inbox";
import { ThreadBookmark, useSavedPosts } from "../saved/SavedPosts";
import { ThreadSpace } from "../spaces/ThreadSpace";

export function useThreadHeader(chat: Page, name: string) {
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
    <div className="flex shrink-0 items-center @max-[34rem]:[&>button:not(:first-child)]:hidden">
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
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={settle.label}
          title={settle.label}
          onClick={settle.run}
        >
          {place.settled ? <ArchiveRestore /> : <Archive />}
        </Button>
      )}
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
  return { controls, description, items };
}
