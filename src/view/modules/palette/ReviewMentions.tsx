import { useEffect, useRef, useState } from "react";
import type { MentionUser } from "@domain/thread";
import type { Backend } from "@view/backend";
import { Input } from "@view/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@view/components/ui/popover";
import { Avatar } from "../messages/Avatar";

function handleAt(input: HTMLInputElement) {
  const { value, selectionStart: caret, selectionEnd } = input;
  if (caret === null || caret !== selectionEnd) return;
  const prefix = value.slice(0, caret).split(/[\s,]/).at(-1)!;
  if (!/^@?[\w.-]+$|^@$/.test(prefix)) return;
  const suffix = value.slice(caret).match(/^[^\s,]*/)![0];
  return {
    term: prefix.replace(/^@/, ""),
    start: caret - prefix.length,
    end: caret + suffix.length,
  };
}

export function ReviewMentions({
  users,
  channelId,
  mentions,
}: {
  channelId: string;
  users: Backend["users"];
  mentions?: string[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [handle, setHandle] = useState<ReturnType<typeof handleAt>>();
  const [results, setResults] = useState<MentionUser[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void users(handle.term, channelId).then(
        (people) => {
          if (!cancelled) setResults(people.slice(0, 6));
        },
        () => {},
      );
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [channelId, handle, users]);

  function search(field: HTMLInputElement) {
    setHandle(handleAt(field));
    setResults([]);
    setActive(0);
  }

  function choose(user: MentionUser) {
    const field = input.current;
    if (!field || !handle) return;
    const separator = handle.end === field.value.length ? ", " : "";
    field.setRangeText("@" + user.username + separator, handle.start, handle.end, "end");
    setHandle(undefined);
  }

  const open = !!handle && results.length > 0;
  return (
    <div className="grid gap-1.5 text-xs font-medium">
      <label htmlFor="review-mentions">
        Mentions <span className="font-normal text-muted-foreground">· Optional</span>
      </label>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (!next) setHandle(undefined);
        }}
      >
        <PopoverAnchor asChild>
          <Input
            id="review-mentions"
            ref={input}
            name="mentions"
            placeholder="@alice, @bob"
            defaultValue={mentions?.map((user) => "@" + user).join(", ")}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? "review-people" : undefined}
            aria-activedescendant={open ? "review-person-" + active : undefined}
            onChange={(event) => search(event.currentTarget)}
            onClick={(event) => search(event.currentTarget)}
            onBlur={() => setHandle(undefined)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
                setHandle(undefined);
              if (!open) return;
              if (event.key === "Enter") choose(results[active]!);
              else {
                const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
                if (!step) return;
                setActive((active + step + results.length) % results.length);
              }
              event.preventDefault();
            }}
          />
        </PopoverAnchor>
        <PopoverContent
          className="w-(--radix-popover-trigger-width) p-1 text-sm"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
        >
          <ul id="review-people" role="listbox" aria-label="Mention">
            {results.map((user, index) => (
              <li
                key={user.username}
                id={"review-person-" + index}
                role="option"
                aria-selected={index === active}
                className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 aria-selected:bg-accent"
                onMouseMove={() => setActive(index)}
                onClick={() => choose(user)}
              >
                <Avatar name={user.name} src={user.avatar} className="size-5 text-[8px]" />
                <span className="truncate">{user.name}</span>
                <span className="truncate text-muted-foreground">@{user.username}</span>
              </li>
            ))}
          </ul>
        </PopoverContent>
      </Popover>
      <span className="font-normal text-muted-foreground">
        Insert Handles to place mentions. Without {"{{handles}}"}, they appear at the start.
      </span>
    </div>
  );
}
