import { MessageSkeleton } from "./Loading";
import { MessageSquare } from "lucide-react";
import { ThreadAgent, ThreadAgentButton } from "../agent/ThreadAgent";
import type { LexicalEditor } from "lexical";
import { useRef, useState } from "react";

import { AppActor } from "@view/app-machine";
import { pageName, selectedThread } from "@view/inbox";
import { MarkdownPreview } from "../messages/Markdown";
import { copyItem } from "@view/components/ui/context-menu";
import { useChannelActions } from "../channels/ChannelList";
import { ChannelHeader } from "../channels/ChannelHeader";
import { ChannelDetails } from "../channels/ChannelDetails";
import { useThreadHeader } from "../threads/ThreadHeader";
import { Conversation } from "./Conversation";
import { PaperPlane } from "./PaperPlane";

import { isChannelSpace, type Deck } from "./deck";
import { ReadingPositions } from "./useHistoryScroller";
import { Pane, PaneStrip, type PanePosition } from "../PaneStrip";

export function ConversationStrip({ deck, visible }: { deck: Deck; visible: boolean }) {
  const { panes, index } = deck;
  const [agent, setAgent] = useState<string>();
  return (
    <ReadingPositions value={deck.layout.anchors}>
      <PaneStrip
        deck={deck}
        visible={visible}
        companionId={agent}
        kindAt={(i) => panes[i]!.kind}
        label="Conversations"
        besideChannel={panes[index]?.kind === "thread" && panes[index - 1]?.kind === "channel"}
        empty={
          deck.loading ? (
            <div className="workspace-pane flex flex-1 flex-col">
              <MessageSkeleton thread={!isChannelSpace(deck.space)} className="flex-1" />
            </div>
          ) : (
            <p className="text-muted-foreground m-auto text-sm">No conversations in this space.</p>
          )
        }
      >
        {(position) => (
          <ChatPane deck={deck} position={position} agent={agent} setAgent={setAgent} />
        )}
      </PaneStrip>
    </ReadingPositions>
  );
}

function ChatPane({
  deck,
  position,
  agent,
  setAgent,
}: {
  deck: Deck;
  position: PanePosition;
  agent?: string;
  setAgent: (id?: string) => void;
}) {
  const { index, wide } = position;
  const chat = deck.panes[index]!;
  const active = index === deck.index;
  const { send } = AppActor.useActorRef();
  const editor = useRef<LexicalEditor | null>(null);
  const open = chat.kind === "thread" && agent === chat.id;
  const [expanded, expand] = useState(false);
  const [source, setSource] = useState<string>();
  function close() {
    setAgent(undefined);
    expand(false);
    setSource(undefined);
  }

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
  const preview = rootText ? (
    <MarkdownPreview text={rootText} emojis={emojis} />
  ) : chat.kind === "thread" ? (
    "Thread"
  ) : undefined;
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
      className={active && wide ? "selected-conversation" : undefined}
      ref={setPane}
      expanded={open && expanded}
      attachment={
        chat.kind === "thread" && (
          <ThreadAgentButton
            open={open}
            paired={position.paired}
            onClick={() => {
              if (open) close();
              else {
                expand(false);
                setAgent(chat.id);
              }
            }}
          />
        )
      }
      companion={
        open && (
          <ThreadAgent
            threadId={chat.id}
            paired={position.paired}
            expanded={expanded}
            expand={expand}
            close={close}
            editor={editor}
            onSource={(messageId) => {
              expand(false);
              setSource(messageId);
              send({
                type: "select",
                threadId: chat.id,
                space: deck.space,
                name,
                link: { kind: "thread", id: chat.id, name, messageId },
              });
            }}
          />
        )
      }
      title={title}
      preview={preview}
      icon={chat.kind === "thread" ? MessageSquare : undefined}
      controls={chat.kind === "thread" && thread.controls}
      description={
        chat.kind === "thread"
          ? thread.description
          : description && <ChannelHeader text={description} />
      }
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
        paneIndex={index}
        id={chat.id}
        threadEditor={editor}
        docked={open && !position.paired}
        source={open ? source : undefined}
        onAskThread={setAgent}
        name={name}
        link={chat.link ?? null}
        rootText={rootText}
        active={active}
        space={deck.space}
        wide={wide}
      />
      {root && !open && <PaperPlane index={index} />}
    </Pane>
  );
}
