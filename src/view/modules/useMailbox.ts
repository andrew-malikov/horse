import { useCallback, useEffect, useRef, useState } from "react";
import {
  arrivals,
  refreshInbox,
  type MailCursor,
  type Inbox,
  type InboxRequest,
} from "@domain/mail";
import type { Backend } from "@view/backend";
import { AppActor } from "@view/app-machine";

export function useMailbox(
  { inbox: read, markMailRead }: Pick<Backend, "inbox" | "markMailRead">,
  visible: boolean,
) {
  const { send } = AppActor.useActorRef();
  const [inbox, setInbox] = useState<Inbox | null>();
  const [recent, setRecent] = useState<string[]>([]);
  const [selected, select] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const cursor = useRef<MailCursor | null | undefined>(undefined);
  const pending = useRef<InboxRequest | undefined>(undefined);
  const shown = useRef(visible);

  const request = useCallback(
    (params: InboxRequest, background = false) => {
      if (background && (pending.current || cursor.current === null)) return;
      pending.current = params;
      void read(params)
        .then(
          (page) => {
            if (pending.current !== params) return;
            if (page && params !== "disconnect" && params.offset) {
              if (shown.current)
                setInbox((previous) => {
                  const rows = new Map(previous?.messages.map((row) => [row.id, row]));
                  for (const row of page.messages) rows.set(row.id, row);
                  return { ...page, messages: [...rows.values()] };
                });
              return;
            }
            if (!page) {
              cursor.current = null;
              setRecent([]);
              select(undefined);
            } else {
              const { cursor: next, notices } = arrivals(cursor.current, page);
              cursor.current = next;
              if (notices.length) send({ type: "mailReceived", notices });
            }
            if (!shown.current) return;
            setError("");
            if (background && page) {
              setInbox((previous) => refreshInbox(previous, page));
              setRecent((previous) =>
                previous.length || !page.messages[0] ? previous : [page.messages[0].id],
              );
              return;
            }
            setInbox(page);
            setRecent((previous) => {
              const kept = previous.filter((id) => page?.messages.some((row) => row.id === id));
              return kept.length || !page?.messages[0] ? kept : [page.messages[0].id];
            });
          },
          (reason) => {
            if (shown.current && pending.current === params && !background)
              setError(reason instanceof Error ? reason.message : "Couldn’t load your inbox.");
          },
        )
        .finally(() => {
          if (pending.current === params) {
            pending.current = undefined;
            if (shown.current) setBusy(false);
          }
        });
    },
    [read, send],
  );

  useEffect(() => {
    shown.current = visible;
    if (visible) request({});
    else if (cursor.current === undefined) request({}, true);
    return () => {
      shown.current = false;
      setInbox(undefined);
      setError("");
      setBusy(true);
    };
  }, [visible, request]);

  useEffect(() => {
    const timer = setInterval(() => request({}, true), 60_000);
    return () => {
      clearInterval(timer);
      pending.current = undefined;
    };
  }, [request]);

  function load(params: InboxRequest) {
    setBusy(true);
    setError("");
    request(params);
  }

  function signIn() {
    cursor.current = null;
    pending.current = undefined;
    setError("");
    setInbox(null);
    setRecent([]);
    select(undefined);
  }

  const markRead = useCallback(
    (id: string) => {
      void markMailRead(id)
        .then(() => {
          setInbox(
            (page) =>
              page && {
                ...page,
                messages: page.messages.map((row) =>
                  row.id === id ? { ...row, unread: false } : row,
                ),
              },
          );
        })
        .catch(() => {
          // Keep the unread indicator and allow another attempt on reopen.
        });
    },
    [markMailRead],
  );

  return { markRead, inbox, recent, setRecent, selected, select, busy, error, load, signIn };
}
