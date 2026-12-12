import { useCallback, type RefObject } from "react";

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
