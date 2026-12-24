import {
  Inbox as InboxIcon,
  LockKeyhole,
  LogIn,
  LogOut,
  Mail,
  Paperclip,
  RefreshCw,
  X,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MailBody, MailSummary } from "@domain/mail";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { copyItem, showContextMenu } from "@view/components/ui/context-menu";
import { Input } from "@view/components/ui/input";
import { useMailbox } from "./useMailbox";
import { MailContent } from "./MailContent";
import { PendingMeetings } from "./meetings/Meeting";
import { Avatar } from "./messages/Avatar";
import { formatTime } from "./messages/format";
import { SidebarMenuButton, useSidebar } from "@view/components/ui/sidebar";

type MailBackend = Pick<Backend, "inbox" | "mailPreview" | "markMailRead">;
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const shortTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

function mailCopyItems(message: MailSummary) {
  return [
    copyItem("Copy subject", message.subject),
    !!message.address && copyItem("Copy sender address", message.address),
  ];
}

function Preview({
  message,
  load,
  markRead,
  close,
}: {
  markRead?: (id: string) => void;
  close?: () => void;
  message: MailSummary;
  load: MailBackend["mailPreview"];
}) {
  const [body, setBody] = useState<MailBody>();
  const [failed, setFailed] = useState(false);
  const fetchBody = useCallback(() => {
    void load(message.id).then(setBody, () => setFailed(true));
  }, [message.id, load]);
  useEffect(fetchBody, [fetchBody]);
  useEffect(() => {
    if (body && message.unread) markRead?.(message.id);
  }, [body, message.unread, message.id, markRead]);
  return (
    <article
      aria-label={message.subject}
      className="scroll-fade min-h-0 flex-1 overflow-y-auto px-5 py-4 select-text"
    >
      <div className="mx-auto max-w-2xl wrap-anywhere">
        <header
          onContextMenu={(event) =>
            showContextMenu(event, [
              ...mailCopyItems(message),
              "separator",
              close && { label: "Close email", run: close },
            ])
          }
        >
          <div className="flex items-start gap-2">
            <h1 className="flex-1 text-lg font-semibold tracking-tight">{message.subject}</h1>
            {close && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={"Close " + message.subject}
                onClick={close}
              >
                <X />
              </Button>
            )}
          </div>
          <div className="mt-4 mb-5 flex items-start gap-2.5 text-sm">
            <Avatar name={message.sender} className="mt-0.5 rounded-lg" />
            <div className="min-w-0 flex-1">
              <strong>{message.sender}</strong>
              {message.address !== message.sender && (
                <p className="text-muted-foreground text-xs">{message.address}</p>
              )}
            </div>
            <time
              dateTime={message.received}
              className="text-muted-foreground text-xs leading-5 tabular-nums"
            >
              {formatTime(Date.parse(message.received))}
            </time>
          </div>
        </header>
        {failed ? (
          <div role="alert">
            Couldn’t load this email.{" "}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFailed(false);
                fetchBody();
              }}
            >
              Retry
            </Button>
          </div>
        ) : body ? (
          <MailContent body={body} />
        ) : (
          <p className="text-muted-foreground text-sm">Loading email…</p>
        )}
      </div>
    </article>
  );
}

function RefreshInbox({ busy, onRefresh }: { busy: boolean; onRefresh: () => void }) {
  const reducedMotion = useReducedMotion();
  const [rotation, setRotation] = useState(0);
  const turn = () => setRotation((angle) => angle + 360);
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label="Refresh inbox"
      title="Refresh inbox"
      disabled={busy}
      onClick={() => {
        if (!reducedMotion) turn();
        onRefresh();
      }}
    >
      <motion.span
        className="inline-flex"
        animate={{ rotate: rotation }}
        transition={{ duration: 0.65, ease: [0.3, 0, 0.18, 1] }}
        onAnimationComplete={() => {
          if (busy && !reducedMotion) turn();
        }}
      >
        <RefreshCw />
      </motion.span>
    </Button>
  );
}

type MailProps = {
  columns: number;
  backend: MailBackend;
  sidebar: HTMLDivElement | null;
};

