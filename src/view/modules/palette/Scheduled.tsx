import { useEffect, useState } from "react";
import type { ScheduledList, ScheduledMessage, ScheduleChange } from "@domain/scheduled";
import type { Backend } from "@view/backend";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { CommandInput, CommandItem, CommandList } from "@view/components/ui/command";

function localTime(at: number) {
  return new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function Scheduled({ backend, onOpen }: { backend: Backend; onOpen: () => void }) {
  const { send } = AppActor.useActorRef();
  const [query, setQuery] = useState("");
  const [list, setList] = useState<ScheduledList>();

  const [item, select] = useState<ScheduledMessage>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (list || error) return;
    let stale = false;
    backend.scheduled().then(
      (data) => {
        if (!stale) setList(data);
      },
      (e) => {
        if (!stale) setError(String(e));
      },
    );
    return () => {
      stale = true;
    };
  }, [backend, list, error]);
  function back() {
    select(undefined);
    setConfirm(false);
    setList(undefined);
    setError("");
  }
  async function save(change: ScheduleChange) {
    setBusy(true);
    setError("");
    try {
      await backend.changeSchedule(change);
      setNotice(
        change.action === "cancel" ? "Scheduled message cancelled." : "Scheduled message updated.",
      );
      back();
    } catch (e) {
      setError(String(e) + " Return to the list to refresh.");
    } finally {
      setBusy(false);
    }
  }
  const rows = list?.items.filter((p) =>
    [p.channel, p.text, p.rootId, new Date(p.at).toLocaleString()]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  if (item)
    return (
      <form
        className="grid gap-3 p-4 text-sm"
        onKeyDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || confirm) return;
          const data = new FormData(e.currentTarget);
          const time = String(data.get("at"));
          void save({
            action: "update",
            id: item.id,
            teamId: item.teamId,
            version: item.version,
            text: String(data.get("text")),
            at: time === localTime(item.at) ? item.at : new Date(time).getTime(),
          });
        }}
      >
        <strong className="pr-8">
          {item.channel} · {item.rootId ? "Thread reply" : "Channel post"}
        </strong>
        <textarea
          className="rounded border p-2"
          name="text"
          aria-label="Message"
          rows={5}
          defaultValue={item.text}
          autoFocus
        />
        {item.files > 0 && <p>{item.files} attached · Files will be kept</p>}
        <label>
          Send at{" "}
          <input
            className="rounded border p-1"
            type="datetime-local"
            required
            name="at"
            defaultValue={localTime(item.at)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <fieldset disabled={busy} className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={back}>
            Back
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              onOpen();
              send({
                type: "openSearchResult",
                result: item.rootId
                  ? { kind: "message", id: item.rootId }
                  : { kind: "channel", id: item.channelId },
              });
            }}
          >
            Open {item.rootId ? "thread" : "channel"}
          </Button>
          {confirm ? (
            <>
              <Button type="button" size="sm" onClick={() => setConfirm(false)}>
                Keep
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() =>
                  void save({
                    action: "cancel",
                    id: item.id,
                    teamId: item.teamId,
                    version: item.version,
                  })
                }
              >
                Confirm cancellation
              </Button>
            </>
          ) : (
            <>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(true)}>
                Cancel message
              </Button>
              <Button size="sm" type="submit">
                Save
              </Button>
            </>
          )}
        </fieldset>
      </form>
    );
  return (
    <>
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Search scheduled messages…"
      />
      <div className="flex items-center justify-between border-b px-3 py-1 text-sm">
        Scheduled
        <Button
          size="xs"
          variant="ghost"
          onKeyDown={(e) => e.stopPropagation()}
          onClick={() => {
            setNotice("");
            setList(undefined);
            setError("");
          }}
        >
          Refresh
        </Button>
      </div>
      <div role="status" className="px-3 text-sm">
        {notice}{" "}
        {error ||
          (!list
            ? "Loading…"
            : list.incomplete
              ? "Some teams couldn’t be loaded."
              : !rows?.length
                ? query
                  ? "No matches."
                  : "No scheduled messages."
                : "")}
      </div>
      <CommandList>
        {rows?.map((p) => (
          <CommandItem
            key={p.id}
            value={p.id}
            onSelect={() => {
              select(p);
              setNotice("");
            }}
          >
            <div className="min-w-0 flex-1">
              <div className="flex gap-2 text-xs text-muted-foreground">
                <span className="truncate">
                  {p.channel}
                  {p.rootId ? " · Thread reply" : ""}
                </span>
                <time className="ml-auto">{new Date(p.at).toLocaleString()}</time>
              </div>
              <div className="line-clamp-2 wrap-anywhere">{p.text}</div>
              {p.files > 0 && <span>{p.files} attached</span>}
              {p.error && <p className="text-destructive">Delivery failed · {p.error}</p>}
            </div>
          </CommandItem>
        ))}
      </CommandList>
    </>
  );
}
