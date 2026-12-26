import { MessageSquare, Waves, AtSign } from "lucide-react";
import { useState } from "react";

import { AppActor } from "@view/app-machine";
import { pageName, selectedThread } from "@view/inbox";
import { MarkdownPreview } from "../messages/Markdown";
import { copyItem } from "@view/components/ui/context-menu";
import { useChannelActions } from "../channels/ChannelList";
import { ChannelHeader } from "../channels/ChannelHeader";
import { ChannelDetails } from "../channels/ChannelDetails";
import { useThreadHeader } from "../threads/ThreadHeader";
import { Conversation } from "./Conversation";

import type { Deck } from "./deck";
import { ReadingPositions } from "./useHistoryScroller";
import { Pane, PaneStrip, type PanePosition } from "../PaneStrip";

export function ConversationStrip({ deck, visible }: { deck: Deck; visible: boolean }) {
  const { panes, index } = deck;
  return (
    <ReadingPositions value={deck.layout.anchors}>
      <PaneStrip
        deck={deck}
        visible={visible}
        label="Conversations"
        besideChannel={panes[index]?.kind === "thread" && panes[index - 1]?.kind === "channel"}
        empty={
          <p className="text-muted-foreground m-auto text-sm">No conversations in this space.</p>
        }
      >
        {(position) => <ChatPane deck={deck} position={position} />}
      </PaneStrip>
    </ReadingPositions>
  );
}

function ChatPane({ deck, position }: { deck: Deck; position: PanePosition }) {
  const { index, wide } = position;
  const chat = deck.panes[index]!;
  const active = index === deck.index;
  const name = AppActor.useSelector((s) => pageName(s.context, chat)) ?? chat.name ?? chat.id;
  const details = AppActor.useSelector(({ context }) =>
    chat.kind === "thread" ? context.threadDetails[chat.id] : undefined,
  );
  const summary = AppActor.useSelector(({ context }) =>
    selectedThread({ lists: context.lists, page: chat }),
  );
  const root = AppActor.useSelector(({ context }) =>
    chat.kind === "thread" ? context.messages[chat.id]?.find((m) => m.id === chat.id) : undefined,
  );
  const rootText =
    chat.kind === "thread" ? (details?.rootText ?? summary?.text ?? root?.text ?? null) : undefined;
  const emojis = root?.emojis ?? summary?.emojis;
  const title = rootText === undefined ? name : rootText || "Thread in " + name;
  const preview = rootText ? <MarkdownPreview text={rootText} emojis={emojis} /> : title;
  const thread = useThreadHeader(chat, name);
  const channelActions = useChannelActions();
  const channel = AppActor.useSelector(({ context }) =>
    chat.kind === "channel"
      ? context.channels?.flatMap((c) => c.channels).find((c) => c.id === chat.id)
      : undefined,
  );
  const description = channel?.header?.trim();
  const [detailsId, setDetailsId] = useState<string>();
  const [pane, setPane] = useState<HTMLDivElement | null>(null);
  return (
    <Pane
      deck={deck}
      position={position}
      ref={setPane}
      title={title}
      preview={preview}
      icon={chat.kind === "thread" ? MessageSquare : channel?.direct ? AtSign : Waves}
      controls={chat.kind === "thread" && thread.controls}
      description={description && <ChannelHeader text={description} />}
      actions={() =>
        chat.kind === "thread"
          ? thread.items()
          : [
              ...(channel ? channelActions(channel, () => setDetailsId(channel.id)) : []),
              copyItem("Copy channel name", channel?.name ?? name),
            ]
      }
    >
      {channel && detailsId === channel.id && pane && (
        <ChannelDetails
          channel={channel}
          container={pane}
          onClose={() => setDetailsId(undefined)}
        />
      )}
      <Conversation
        id={chat.id}
        name={name}
        link={chat.link ?? null}
        rootText={rootText}
        active={active}
        space={deck.space}
        wide={wide}
      />
    </Pane>
  );
}
