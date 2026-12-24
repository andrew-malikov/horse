import { ChevronDown, GitPullRequest, Pencil, Plus, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  parseMR,
  type ReviewPreset,
  type ReviewRequest,
  type Reviews as ReviewService,
} from "@domain/reviews";
import type { ListedChannel } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import {
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@view/components/ui/command";
import type { Backend } from "@view/backend";
import { ReviewMentions } from "./ReviewMentions";
import { Input } from "@view/components/ui/input";
import { Textarea } from "@view/components/ui/textarea";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function Reviews({
  reviews,
  users,
  initialUrl,
  server,
  onDraft,
  onSettings,
}: {
  reviews: ReviewService;
  users: Backend["users"];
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
  const mounted = useRef(false);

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
  if (editing)
    return (
      <PresetEditor
        preset={editing === "new" ? undefined : editing}
        channels={channels}
        users={users}
        busy={busy}
        feedback={feedback}
        run={run}
        cancel={() => edit()}
      />
    );

  const link = url.trim();
  const draft = server && parseMR(server, link);
  const action = draft
    ? {
        icon: GitPullRequest,
        label: "Draft",
        heading: "Prepare a draft with…",
        select: (preset: ReviewPreset) => void run({ action: "prepare", id: preset.id, url: link }),
      }
    : { icon: Pencil, label: "Edit", heading: "Review presets", select: edit };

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
            link &&
            !draft && (
              <p className="px-4 py-2 text-sm text-muted-foreground">
                Enter a merge request URL from {server}.
              </p>
            )
          )}
          <CommandGroup heading={action.heading}>
            {presets.map((preset) => {
              const channel = channels?.find(({ id }) => id === preset.channelId);
              return (
                <CommandItem
                  key={preset.id}
                  value={preset.id}
                  onSelect={() => action.select(preset)}
                >
                  <action.icon />
                  <span className="truncate">{preset.name}</span>
                  {channel && (
                    <span className="truncate text-muted-foreground">
                      {channel.direct ? "@" : "~"}
                      {channel.name}
                    </span>
                  )}
                  <CommandShortcut>{action.label}</CommandShortcut>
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

function PresetEditor({
  preset,
  channels,
  users,
  busy,
  feedback,
  run,
  cancel,
}: {
  preset?: ReviewPreset;
  channels?: ListedChannel[];
  users: Backend["users"];
  busy: boolean;
  feedback: React.ReactNode;
  run: (request: ReviewRequest) => Promise<void>;
  cancel: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [channelId, setChannelId] = useState(preset?.channelId ?? "");
  const template = useRef<HTMLTextAreaElement>(null);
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
          <ChannelSelect destinations={destinations} selected={channelId} onSelect={setChannelId} />
        </div>
        <ReviewMentions users={users} channelId={channelId} mentions={preset?.mentions} />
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
          <Button type="button" variant="outline" onClick={cancel}>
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

function ChannelSelect({
  destinations,
  selected,
  onSelect,
}: {
  destinations?: ListedChannel[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-xs font-medium">
      Channel
      <span className="relative min-w-0">
        <select
          className="h-9 w-full appearance-none truncate rounded-md border border-input bg-transparent pr-8 pl-3 text-sm font-normal shadow-xs outline-none invalid:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          required
          name="channel"
          onChange={(event) => onSelect(event.currentTarget.value)}
          value={destinations?.some((c) => c.id === selected) ? selected : ""}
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
  );
}
