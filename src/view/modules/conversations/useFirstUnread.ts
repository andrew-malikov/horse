import type { Message } from "@domain/thread";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { AppActor } from "@view/app-machine";

export function useFirstUnread(
  id: string,
  messages: readonly Message[] | undefined,
  active: boolean,
) {
  const viewed = AppActor.useSelector(({ context }) => {
    for (const list of Object.values(context.lists)) {
      const thread = list.threads.find((item) => item.id === id);
      if (thread) return thread.lastViewedAt;
    }
    return (
      context.threadDetails[id]?.lastViewedAt ??
      context.channels?.flatMap((category) => category.channels).find((item) => item.id === id)
        ?.lastViewedAt
    );
  });
  // Opening marks the conversation read. Keep the previous boundary for this visit.
  const [boundary, setBoundary] = useState<number | null>();
  // A neighboring pane can stay mounted between visits. Follow read receipts
  // there, but freeze the divider while the reader is in this conversation.
  if ((!active || boundary === undefined) && viewed !== undefined && messages?.length) {
    const next = messages.at(-1)!.at > viewed ? viewed : null;
    if (boundary !== next) setBoundary(next);
  }
  const firstUnread = boundary == null ? undefined : messages?.find((m) => m.at > boundary)?.id;
  const list = useRef<HTMLOListElement>(null);
  const older = AppActor.useSelector((s) => s.context.older[id]);
  const { send } = AppActor.useActorRef();
  const seeking = useRef(false);
  const [dividerVisible, setDividerVisible] = useState(false);
  const watchDivider = useCallback((element: HTMLLIElement | null) => {
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) =>
      setDividerVisible(!!entry?.isIntersecting),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const jump = useCallback(() => {
    if (!firstUnread) return;
    seeking.current = older !== undefined && firstUnread === messages?.[0]?.id;
    if (seeking.current) {
      send({ type: "older", id });
      return;
    }
    const item = list.current?.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(firstUnread)}"]`,
    );
    item?.scrollIntoView({ block: "center", inline: "nearest" });
    item?.focus({ preventScroll: true });
  }, [firstUnread, older, messages, send, id]);
  useLayoutEffect(() => {
    if (seeking.current) jump();
  }, [jump]);
  return { list, firstUnread, watchDivider, dividerVisible, jump };
}
