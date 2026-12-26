import { useCallback, useEffect, useRef, useState } from "react";
import {
  arrivals,
  refreshInbox,
  type MailCursor,
  type MailSummary,
  type Inbox,
  type InboxRequest,
} from "@domain/mail";
import type { Backend } from "@view/backend";
import { PaneLayout, reconcile, usePanes } from "./panes";
import { AppActor } from "@view/app-machine";

export function useMailbox(
  { inbox: read, markMailRead }: Pick<Backend, "inbox" | "markMailRead">,
  visible: boolean,
) {
  const { send } = AppActor.useActorRef();
  const [inbox, setInbox] = useState<Inbox | null>();
  const { reset, ...deck } = useMailDeck(inbox);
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
              reset();
            } else {
              const { cursor: next, notices } = arrivals(cursor.current, page);
              cursor.current = next;
              if (notices.length) send({ type: "mailReceived", notices });
            }
            if (!shown.current) return;
            setError("");
            if (background && page) setInbox((previous) => refreshInbox(previous, page));
            else setInbox(page);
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
    [read, send, reset],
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
    reset();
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

  return { markRead, inbox, deck, busy, error, load, signIn };
}

class MailLayout extends PaneLayout<MailSummary> {
  readonly positions = new Map<string, number>();
  readonly closed = new Set<string>();
}

function useMailDeck(inbox: Inbox | null | undefined) {
  const [layout, setLayout] = useState(() => new MailLayout());
  const [selected, select] = useState<string>();
  const reset = useCallback(() => {
    setLayout(new MailLayout());
    select(undefined);
  }, []);
  const reopen = useCallback(
    (id: string) => {
      layout.closed.delete(id);
      select(id);
    },
    [layout],
  );

  // Keep the layout while the inbox reloads after switching modes.
  const messages = inbox?.messages ?? layout.panes;
  const rows = messages.filter((row) => !layout.closed.has(row.id));
  const panes = reconcile(layout.panes, rows.length ? rows : messages.slice(0, 1));
  const active = panes.find((row) => row.id === (selected ?? layout.focus)) ?? panes[0];
  const deck = usePanes(layout, panes, active?.id, (row) => select(row.id));

  function open(id: string) {
    if (layout.closed.has(id)) reopen(id);
    else deck.select(id);
  }
  function close(index: number) {
    const message = panes[index]!;
    layout.closed.add(message.id);
    layout.positions.delete(message.id);
    const next = index === deck.index ? (panes[index + 1] ?? panes[index - 1]) : active;
    if (next) deck.select(next.id);
  }
  return { ...deck, active, open, close, reopen, reset };
}