export function MailView({
  target,
  backend,
  columns,
  sidebar,
}: MailProps & { target: { mailId?: string } | null }) {
  const { isMobile, setOpenMobile } = useSidebar();
  const strip = useRef<HTMLDivElement>(null);
  const { markRead, inbox, recent, setRecent, selected, select, busy, error, load, signIn } =
    useMailbox(backend, !!target);
  const open = useCallback(
    (id: string) => {
      setRecent((previous) => (previous.includes(id) ? previous : [...previous.slice(-5), id]));
      select(id);
    },
    [setRecent, select],
  );
  useEffect(() => {
    if (target?.mailId) open(target.mailId);
  }, [target, open]);
  const panes = recent.flatMap((id) => inbox?.messages.find((row) => row.id === id) ?? []);
  const active = panes.find((row) => row.id === selected) ?? panes.at(-1);
  const visible = Math.min(columns, panes.length);
  useLayoutEffect(() => {
    const element = strip.current;
    if (!element || recent.length <= visible) return;
    const index = recent.indexOf(active?.id ?? "");
    element.children[index]?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [active?.id, recent, visible, strip]);

  if (!target) return null;
  return (
    <>
      {sidebar &&
        createPortal(
          <>
            <div className="flex items-center gap-1 px-2 py-1">
              <InboxIcon className="text-muted-foreground mx-1 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold">Inbox</h2>
                <p className="text-muted-foreground truncate text-xs">
                  {inbox?.email ??
                    (busy ? "Connecting…" : inbox === null ? "Not connected" : "Unavailable")}
                </p>
              </div>
              {inbox && (
                <>
                  <RefreshInbox busy={busy} onRefresh={() => load({})} />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Disconnect email"
                    title="Disconnect email and forget password"
                    disabled={busy}
                    onClick={() => load("disconnect")}
                  >
                    <LogOut />
                  </Button>
                </>
              )}
            </div>
            {inbox && (
              <section
                aria-label="Inbox"
                className="scroll-fade min-h-0 flex-1 space-y-1 overflow-y-auto p-2"
              >
                {error && (
                  <p role="alert" className="text-destructive p-3 text-sm">
                    {error}
                  </p>
                )}
                {inbox.messages.map((row) => {
                  const date = new Date(row.received);
                  const openEmail = () => {
                    open(row.id);
                    if (isMobile) setOpenMobile(false);
                  };
                  return (
                    <SidebarMenuButton
                      key={row.id}
                      isActive={row.id === active?.id}
                      aria-current={row.id === active?.id}
                      className="h-auto flex-col items-stretch gap-0.5 rounded-lg px-2 py-1.5"
                      onClick={openEmail}
                      onContextMenu={(event) =>
                        showContextMenu(event, [
                          { label: "Open email", run: openEmail },
                          "separator",
                          ...mailCopyItems(row),
                        ])
                      }
                    >
                      <div className="text-muted-foreground flex items-center gap-2 text-xs">
                        <span className="text-sidebar-foreground/80 flex-1 truncate">
                          {row.sender}
                        </span>
                        {row.attachments && (
                          <Paperclip
                            className="text-muted-foreground size-3"
                            aria-label="Has attachments"
                          />
                        )}
                        <time dateTime={row.received} className="shrink-0 tabular-nums">
                          {date.toDateString() === new Date().toDateString()
                            ? shortTime.format(date)
                            : shortDate.format(date)}
                        </time>
                        {row.unread && (
                          <span
                            role="img"
                            aria-label="Unread"
                            className="bg-primary size-2 shrink-0 rounded-full"
                          />
                        )}
                      </div>
                      <span className={row.unread ? "font-semibold" : "font-medium"}>
                        {row.subject}
                      </span>
                    </SidebarMenuButton>
                  );
                })}
                {inbox.next !== undefined && (
                  <Button
                    variant="ghost"
                    className="w-full"
                    disabled={busy}
                    onClick={() => load({ offset: inbox.next })}
                  >
                    Load older emails
                  </Button>
                )}
              </section>
            )}
          </>,
          sidebar,
        )}
      {active ? (
        <div
          ref={strip}
          role="region"
          aria-label="Open emails"
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
          onScrollEnd={(event) => {
            const row = event.currentTarget;
            const first = Math.round(row.scrollLeft / (row.clientWidth / visible));
            const index = recent.indexOf(active.id);
            if (index < first || index >= first + visible) select(recent[first]);
          }}
        >
          {panes.map((message) => (
            <div
              key={message.id}
              className="faded-divider first:before:hidden relative flex min-w-0 shrink-0 snap-end flex-col"
              style={{ width: 100 / visible + "%" }}
            >
              <Preview
                message={message}
                load={backend.mailPreview}
                markRead={message.id === active?.id ? markRead : undefined}
                close={
                  panes.length > 1
                    ? () => setRecent((previous) => previous.filter((id) => id !== message.id))
                    : undefined
                }
              />
            </div>
          ))}
        </div>
      ) : inbox === undefined && error ? (
        <div className="m-auto grid justify-items-center gap-3 text-sm">
          <p role="alert">{error}</p>
          <Button onClick={() => load({})}>Retry</Button>
          <Button variant="ghost" onClick={signIn}>
            Sign in again
          </Button>
        </div>
      ) : inbox === null ? (
        <form
          className="scroll-fade m-auto flex min-h-0 w-full max-w-sm flex-col gap-4 overflow-y-auto p-6 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            load({
              login: {
                email: String(data.get("email")).trim(),
                password: String(data.get("password")),
              },
            });
          }}
        >
          <div className="mb-1 flex flex-col items-center gap-4 text-center">
            <div className="bg-muted text-muted-foreground ring-border grid size-14 place-items-center rounded-2xl ring-1">
              <Mail className="size-6" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">Connect work email</h1>
          </div>
          <label className="grid gap-1.5">
            <span className="font-medium">Work email</span>
            <Input
              type="email"
              name="email"
              autoComplete="username"
              placeholder="username@ozon.ru"
              required
            />
          </label>
          <div className="grid gap-1.5">
            <label htmlFor="exchange-password" className="font-medium">
              Exchange password
            </label>
            <Input
              id="exchange-password"
              aria-describedby="exchange-help"
              type="password"
              name="password"
              autoComplete="off"
              placeholder="CODE:corporate-password"
              required
            />
            <p id="exchange-help" className="text-muted-foreground text-xs leading-relaxed">
              Send <code className="bg-muted text-foreground rounded px-1 py-0.5">generate</code> to{" "}
              <span className="text-foreground font-medium">@mail-bot</span> in ChatZone. Enter the
              code, a colon, then your corporate password.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <Button className="w-full" disabled={busy}>
            {busy ? <RefreshCw className="animate-spin" /> : <LogIn />}
            {busy ? "Connecting…" : "Connect inbox"}
          </Button>
          <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs">
            <LockKeyhole className="size-3.5 shrink-0" />
            Horse saves your password in the system keychain.
          </p>
        </form>
      ) : (
        <p className="text-muted-foreground m-auto text-sm">
          {busy ? "Loading inbox…" : "Your inbox is empty."}
        </p>
      )}
      <PendingMeetings />
    </>
  );
}
