import { settleInterval } from "@domain/settings";
import { AlarmClockOff, Archive, ArchiveRestore, Clock } from "lucide-react";
import type { Place } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { selectedThread, type Page } from "@view/inbox";
import { ThreadBookmark } from "../saved/SavedPosts";
import { ThreadSpace } from "../spaces/ThreadSpace";

export function ThreadHeader({
  chat,
  name,
  compact = false,
}: {
  chat: Page;
  name: string;
  compact?: boolean;
}) {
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
  return (
    <>
      <div
        className={
          compact
            ? "order-last ml-auto flex shrink-0 items-center"
            : "electrobun-webkit-app-region-no-drag mr-2 flex shrink-0 items-center"
        }
      >
        {(details || place) && <ThreadSpace threadId={id} place={place} />}
        {place && <SettleButton threadId={id} place={place} />}
        <ThreadBookmark id={id} />
      </div>
      <div
        className={
          compact ? "text-muted-foreground flex max-w-48 shrink-0 items-center text-xs" : "contents"
        }
      >
        {channelId ? (
          <button
            type="button"
            className="electrobun-webkit-app-region-no-drag truncate hover:underline"
            onClick={() =>
              send({
                type: "selectChannel",
                channelId,
                link: { kind: "channel", id: channelId, name },
              })
            }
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
}

function SettleButton({ threadId, place }: { threadId: string; place: Place }) {
  const { send } = AppActor.useActorRef();
  const interval = AppActor.useSelector((s) => settleInterval(s.context.settings.autoSettleDays));
  const autoSettle = AppActor.useSelector((s) => s.context.settings.autoSettle !== false);
  const label = place.keepOpen
    ? `Allow auto-settling after ${interval}`
    : "Disable auto-settling for this thread";
  return (
    <>
      {autoSettle && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          title={label}
          onClick={() =>
            send({
              type: "place",
              threadId,
              place: { space: place.space, settled: place.settled, keepOpen: !place.keepOpen },
            })
          }
        >
          {place.keepOpen ? <AlarmClockOff /> : <Clock />}
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={place.settled ? "Unsettle" : "Settle"}
        onClick={() =>
          send({
            type: "place",
            threadId,
            place: { space: place.space, settled: !place.settled },
          })
        }
      >
        {place.settled ? <ArchiveRestore /> : <Archive />}
      </Button>
    </>
  );
}
