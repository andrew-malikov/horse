import type { ChatDestination, Message } from "@domain/thread";
import {
  createContext,
  useContext,
  useCallback,
  useLayoutEffect,
  useRef,
  type RefObject,
} from "react";

import { AppActor } from "@view/app-machine";
import type { Anchor, Page } from "@view/inbox";

export const ReadingPositions = createContext<Map<string, Anchor | null> | null>(null);

// Resizing the composer changes the history viewport. Restoring a position can
// also update React state. Keep both writes out of the resize delivery cycle.
function onResize(element: HTMLElement, update: () => void) {
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  });
  observer.observe(element);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}

export function padComposer(element: HTMLElement | null) {
  if (!element) return;
  const measure = () =>
    element.parentElement?.style.setProperty("--composer", `${element.offsetHeight}px`);
  measure();
  return onResize(element, measure);
}

/** Reversed lists measure scrollTop from zero at the newest message, going negative into history. */
export function useHistoryScroller(
  id: string | undefined,
  scrollerRef: RefObject<HTMLDivElement | null>,
  newest: Message | undefined,
  channel = false,
) {
  const previous = useRef<{ id: string; message: Message } | undefined>(undefined);
  const username = AppActor.useSelector((s) => s.context.me?.username);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = id && newest ? { id, message: newest } : undefined;
    // The reversed list follows arrivals at the bottom. Only our own reply
    // should bring us back there while we're reading older messages.
    if (
      last &&
      last.id === id &&
      newest &&
      newest.username === username &&
      newest.id !== last.message.id &&
      newest.at >= last.message.at
    )
      scrollerRef.current?.scrollTo(0, 0);
  }, [id, newest, scrollerRef, username]);

  const cursor = AppActor.useSelector((s) => (id ? s.context.older[id] : undefined));
  const { send } = AppActor.useActorRef();
  useLayoutEffect(() => {
    if (!id) return;
    send({ type: "historyMounted", id, channel });
    return () => send({ type: "historyClosed", id });
  }, [send, id, channel]);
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

function visitAnchor(page: Page | null, id: string, fallback?: Anchor | null) {
  if (page?.id !== id || (page.kind !== "channel" && page.kind !== "thread")) return fallback;
  // A fresh permalink takes precedence over a previous visit, even without a saved anchor.
  return page.anchor !== undefined || page.link ? page.anchor : fallback;
}

// Draft loading can temporarily shrink the bottom padding so the saved
// offset is unreachable. Follow the anchor as the editor settles, until the reader moves.
function restoreAnchor(
  list: HTMLElement,
  saved: HTMLElement,
  offset: number,
  remember: () => void,
) {
  let restoredTop: number;
  let height: number;
  function restore() {
    list.scrollBy(0, saved.getBoundingClientRect().top - list.getBoundingClientRect().top - offset);
    restoredTop = list.scrollTop;
    height = list.scrollHeight;
  }
  restore();
  const stopResize = onResize(list, () => {
    if (!saved.isConnected) return stop();
    restore();
    remember();
  });
  function onScroll() {
    // Changing padding can clamp scrollTop without a user scroll.
    if (list.scrollTop !== restoredTop && (list.scrollTop >= -1 || list.scrollHeight === height))
      stop();
  }
  function stop() {
    stopResize();
    list.removeEventListener("scroll", onScroll);
  }
  list.addEventListener("scroll", onScroll);
  return stop;
}

/** History belongs to a visit, since two links can point into the same thread. */
export function useReadingPosition(
  id: string,
  link: ChatDestination | null,
  messages: readonly Message[] | undefined,
  scroller: RefObject<HTMLDivElement | null>,
  active: boolean,
) {
  const actor = AppActor.useActorRef();
  const positions = useContext(ReadingPositions);
  const ready =
    !!messages && (link?.kind !== "thread" || messages.some((m) => m.id === link.messageId));
  useLayoutEffect(() => {
    const list = scroller.current;
    if (!list || !ready) return;
    const page = active ? actor.getSnapshot().context.page : null;
    const initial = visitAnchor(page, id, positions?.get(id));
    let mounted = true;
    const record = (anchor: Anchor | null) => {
      positions?.set(id, anchor);
      if (mounted && active) actor.send({ type: "position", id, anchor });
    };
    const find = (messageId: string) =>
      list.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(messageId)}"], [data-message-ids~="${CSS.escape(messageId)}"]`,
      );
    const remember = () => {
      if (!list.clientHeight) return;
      if (list.scrollTop >= -1) {
        record(null);
        return;
      }
      const top = list.getBoundingClientRect().top;
      for (const item of list.querySelectorAll<HTMLElement>("[data-message-id]")) {
        const bounds = item.getBoundingClientRect();
        if (bounds.bottom <= top) continue;
        const messageId = item.dataset.messageId!;
        const at = actor.getSnapshot().context.messages[id]?.find((m) => m.id === messageId)?.at;
        record({ messageId, offset: bounds.top - top, at });
        break;
      }
    };
    const saved = initial && find(initial.messageId);
    const target = active && link?.kind === "thread" && find(link.messageId);
    const stopRestoring = saved ? restoreAnchor(list, saved, initial.offset, remember) : undefined;
    if (!saved) {
      if (target) target.scrollIntoView({ block: "center", inline: "nearest" });
      else list.scrollTo(0, 0);
    }
    if (target) target.focus({ preventScroll: true });
    if (saved || target) remember();
    // Update read eligibility immediately. Measure the exact anchor once scrolling
    // settles, or before a link can navigate away mid-scroll.
    let latest = list.scrollTop >= -1;
    const onScroll = () => {
      const pinned = list.scrollTop >= -1;
      if (pinned === latest) return;
      latest = pinned;
      remember();
    };
    list.addEventListener("scroll", onScroll);
    list.addEventListener("scrollend", remember);
    list.addEventListener("click", remember, true);
    return () => {
      mounted = false;
      remember();
      stopRestoring?.();
      list.removeEventListener("scroll", onScroll);
      list.removeEventListener("scrollend", remember);
      list.removeEventListener("click", remember, true);
    };
  }, [active, actor, id, link, ready, scroller, positions]);
}
