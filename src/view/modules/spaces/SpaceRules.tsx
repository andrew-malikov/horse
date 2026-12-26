import { ArrowDown, ArrowUp, Check, ChevronDown, ListFilter, Plus, Trash2, X } from "lucide-react";
import { type ComponentProps, useEffect, useState } from "react";

import { hasProvider, type RoutingOptions } from "@domain/settings";
import type { SpaceRule } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@view/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@view/components/ui/sheet";

type Props = Pick<Backend, "spaceRules" | "routingOptions">;

export function SpaceRules({
  spaceRules,
  routingOptions,
  disabled,
}: Props & { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open && !disabled} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          title="Space rules"
          aria-label="Space rules"
          disabled={disabled}
        >
          <ListFilter />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[85vh] max-w-xl gap-0 rounded-t-xl border-x"
      >
        <SheetHeader className="border-b pr-12">
          <SheetTitle>Space rules</SheetTitle>
          <SheetDescription>
            When a followed Guest thread gets a new message, the first matching rule moves it.
            Threads in other spaces stay put.
          </SheetDescription>
        </SheetHeader>
        <RuleEditor
          routingOptions={routingOptions}
          spaceRules={spaceRules}
          close={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

function RuleEditor({ spaceRules, routingOptions, close }: Props & { close: () => void }) {
  const { send } = AppActor.useActorRef();
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const categories = AppActor.useSelector((s) => s.context.channels);
  const channels = new Map(
    categories?.flatMap((group) => group.channels.map((channel) => [channel.id, channel] as const)),
  );
  const settings = AppActor.useSelector((s) => s.context.settings);
  const available = hasProvider(settings);
  const provider = settings.aiProvider ?? "codex";
  const savedModel = settings.aiModels?.[provider] ?? "";
  const savedEffort = settings.aiEfforts?.[provider] ?? "";
  const [model, setModel] = useState(savedModel);
  const [effort, setEffort] = useState(savedEffort);
  const [options, setOptions] = useState<RoutingOptions | null>();
  useEffect(() => {
    if (!available || !routingOptions) return;
    let active = true;
    void routingOptions(model).then(
      (choices) => {
        if (active) setOptions(choices);
      },
      () => {
        if (active) setOptions(null);
      },
    );
    return () => {
      active = false;
    };
  }, [available, routingOptions, model]);
  const [rules, setRules] = useState<(SpaceRule & { key: string })[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!categories) send({ type: "channels" });
  }, [categories, send]);
  useEffect(() => {
    void spaceRules().then(
      (saved) => setRules(saved.map((rule) => ({ ...rule, key: crypto.randomUUID() }))),
      () => setError("Couldn’t load space rules. Close and reopen to retry."),
    );
  }, [spaceRules]);
  if (!rules)
    return <p className="p-4 text-sm text-muted-foreground">{error || "Loading rules…"}</p>;

  const move = (index: number, to: number) => {
    setRules(rules.toSpliced(index, 1).toSpliced(to, 0, rules[index]!));
  };
  const save = async () => {
    setSaving(true);
    try {
      await spaceRules(rules.map(({ channelIds, spaceId }) => ({ channelIds, spaceId })));
      if (model !== savedModel || effort !== savedEffort)
        send({
          type: "preferences",
          preferences: {
            aiModels: { ...settings.aiModels, [provider]: model },
            aiEfforts: { ...settings.aiEfforts, [provider]: effort },
          },
        });
      close();
    } catch {
      setError("Couldn’t save space rules. Please try again.");
      setSaving(false);
    }
  };
  return (
    <>
      <div className="overflow-y-auto">
        <fieldset disabled={saving} className="min-w-0 space-y-3 p-4 text-sm">
          {available && (
            <div className="space-y-3 rounded-xl border bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">AI routing</h3>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {settings.aiRouting ? "On" : "Off"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                For unmatched mentions, Horse sends the channel, root post, mention and opted-in
                space descriptions to {provider === "codex" ? "Codex" : "Claude"}. Choose a provider
                in Settings → Providers.
              </p>
              {routingOptions && (
                <>
                  <RoutingSelect
                    label="Model"
                    choices={options?.models}
                    value={model}
                    onChange={(value) => {
                      setOptions(undefined);
                      setModel(value);
                      setEffort("");
                    }}
                  />
                  <RoutingSelect
                    label="Effort"
                    choices={options?.efforts}
                    value={effort}
                    onChange={setEffort}
                  />
                  {options === undefined && (
                    <p role="status" className="text-xs text-muted-foreground">
                      Loading provider options…
                    </p>
                  )}
                  {options === null && (
                    <p role="alert" className="text-xs text-destructive">
                      Couldn’t load options. Check the adapter and sign-in in Settings → Providers.
                    </p>
                  )}
                </>
              )}
              <p className="text-xs text-muted-foreground">
                Toggle routing with the sparkles button in Spaces. Opt in under Description & AI for
                each space.
              </p>
            </div>
          )}
          <h3 className="font-medium">Channel rules</h3>
          {!rules.length && <p className="text-muted-foreground">No channel rules yet.</p>}
          {rules.map((rule, index) => {
            const { channelIds, spaceId } = rule;
            const overlaps = channelIds.flatMap((id) => {
              const first = rules.findIndex((other) => other.channelIds.includes(id));
              return first < index
                ? [
                    <p key={id}>
                      Rule {first + 1} already handles {channels.get(id)?.name ?? "this channel"}.
                    </p>,
                  ]
                : [];
            });
            const update = (patch: Partial<SpaceRule>) =>
              setRules(rules.with(index, { ...rule, ...patch }));
            const toggle = (id: string) =>
              update({
                channelIds: channelIds.includes(id)
                  ? channelIds.filter((other) => other !== id)
                  : [...channelIds, id],
              });
            return (
              <section key={rule.key} className="space-y-3 rounded-xl border bg-card p-3">
                <div className="flex items-center gap-1">
                  <span className="mr-auto font-medium">{index + 1}. Message in</span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Move rule ${index + 1} up`}
                    disabled={!index}
                    onClick={() => move(index, index - 1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Move rule ${index + 1} down`}
                    disabled={index === rules.length - 1}
                    onClick={() => move(index, index + 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Delete rule ${index + 1}`}
                    onClick={() => setRules(rules.toSpliced(index, 1))}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {channelIds.map((id) => {
                    const name =
                      channels.get(id)?.name ?? (categories ? "Unavailable channel" : "Loading…");
                    return (
                      <Button
                        key={id}
                        size="xs"
                        variant="secondary"
                        className="max-w-full"
                        aria-label={`Remove ${name}`}
                        onClick={() => toggle(id)}
                      >
                        <span className="truncate">{name}</span>
                        <X />
                      </Button>
                    );
                  })}
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="xs">
                        <Plus />
                        Add channels
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="p-0">
                      <Command>
                        <CommandInput placeholder="Search channels…" />
                        <CommandList>
                          <CommandEmpty>
                            {categories ? "No matching channels." : "Loading channels…"}
                          </CommandEmpty>
                          {Array.from(channels.values(), (channel) => (
                            <CommandItem
                              key={channel.id}
                              value={`${channel.name} ${channel.slug ?? ""} ${channel.team ?? ""} ${channel.id}`}
                              onSelect={() => toggle(channel.id)}
                            >
                              <span className="truncate">{channel.name}</span>
                              <span className="ml-auto truncate text-xs text-muted-foreground">
                                {channel.team}
                              </span>
                              {channelIds.includes(channel.id) && <Check />}
                            </CommandItem>
                          ))}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
                {overlaps.length > 0 && (
                  <div className="text-xs text-muted-foreground">{overlaps}</div>
                )}
                <label className="flex items-center gap-3">
                  Move to
                  <RuleSelect
                    value={spaceId}
                    onChange={(event) => update({ spaceId: event.target.value })}
                  >
                    {spaces.map((space) => (
                      <option key={space.id} value={space.id}>
                        {space.name}
                        {hidden.includes(space.id) && " (hidden)"}
                      </option>
                    ))}
                  </RuleSelect>
                </label>
              </section>
            );
          })}
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() =>
              setRules([
                ...rules,
                { key: crypto.randomUUID(), channelIds: [], spaceId: spaces[0]!.id },
              ])
            }
          >
            <Plus />
            Add rule
          </Button>
        </fieldset>
      </div>
      <SheetFooter className="border-t">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={saving || rules.some((rule) => !rule.channelIds.length)}
            onClick={save}
          >
            {saving ? "Saving…" : "Save rules"}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}

function RuleSelect(props: ComponentProps<"select">) {
  return (
    <span className="relative min-w-0 flex-1">
      <select
        className="h-8 w-full appearance-none truncate rounded-md border border-input bg-background pl-2.5 pr-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:text-muted-foreground dark:bg-input/30"
        {...props}
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}

function RoutingSelect({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices?: RoutingOptions["models"];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center gap-3">
      <span className="w-12">{label}</span>
      <RuleSelect
        disabled={!value && !choices?.length}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Provider default</option>
        {value && !choices?.some((choice) => choice.value === value) && (
          <option disabled value={value}>
            {value}
            {choices && " (unavailable)"}
          </option>
        )}
        {choices?.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.name}
          </option>
        ))}
      </RuleSelect>
    </label>
  );
}
