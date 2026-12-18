import { ChevronDown, GitPullRequest, Pencil, Plus, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  parseMR,
  type ReviewPreset,
  type ReviewRequest,
  type Reviews as ReviewService,
} from "@domain/reviews";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import {
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@view/components/ui/command";
import { Input } from "@view/components/ui/input";
import { Textarea } from "@view/components/ui/textarea";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function Reviews({
  reviews,
  initialUrl,
  server,
  onDraft,
  onSettings,
}: {
  reviews: ReviewService;
  initialUrl: string;
  server?: string;
  onDraft: (draft: { channelId: string; text: string }) => void;
  onSettings: () => void;
}) {
  const { send } = AppActor.useActorRef();
  const categories = AppActor.useSelector((s) => s.context.channels);
  const channels = categories?.flatMap((category) => category.channels);
  const [presets, setPresets] = useState<ReviewPreset[]>([]);
  const [editing, setEditing] = useState<ReviewPreset | "new">();
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(true);
  const [failure, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const mounted = useRef(false);
  const template = useRef<HTMLTextAreaElement>(null);
  const matched = server && parseMR(server, url.trim());

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    send({ type: "channels" });
    reviews({ action: "list" })
      .then(
        (result) => {
          if (!cancelled) setPresets(result.presets);
        },
        (error) => {
          if (!cancelled) setError(message(error));
        },
      )
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
      mounted.current = false;
    };
  }, [reviews, send]);

  function edit(preset?: ReviewPreset | "new") {
    setConfirmDelete(false);
    setError("");
    setEditing(preset);
  }

  async function run(request: ReviewRequest) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await reviews(request);
      if (!mounted.current) return;
      if (request.action === "prepare") {
        if (!result.draft) throw new Error("Couldn’t prepare the review draft.");
        onDraft(result.draft);
      } else {
        setPresets(result.presets);
        edit();
      }
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }

  const feedback = failure && (
    <p role="alert" className="px-4 py-2 text-sm text-destructive">
      {failure}
    </p>
  );
  if (editing) {
    const preset = editing === "new" ? undefined : editing;
    const destinations = channels?.filter((channel) => !channel.direct);
    return (
      <form
        className="max-h-[80vh] overflow-y-auto p-4 text-sm"
        onKeyDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const field = (key: string) => String(data.get(key) ?? "").trim();
          void run({
            action: "save",
            preset: {
              id: preset?.id,
              name: field("name"),
              channelId: field("channel"),
              mentions: field("mentions")
                .split(/[\s,]+/)
                .map((name) => name.replace(/^@/, ""))
                .filter(Boolean),
              template: field("template"),
            },
          });
        }}
      >
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <h2 className="flex items-center gap-2 pr-6 font-medium">
            <GitPullRequest className="size-4 text-muted-foreground" aria-hidden />
            {preset ? "Edit review preset" : "New review preset"}
          </h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
            <label className="grid min-w-0 gap-1.5 text-xs font-medium">
              Preset name
              <Input
                autoFocus
                name="name"
                required
                placeholder="Backend review"
                defaultValue={preset?.name}
              />
            </label>
            <label className="grid min-w-0 gap-1.5 text-xs font-medium">
              Channel
              <span className="relative min-w-0">
                <select
                  key={destinations ? "ready" : "loading"}
                  className="h-9 w-full appearance-none truncate rounded-md border border-input bg-transparent pr-8 pl-3 text-sm font-normal shadow-xs outline-none invalid:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
                  required
                  name="channel"
                  defaultValue={
                    destinations?.some((c) => c.id === preset?.channelId) ? preset?.channelId : ""
                  }
                >
                  <option disabled value="">
                    {!destinations
                      ? "Loading channels…"
                      : destinations.length
                        ? "Choose a channel"
                        : "No channels available"}
                  </option>
                  {destinations?.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      ~{channel.name}
                      {channel.team && " · " + channel.team}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
              </span>
            </label>
          </div>
          <label className="grid gap-1.5 text-xs font-medium">
            <span>
              Mentions <span className="font-normal text-muted-foreground">· Optional</span>
            </span>
            <Input
              name="mentions"
              placeholder="@alice, @bob"
              defaultValue={preset?.mentions.map((user) => "@" + user).join(", ")}
            />
            <span className="font-normal text-muted-foreground">
              Insert Handles to place mentions. Without {"{{handles}}"}, they appear at the start.
            </span>
          </label>
          <div className="grid gap-1.5">
            <label htmlFor="review-template" className="text-xs font-medium">
              Message template
            </label>
            <Textarea
              id="review-template"
              ref={template}
              className="min-h-20 resize-y"
              required
              name="template"
              defaultValue={
                preset?.template ?? "{{handles}} Please review [{{title}}]({{url}}) in {{repo}}."
              }
            />
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              Insert
              {Object.entries({
                handles: "Handles",
                title: "MR title",
                repo: "Repository",
                url: "MR link",
              }).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    const field = template.current!;
                    field.setRangeText(
                      "{{" + key + "}}",
                      field.selectionStart,
                      field.selectionEnd,
                      "end",
                    );
                    field.focus();
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          {feedback}
          <div className="flex justify-end gap-2 border-t pt-3">
            {preset && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto text-destructive"
                onClick={() => {
                  if (confirmDelete) void run({ action: "delete", id: preset.id });
                  else setConfirmDelete(true);
                }}
                onBlur={() => setConfirmDelete(false)}
              >
                {confirmDelete ? "Confirm delete" : "Delete"}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => edit()}>
              Cancel
            </Button>
            <Button type="submit" disabled={!destinations?.length}>
              {preset ? "Save changes" : "Create preset"}
            </Button>
          </div>
        </fieldset>
      </form>
    );
  }

  return (
    <>
      <CommandInput
        autoFocus
        placeholder="Paste a GitLab merge request URL…"
        value={url}
        onValueChange={(value) => {
          setUrl(value);
          setError("");
        }}
      />
      {feedback}
      {busy ? (
        <p role="status" className="p-4 text-sm text-muted-foreground">
          Loading…
        </p>
      ) : (
        <CommandList>
          {!server ? (
            <CommandItem onSelect={onSettings}>
              <Settings />
              Configure GitLab in Settings
            </CommandItem>
          ) : (
            url.trim() &&
            !matched && (
              <p className="px-4 py-2 text-sm text-muted-foreground">
                Enter a merge request URL from {server}.
              </p>
            )
          )}
          <CommandGroup heading={matched ? "Prepare a draft with…" : "Review presets"}>
            {presets.map((preset) => {
              const channel = channels?.find(({ id }) => id === preset.channelId);
              return (
                <CommandItem
                  key={preset.id}
                  value={preset.id}
                  onSelect={() =>
                    matched
                      ? void run({ action: "prepare", id: preset.id, url: url.trim() })
                      : edit(preset)
                  }
                >
                  {matched ? <GitPullRequest /> : <Pencil />}
                  <span className="truncate">{preset.name}</span>
                  {channel && (
                    <span className="truncate text-muted-foreground">
                      {channel.direct ? "@" : "~"}
                      {channel.name}
                    </span>
                  )}
                  <CommandShortcut>{matched ? "Draft" : "Edit"}</CommandShortcut>
                </CommandItem>
              );
            })}
            <CommandItem onSelect={() => edit("new")}>
              <Plus />
              New review preset
            </CommandItem>
          </CommandGroup>
        </CommandList>
      )}
    </>
  );
}
