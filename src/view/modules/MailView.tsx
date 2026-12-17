import {
  Inbox as InboxIcon,
  LockKeyhole,
  LogIn,
  LogOut,
  Mail,
  Paperclip,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Inbox, InboxRequest, MailSummary } from "@domain/mail";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { Avatar } from "./threads/Avatar";
import { formatTime } from "./threads/format";
import { SidebarMenuButton, useSidebar } from "@view/components/ui/sidebar";

type MailBackend = Pick<Backend, "inbox" | "mailPreview">;
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const shortTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

function Preview({ message, load }: { message: MailSummary; load: MailBackend["mailPreview"] }) {
  const [text, setText] = useState<string>();
  const [failed, setFailed] = useState(false);
  const fetchBody = useCallback(() => {
    void load(message.id).then(setText, () => setFailed(true));
  }, [message.id, load]);
  useEffect(fetchBody, [fetchBody]);
  return (
    <article
      aria-label="Email preview"
      className="scroll-fade min-h-0 flex-1 overflow-y-auto px-5 py-4 select-text"
    >
      <div className="mx-auto max-w-2xl wrap-anywhere">
        <h1 className="text-lg font-semibold tracking-tight">{message.subject}</h1>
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
        ) : (
          <div className="text-sm leading-relaxed whitespace-pre-wrap">
            {text === undefined ? "Loading email…" : text || "This email has no text."}
          </div>
        )}
      </div>
    </article>
  );
}

export function MailView({
  backend,
  sidebar,
}: {
  backend: MailBackend;
  sidebar: HTMLDivElement | null;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  const [inbox, setInbox] = useState<Inbox | null>();
  const [selected, select] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const message = inbox?.messages.find((row) => row.id === selected) ?? inbox?.messages[0];

  const request = useCallback(
    (params: InboxRequest) => {
      void backend
        .inbox(params)
        .then(
          (page) => {
            if (page && params !== "disconnect" && params.offset) {
              setInbox((previous) => {
                const rows = new Map(previous?.messages.map((row) => [row.id, row]));
                for (const row of page.messages) rows.set(row.id, row);
                return { ...page, messages: [...rows.values()] };
              });
            } else {
              setInbox(page);
              if (!page) select(undefined);
            }
          },
          (reason) => {
            setError(reason instanceof Error ? reason.message : "Couldn’t load your inbox.");
            setInbox((previous) => previous ?? null);
          },
        )
        .finally(() => setBusy(false));
    },
    [backend],
  );
  useEffect(() => {
    void request({});
  }, [request]);
  function load(params: InboxRequest) {
    setBusy(true);
    setError("");
    void request(params);
  }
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
                  {inbox?.email ?? (busy ? "Connecting…" : "Not connected")}
                </p>
              </div>
              {inbox && (
                <>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Refresh inbox"
                    title="Refresh inbox"
                    disabled={busy}
                    onClick={() => load({})}
                  >
                    <RefreshCw className={busy ? "animate-spin" : ""} />
                  </Button>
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
                  return (
                    <SidebarMenuButton
                      key={row.id}
                      isActive={row.id === message?.id}
                      aria-current={row.id === message?.id}
                      className="h-auto flex-col items-stretch gap-0.5 rounded-lg px-2 py-1.5"
                      onClick={() => {
                        select(row.id);
                        if (isMobile) setOpenMobile(false);
                      }}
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
      {message ? (
        <Preview key={message.id} message={message} load={backend.mailPreview} />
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
    </>
  );
}
