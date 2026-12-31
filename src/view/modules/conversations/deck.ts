import { useLayoutEffect, useMemo, useState } from "react";
import type { Preferences } from "@domain/settings";
import { guest, type Space } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import {
  listKey,
  recentChannels,
  selectedThread,
  type Anchor,
  type Lists,
  type Page,
} from "@view/inbox";
import { PaneLayout, reconcile, usePanes } from "../panes";
import { arrangeChannels } from "../channels/channel-order";

export type Chat = Extract<Page, { kind: "thread" | "channel" }>;
export const recent = { id: "recent-channels", name: "Recent" };
export const channels = { id: "channels", name: "Channels" };
export const isChannelSpace = (space: string) => space === recent.id || space === channels.id;

// Session-local view state. Drafts are owned by the conversation, never the layout.
class Layout extends PaneLayout<Chat> {
  query = "";
  readonly anchors = new Map<string, Anchor | null>();
  filter(query: string) {
    this.query = query;
  }
}

function visibleTabs(
  spaces: Space[],
  lists: Lists,
  { hidden, hideEmpty, settledSpaces }: Preferences,
) {
  const visible = spaces.filter(({ id }) => {
    if (hidden.includes(id)) return false;
    const list = lists[id];
    const archive = settledSpaces.includes(id) && lists[listKey(id, true)];
    return (
      !hideEmpty ||
      !list ||
      list.failed ||
      list.listing ||
      list.threads.length > 0 ||
      (archive && (archive.listing || archive.failed || archive.threads.length > 0))
    );
  });
  return hidden.includes(recent.id) ? [channels, ...visible] : [recent, channels, ...visible];
}

function activeSpace(tabs: Space[], lists: Lists, current: Chat | null, emptySpace?: string) {
  let requested = current?.space;
  if (requested === undefined) {
    if (!current) requested = emptySpace;
    else if (current.kind === "channel") requested = channels.id;
    else requested = selectedThread({ lists, page: current })?.space;
  }
  if (requested !== undefined && tabs.some((tab) => tab.id === requested)) return requested;
  if (current?.kind === "thread" && tabs.some((tab) => tab.id === guest)) return guest;
  return tabs[0]!.id;
}

export function useDeck(current: Chat | null) {
  const actor = AppActor.useActorRef();
  const loadingChannels = AppActor.useSelector(
    (s) =>
      !s.context.channels &&
      (!s.context.me || s.children.channels?.getSnapshot().status === "active"),
  );
  const source = AppActor.useSelector((s) => s.context.channels);
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const lists = AppActor.useSelector((s) => s.context.lists);
  const settings = AppActor.useSelector((s) => s.context.settings);
  const emptySpace = AppActor.useSelector((s) => s.context.emptySpace);
  const [layouts] = useState(() => new Map<string, Layout>());
  const tabs = visibleTabs(spaces, lists, settings);
  const space = activeSpace(tabs, lists, current, emptySpace);
  const recentList = useMemo(
    () => recentChannels(source, settings.showRecentPeople),
    [source, settings.showRecentPeople],
  );
  const categories = useMemo(
    () => source && arrangeChannels(source, settings.channelOrder),
    [source, settings.channelOrder],
  );
  function members(id: string): Chat[] {
    if (isChannelSpace(id)) {
      const rows = id === recent.id ? recentList : (categories?.flatMap((c) => c.channels) ?? []);
      return rows.map((c) => ({
        kind: "channel",
        id: c.id,
        name: (c.direct ? "@" : "~") + c.name,
      }));
    }
    const open = lists[id]?.threads ?? [];
    const archive = settings.settledSpaces.includes(id) ? lists[listKey(id, true)] : undefined;
    return [...open, ...(archive?.threads ?? [])].map((t) => ({
      kind: "thread",
      id: t.id,
      name: "~" + t.channel,
    }));
  }
  function layoutFor(id: string): Layout {
    return layouts.get(id) ?? new Layout();
  }
  function contents(id: string, layout: Layout, chat?: Chat) {
    const rows = members(id);
    // Replies opened beside a channel have no row of their own.
    if (isChannelSpace(id)) {
      rows.push(...layout.panes.filter((p) => p.kind === "thread"));
      const parent = layout.panes.findIndex((p) => p.id === layout.focus);
      if (chat?.kind === "thread" && parent >= 0 && !layout.panes.some((p) => p.id === chat.id))
        return reconcile(layout.panes.toSpliced(parent + 1, 0, chat), rows, chat);
    }
    return reconcile(layout.panes, rows, chat);
  }
  const layout = layoutFor(space);
  const panes = contents(space, layout, current ?? undefined);
  useLayoutEffect(() => {
    layouts.set(space, layout);
  });
  function choose(id: string, chat?: Chat) {
    const target = layoutFor(id);
    if (!chat) {
      actor.send({ type: "emptySpace", space: id });
      return;
    }
    const anchor = target.anchors.get(chat.id);
    if (chat.kind === "channel")
      actor.send({ type: "selectChannel", channelId: chat.id, space: id, anchor });
    else actor.send({ type: "select", threadId: chat.id, name: chat.name, space: id, anchor });
  }
  function switchSpace(id: string) {
    const target = layoutFor(id);
    const items = contents(id, target);
    choose(id, items.find((p) => p.id === target.focus) ?? items[0]);
  }
  const list = lists[space];
  const expanded = settings.settledSpaces.includes(space);
  const archive = lists[listKey(space, true)];
  return {
    loading: isChannelSpace(space) ? loadingChannels : !!list?.listing && !list.threads.length,
    expanded,
    archive,
    emptyThreads:
      panes.length === 0 &&
      list?.listing === null &&
      !list.failed &&
      list.cursor === undefined &&
      (!expanded || (archive?.listing === null && !archive.failed && archive.cursor === undefined)),
    space,
    tabs,
    ...usePanes(layout, panes, current?.id, (chat) => choose(space, chat)),
    switchSpace,
    recentList,
    categories,
  };
}
export type Deck = ReturnType<typeof useDeck>;
