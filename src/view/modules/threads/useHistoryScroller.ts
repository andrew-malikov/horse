import type { ChatDestination, Message } from "@domain/thread";
import { useCallback, useLayoutEffect, type RefObject } from "react";

import { AppActor } from "@view/app-machine";

/** Reversed lists measure scrollTop from zero at the newest message, going negative into history. */
export function useHistoryScroller(
  id: string | undefined,
  scrollerRef: RefObject<HTMLDivElement | null>,
) {
  const cursor = AppActor.useSelector((s) => (id ? s.context.older[id] : undefined));
  const { send } = AppActor.useActorRef();
  return useCallback(
    (element: HTMLDivElement | null) => {
      scrollerRef.current = element;
      if (!element || !id || cursor === undefined) return;
      const check = () => {
        if (
          element.clientHeight &&
          -element.scrollTop * 2 >= element.scrollHeight - element.clientHeight
        )
          send({ type: "older", id });
      };
      const observer = new ResizeObserver(check);
      observer.observe(element, { box: "border-box" });
      element.addEventListener("scroll", check);
      return () => {
        observer.disconnect();
        element.removeEventListener("scroll", check);
        scrollerRef.current = null;
      };
    },
    [id, cursor, scrollerRef, send],
  );
}

/** History belongs to a visit, since two links can point into the same thread. */
export function useReadingPosition(
  id: string,
  link: ChatDestination | null,
  messages: readonly Message[] | undefined,
  scroller: RefObject<HTMLDivElement | null>,
) {
  const actor = AppActor.useActorRef();
  const ready =
    !!messages && (link?.kind !== "thread" || messages.some((m) => m.id === link.messageId));
  useLayoutEffect(() => {
    const list = scroller.current;
    if (!list || !ready) return;
    const page = actor.getSnapshot().context.page;
    if (page?.kind !== "channel" && page?.kind !== "thread") return;
    const find = (messageId: string) =>
      list.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`);
    const remember = () => {
      if (!list.clientHeight) return;
      if (list.scrollTop >= -1) {
        actor.send({ type: "position", id, anchor: null });
        return;
      }
      const top = list.getBoundingClientRect().top;
      for (const item of list.querySelectorAll<HTMLElement>("[data-message-id]")) {
        const bounds = item.getBoundingClientRect();
        if (bounds.bottom <= top) continue;
        actor.send({
          type: "position",
          id,
          anchor: { messageId: item.dataset.messageId!, offset: bounds.top - top },
        });
        break;
      }
    };
    const anchor = page.anchor;
    const saved = anchor && find(anchor.messageId);
    const target = link?.kind === "thread" && find(link.messageId);
    // Draft loading can temporarily shrink the bottom padding so the saved
    // offset is unreachable. Restore it as the editor settles, until the reader moves.
    let restoredTop: number;
    let height: number;
    let resize: ResizeObserver | undefined;
    if (saved) {
      const restore = () =>
        list.scrollBy(
          0,
          saved.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.offset,
        );
      restore();
      restoredTop = list.scrollTop;
      height = list.scrollHeight;
      resize = new ResizeObserver(() => {
        if (!saved.isConnected) {
          resize?.disconnect();
          return;
        }
        restore();
        restoredTop = list.scrollTop;
        height = list.scrollHeight;
        remember();
      });
      resize.observe(list);
    } else if (target) {
      target.scrollIntoView({ block: "center", inline: "nearest" });
    } else list.scrollTo(0, 0);
    if (target) target.focus({ preventScroll: true });
    if (saved || target) remember();
    // Update read eligibility immediately. Measure the exact anchor once scrolling
    // settles, or before a link can navigate away mid-scroll.
    let latest = list.scrollTop >= -1;
    const onScroll = () => {
      // Changing padding can clamp scrollTop without a user scroll.
      if (resize && list.scrollTop !== restoredTop && list.scrollHeight === height) {
        resize.disconnect();
        resize = undefined;
      }
      const pinned = list.scrollTop >= -1;
      if (pinned === latest) return;
      latest = pinned;
      remember();
    };
    list.addEventListener("scroll", onScroll);
    list.addEventListener("scrollend", remember);
    list.addEventListener("click", remember, true);
    return () => {
      resize?.disconnect();
      list.removeEventListener("scroll", onScroll);
      list.removeEventListener("scrollend", remember);
      list.removeEventListener("click", remember, true);
    };
  }, [actor, id, link, ready, scroller]);
}
