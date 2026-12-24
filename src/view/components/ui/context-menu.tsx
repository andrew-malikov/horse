import type { MouseEvent } from "react";
import type { NativeMenuItem } from "@shared/rpc";
import { DropdownMenuItem } from "./dropdown-menu";

export type MenuAction = { label: string; disabled?: boolean; run: () => void };
export type MenuEntry =
  | MenuAction
  | { label: string; submenu: MenuEntry[] }
  | "separator"
  | false
  | null
  | undefined;

let present: (items: NativeMenuItem[]) => void;
let nextId = 0;
const actions = new Map<string, () => void>();

export function connectContextMenu(show: typeof present) {
  present = show;
}

export function selectContextMenu(id: string) {
  const run = actions.get(id);
  if (!run) return;
  actions.clear();
  run();
}

function nativeItems(entries: MenuEntry[]): NativeMenuItem[] {
  const items: NativeMenuItem[] = [];
  for (const entry of entries) {
    if (!entry) continue;
    if (entry === "separator") {
      if (items.length && items.at(-1)?.type !== "divider") items.push({ type: "divider" });
    } else if ("submenu" in entry) {
      const submenu = nativeItems(entry.submenu);
      if (submenu.length) items.push({ label: entry.label, submenu });
    } else {
      const action = String(++nextId);
      if (!entry.disabled) actions.set(action, entry.run);
      items.push({ label: entry.label, enabled: !entry.disabled, action });
    }
  }
  if (items.at(-1)?.type === "divider") items.pop();
  return items;
}

export function showContextMenu(event: MouseEvent, entries: MenuEntry[]) {
  // A portalled dialog isn't part of the message behind it.
  if (
    event.eventPhase === Event.BUBBLING_PHASE &&
    !event.currentTarget.contains(event.target as Node)
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  actions.clear();
  const items = nativeItems(entries);
  if (items.length) present(items);
}

export function copyItem(
  label: string,
  value: string | (() => string | ClipboardItem),
  onError = () => window.alert("Copy failed"),
): MenuAction {
  return {
    label,
    run: async () => {
      try {
        const content = typeof value === "string" ? value : value();
        if (typeof content === "string") await navigator.clipboard.writeText(content);
        else await navigator.clipboard.write([content]);
      } catch {
        onError();
      }
    },
  };
}

export function DropdownActions({ items }: { items: MenuAction[] }) {
  return items.map((item) => (
    <DropdownMenuItem key={item.label} disabled={item.disabled} onSelect={item.run}>
      {item.label}
    </DropdownMenuItem>
  ));
}

export function pageMenu(event: MouseEvent, server: string) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.closest('input,textarea,[contenteditable="true"],video[controls],audio[controls]')) {
    event.stopPropagation();
    return;
  }
  event.preventDefault();
  const selection = target.ownerDocument.getSelection();
  if (
    selection &&
    !selection.isCollapsed &&
    selection.rangeCount &&
    Array.from(selection.getRangeAt(0).getClientRects()).some(
      (r) =>
        event.clientX >= r.left &&
        event.clientX <= r.right &&
        event.clientY >= r.top &&
        event.clientY <= r.bottom,
    )
  ) {
    showContextMenu(event, [copyItem("Copy", selection.toString())]);
    return;
  }
  const link = target.closest("a[href]");
  if (link instanceof HTMLAnchorElement) {
    const text = link.innerText.trim();
    const href = URL.parse(link.getAttribute("href")!, server)?.href ?? link.href;
    showContextMenu(event, [
      { label: "Open link", run: () => link.click() },
      copyItem("Copy link address", href),
      !!text && text !== href && copyItem("Copy link text", text),
    ]);
  }
}
