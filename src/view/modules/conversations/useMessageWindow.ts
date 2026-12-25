import {
  defaultRangeExtractor,
  observeElementOffset,
  useVirtualizer,
} from "@tanstack/react-virtual";
import { useCallback, useMemo, type RefObject } from "react";
import type { Message } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { estimateRowHeight, messageRows } from "../messages/format";

const overscan = 6;

// The scroller is reversed. Measure from the newest row so loading older pages
// leaves the offsets of every existing row unchanged.
export function useMessageWindow(
  id: string,
  list: RefObject<HTMLOListElement | null>,
  messages: readonly Message[] | undefined,
  firstUnread?: string,
  editing?: string,
  openRoot?: string,
) {
  const destination = AppActor.useSelector(({ context: { page } }) => {
    if (page?.id !== id || (page.kind !== "channel" && page.kind !== "thread")) return;
    return (
      page.anchor?.messageId ?? (page.link?.kind === "thread" ? page.link.messageId : undefined)
    );
  });
  const rows = useMemo(
    () => messageRows(messages ?? [], firstUnread).reverse(),
    [messages, firstUnread],
  );
  // Keep jump targets and the owner of an open reply sheet mounted, even
  // outside the viewport. A grouped row may own several message ids.
  const pinned = useMemo(() => {
    const ids = new Set([destination, firstUnread, editing, openRoot].filter(Boolean));
    const indexes: number[] = [];
    if (ids.size)
      rows.forEach(({ posts }, index) => {
        if (posts.some((post) => ids.has(post.id))) indexes.push(index);
      });
    return indexes;
  }, [rows, destination, firstUnread, editing, openRoot]);
  // With every row mounted, browser anchoring already handles late resizes.
  // Measuring and compensating for them again can move a restored message twice.
  const windowed = rows.length > overscan + 1;
  // oxlint-disable-next-line react/incompatible-library -- read the mutable virtualizer only in this hook
  const virtual = useVirtualizer({
    enabled: windowed,
    count: rows.length,
    getScrollElement: () => list.current?.closest<HTMLDivElement>("[data-history]") ?? null,
    getItemKey: useCallback((index: number) => rows[index]!.posts[0]!.id, [rows]),
    estimateSize: (index) => estimateRowHeight(rows[index]!),
    initialRect: { width: 0, height: 800 },
    overscan,
    rangeExtractor: useCallback(
      (range: Parameters<typeof defaultRangeExtractor>[0]) => {
        const visible = defaultRangeExtractor(range);
        return pinned.length
          ? [...new Set([...visible, ...pinned])].sort((a, b) => a - b)
          : visible;
      },
      [pinned],
    ),
    observeElementOffset: (instance, update) =>
      observeElementOffset(instance, (offset, scrolling) => update(-offset, scrolling)),
    scrollToFn: (offset, { adjustments = 0 }, instance) => {
      // The visit owns the initial scroll position. Only compensate for row resizes.
      const element = instance.scrollElement;
      if (!element || (!offset && !adjustments)) return;
      // At the oldest edge, let the browser clamp the scroll position as
      // estimates shrink. A second correction would pull the first row away.
      if (adjustments < 0 && element.scrollHeight - element.clientHeight + element.scrollTop <= 1)
        return;
      element.scrollTo(0, -(offset + adjustments));
    },
  });
  if (!windowed)
    return {
      measure: undefined,
      before: 0,
      visible: rows.map((row, index) => ({ row, index, gap: 0 })).reverse(),
    };
  const items = virtual.getVirtualItems();
  return {
    measure: virtual.measureElement,
    before: virtual.getTotalSize() - (items.at(-1)?.end ?? 0),
    visible: items
      .map(({ index, start }, i) => ({
        row: rows[index]!,
        index,
        gap: start - (items[i - 1]?.end ?? 0),
      }))
      .reverse(),
  };
}
