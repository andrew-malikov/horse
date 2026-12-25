import { useLayoutEffect, useMemo, useState } from "react";
import { guest } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { recentChannels, selectedThread, type Anchor, type Page } from "@view/inbox";
import { arrangeChannels } from "../channels/channel-order";

export type Chat = Extract<Page, { kind: "thread" | "channel" }>;
export const recent = { id: "recent-channels", name: "Recent" };
export const channels = { id: "channels", name: "Channels" };
export const isChannelSpace = (space: string) => space === recent.id || space === channels.id;

// Session-local view state. Drafts are owned by the conversation, never the layout.
class Layout {
  panes: Chat[] = [];
  focus?: string;
  left = 0;
  top = 0;
  query = "";
  readonly anchors = new Map<string, Anchor | null>();
  save(panes: Chat[], focus?: string) {
    this.panes = panes;
    this.focus = focus;
  }
  scrollDeck(left: number) {
    this.left = left;
  }
  scrollList(top: number) {
    this.top = top;
  }
  filter(query: string) {
    this.query = query;
  }
}

// Activity may reorder the directory. Only a deliberate move changes the order of existing panes.
function reconcile(panes: Chat[], members: Chat[], current?: Chat) {
  const byId = new Map(members.map((chat) => [chat.id, chat]));
  if (current) byId.set(current.id, current);
  const next: Chat[] = [];
  for (const pane of panes) {
    const chat = byId.get(pane.id);
    if (chat) next.push(chat);
    byId.delete(pane.id);
  }
  return [...next, ...byId.values()];
}

export function reveal(left: number, index: number, width: number, columns: number) {
  return Math.max(0, (index + 1 - columns) * width, Math.min(left, index * width));
}

export function useDeck(current: Chat | null) {
  const actor = AppActor.useActorRef();
  const categories = AppActor.useSelector((s) => s.context.channels);
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const lists = AppActor.useSelector((s) => s.context.lists);
  const settings = AppActor.useSelector((s) => s.context.settings);
  const settled = AppActor.useSelector((s) => s.context.settled);
  const emptySpace = AppActor.useSelector((s) => s.context.emptySpace);
  const [layouts] = useState(() => new Map<string, Layout>());
  const [request, requestFocus] = useState<{ id: string }>();
  const visible = spaces.filter(
    ({ id }) =>
      !settings.hidden.includes(id) &&
      (!settings.hideEmpty ||
        lists[id]?.failed ||
        lists[id]?.listing ||
        lists[id]?.threads.length !== 0),
  );
  const tabs = [...(settings.hidden.includes(recent.id) ? [] : [recent]), channels, ...visible];
  const requested =
    current?.space ??
    (current?.kind === "channel"
      ? channels.id
      : current
        ? selectedThread({ lists, page: current })?.space
        : emptySpace);
  const space =
    tabs.find((s) => s.id === requested)?.id ??
    (current?.kind === "thread" && visible.some((s) => s.id === guest) ? guest : tabs[0]!.id);
  const recentList = useMemo(
    () => recentChannels(categories, settings.showRecentPeople),
    [categories, settings.showRecentPeople],
  );
  const all = useMemo(
    () => arrangeChannels(categories ?? [], settings.channelOrder).flatMap((c) => c.channels),
    [categories, settings.channelOrder],
  );
  function members(id: string): Chat[] {
    if (isChannelSpace(id))
      return (id === recent.id ? recentList : all).map((c) => ({
        kind: "channel",
        id: c.id,
        name: (c.direct ? "@" : "~") + c.name,
      }));
    return (lists[id]?.threads ?? []).map((t) => ({
      kind: "thread",
      id: t.id,
      name: "~" + t.channel,
    }));
  }
  const key = (id: string) => JSON.stringify([id, !isChannelSpace(id) && settled]);
  function layoutFor(id: string): Layout {
    return layouts.get(key(id)) ?? new Layout();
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
  const index = panes.findIndex((p) => p.id === current?.id);
  useLayoutEffect(() => {
    layouts.set(key(space), layout);
    layout.save(panes, current?.id);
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
  function select(id: string, focusTitle = true) {
    const chat = panes.find((p) => p.id === id);
    if (!chat) return;
    if (current?.id !== id) choose(space, chat);
    if (focusTitle) requestFocus({ id });
  }
  function move(from: number, to: number) {
    if (from === to || !panes[from] || !panes[to]) return;
    const next = panes.toSpliced(from, 1);
    next.splice(to, 0, panes[from]);
    layout.save(next, panes[from].id);
    select(panes[from].id);
  }
  return {
    space,
    tabs,
    visible,
    layout,
    panes,
    index,
    select,
    switchSpace,
    move,
    request,
    recentList,
  };
}
export type Deck = ReturnType<typeof useDeck>;
