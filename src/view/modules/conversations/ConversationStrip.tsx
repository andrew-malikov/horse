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
import { ThreadWidthButton, ThreadWidthHandle, useThreadWidths } from "./ThreadWidth";
import { Conversation } from "./Conversation";

import type { Deck } from "./deck";
import { ReadingPositions } from "./useHistoryScroller";
import { Pane, PaneStrip, type PanePosition } from "../PaneStrip";

export function ConversationStrip({ deck, visible }: { deck: Deck; visible: boolean }) {
  const { panes, index } = deck;
  const { widths, preview, setPreview, resize } = useThreadWidths();
  const [agent, setAgent] = useState<string>();
  return (
    <ReadingPositions value={deck.layout.anchors}>
      <PaneStrip
        deck={deck}
        visible={visible}
        companionId={agent}
        widths={panes.some((p) => p.kind === "thread") ? widths : undefined}
        resizing={!!preview}
        label="Conversations"
        besideChannel={panes[index]?.kind === "thread" && panes[index - 1]?.kind === "channel"}
        empty={
          <p className="text-muted-foreground m-auto text-sm">No conversations in this space.</p>
        }
      >
        {(position) => {
          const chat = panes[position.index]!;
          const resizable = chat.kind === "thread" && position.wide && !position.paired;
          function change(width?: number) {
            resize(chat.id, width);
            deck.select(chat.id, false);
          }
          return (
            <>
              <ChatPane
                deck={deck}
                position={position}
                agent={agent}
                setAgent={setAgent}
                widthButton={
                  resizable && (
                    <ThreadWidthButton
                      position={position}
                      custom={widths[chat.id] !== undefined}
                      resize={change}
                    />
                  )
                }
              />
              {resizable && (
                <ThreadWidthHandle
                  position={position}
                  label={"Resize thread " + (position.index + 1)}
                  preview={(width) =>
                    setPreview(width === undefined ? undefined : { id: chat.id, width })
                  }
                  resize={change}
                />
              )}
            </>
          );
        }}
      </PaneStrip>
    </ReadingPositions>
  );
}

function ChatPane({
  deck,
  position,
  agent,
  setAgent,
  widthButton,
}: {
  deck: Deck;
  position: PanePosition;
  agent?: string;
  widthButton: React.ReactNode;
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
      controls={
        chat.kind === "thread" && (
          <>
            {thread.controls}
            {widthButton}
          </>
        )
      }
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
    </Pane>
  );
}
