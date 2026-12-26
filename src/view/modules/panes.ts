import { useLayoutEffect, useState } from "react";

export class PaneLayout<T> {
  panes: T[] = [];
  focus?: string;
  firstPane = 0;
  top = 0;
  save(panes: T[], focus?: string) {
    this.panes = panes;
    this.focus = focus;
  }
  scrollDeck(left: number, width: number) {
    this.firstPane = Math.round(left / width);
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
