import { useLayoutEffect, useState } from "react";

export class PaneLayout<T> {
  panes: T[] = [];
  focus?: string;
  firstPane = 0;
  inset = 0;
  top = 0;
  save(panes: T[], focus?: string) {
    this.panes = panes;
    this.focus = focus;
  }
  scrollDeck(first: number, inset: number) {
    this.firstPane = first;
    this.inset = inset;
  }
  scrollList(top: number) {
    this.top = top;
  }
}

// Activity may reorder the directory. Only a deliberate move changes the order of existing panes.
export function reconcile<T extends { id: string }>(panes: T[], members: T[], current?: T) {
  const byId = new Map(members.map((member) => [member.id, member]));
  if (current) byId.set(current.id, current);
  const next: T[] = [];
  for (const pane of panes) {
    const member = byId.get(pane.id);
    if (member) next.push(member);
    byId.delete(pane.id);
  }
  return [...next, ...byId.values()];
}

export function usePanes<T extends { id: string }, L extends PaneLayout<T>>(
  layout: L,
  panes: T[],
  activeId: string | undefined,
  choose: (pane: T) => void,
) {
  const [request, requestFocus] = useState<{ id: string }>();
  const index = panes.findIndex((pane) => pane.id === activeId);
  useLayoutEffect(() => {
    layout.save(panes, activeId);
  });
  function select(id: string, focusTitle = true) {
    const pane = panes.find((p) => p.id === id);
    if (!pane) return;
    if (activeId !== id) choose(pane);
    if (focusTitle) requestFocus({ id });
  }
  function move(from: number, to: number) {
    if (from === to || !panes[from] || !panes[to]) return;
    const next = panes.toSpliced(from, 1);
    next.splice(to, 0, panes[from]);
    layout.save(next, panes[from].id);
    select(panes[from].id);
  }
  return { layout, panes, index, select, move, request };
}

export type PaneDeck = ReturnType<typeof usePanes>;

export const paneGap = 8;
export const minPaneWidth = 352;

// Include the trailing gap in each step, including the last one.
export function paneGeometry(
  panes: { id: string }[],
  width: number,
  companionId?: string,
  widths?: Record<string, number>,
) {
  const pair =
    width - paneGap >= 648 && companionId ? panes.findIndex((p) => p.id === companionId) : -1;
  const slots = panes.length + Number(pair >= 0);
  const columns = Math.min(
    Math.max(1, slots),
    Math.max(pair >= 0 ? 2 : 1, Math.floor(width / (minPaneWidth + paneGap))),
  );
  const auto = width / columns - paneGap;
  const max = width - paneGap;
  const edges = [0];
  for (const [index, pane] of panes.entries()) {
    // Keep the full conversation visible on small windows and split an agent pair evenly.
    const saved = widths?.[pane.id];
    const size =
      columns === 1 || index === pair ? auto : Math.max(minPaneWidth, Math.min(max, saved ?? auto));
    edges.push(edges[index]! + size + paneGap + (index === pair ? width / columns : 0));
  }
  return { edges, columns, pair, auto, max };
}

export function paneRange(edges: number[], left: number, width: number) {
  // Scroll offsets are rounded to pixels, even when equal columns have fractional widths.
  const first = edges.findIndex((edge) => Math.round(edge) > left) - 1;
  const end = edges.findIndex((edge) => Math.round(edge) >= left + width);
  return { first: Math.max(0, first), end: end < 0 ? edges.length - 1 : end };
}
