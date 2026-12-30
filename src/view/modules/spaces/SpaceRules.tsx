import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Ellipsis,
  EyeOff,
  GripVertical,
  Hash,
  ListFilter,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { motion, Reorder, useDragControls } from "motion/react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useEffect, useState } from "react";

import { hasProvider } from "@domain/settings";
import type { ListedChannel, SpaceRule } from "@domain/thread";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@view/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@view/components/ui/sheet";
import { cn } from "@view/lib/tw";
import { RoutingActivity } from "./RoutingActivity";

type Props = Pick<Backend, "spaceRules">;
type Draft = SpaceRule & { key: string };
const columns =
  "grid grid-cols-[50px_minmax(0,1.55fr)_27px_minmax(0,1fr)_34px] items-center @max-[28rem]:grid-cols-[30px_minmax(0,1.22fr)_17px_minmax(0,1fr)_32px]";
const menu = "rounded-xl border-0 shadow-xl dark:ring-1 dark:ring-white/10";
const cell =
  "min-h-9 min-w-0 rounded-md px-2 py-1.5 text-left text-sm font-medium hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workspace-focus outline-none data-[state=open]:bg-foreground/5 @max-[28rem]:px-1 @max-[28rem]:text-[13px]";

export function SpaceRules({
  spaceRules,
  disabled,
  onNavigate,
}: Props & { disabled: boolean; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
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
          <span className="space-action-label">Space rules</span>
        </Button>
      </SheetTrigger>
      <SheetContent
        side="top"
        className="space-sheet @container mx-auto max-h-[85dvh] max-w-[548px] gap-0 rounded-b-2xl border-0 bg-card p-2 shadow-2xl outline-none dark:ring-1 dark:ring-white/10"
      >
        <SheetHeader className="shrink-0 gap-0.5 pt-1 pr-2 pb-3 pl-2.5 @max-[28rem]:pl-1.5">
          <div className="flex items-center justify-between pr-8">
            <SheetTitle className="tracking-tight">Space rules</SheetTitle>
            <RoutingActivity
              inSheet
              disabled={disabled}
              onNavigate={() => {
                close();
                onNavigate();
              }}
            />
          </div>
          <SheetDescription className="text-[13px] leading-5 text-pretty @max-[28rem]:text-xs">
            When a followed thread in Guest gets a message,{" "}
            <strong className="font-semibold">the first match wins.</strong>
          </SheetDescription>
        </SheetHeader>
        <RuleEditor spaceRules={spaceRules} close={close} />
      </SheetContent>
    </Sheet>
  );
}

function RuleEditor({ spaceRules, close }: Props & { close: () => void }) {
  const { send } = AppActor.useActorRef();
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const categories = AppActor.useSelector((s) => s.context.channels);
  const [rules, setRules] = useState<Draft[]>();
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

  const channels = new Map(
    categories?.flatMap((group) => group.channels.map((channel) => [channel.id, channel] as const)),
  );
  const first = new Map<string, number>();
  rules.forEach((rule, index) => {
    for (const id of rule.channelIds) if (!first.has(id)) first.set(id, index);
  });
  const incomplete = rules.some((rule) => !rule.channelIds.length);
  const save = async () => {
    setSaving(true);
    try {
      await spaceRules(rules.map(({ channelIds, spaceId }) => ({ channelIds, spaceId })));
      close();
    } catch {
      setError("Couldn’t save space rules. Please try again.");
      setSaving(false);
    }
  };
  return (
    <>
      <motion.div
        layoutScroll
        inert={saving}
        className="overflow-y-auto overscroll-contain text-[13px]"
      >
        {rules.length ? (
          <>
            <div
              aria-hidden
              className={cn(columns, "pt-1.5 pb-1 text-xs font-medium text-muted-foreground")}
            >
              <span className="text-center">
                <span className="@max-[28rem]:hidden">Order</span>
                <span className="@min-[28rem]:hidden">#</span>
              </span>
              <span className="pl-2 @max-[28rem]:pl-1">Channels</span>
              <span className="col-start-4 pl-2 @max-[28rem]:pl-1">Move to</span>
            </div>
            <Reorder.Group
              as="ol"
              axis="y"
              aria-label="Channel rules"
              values={rules}
              onReorder={setRules}
            >
              {rules.map((rule, index) => (
                <RuleRow
                  key={rule.key}
                  rule={rule}
                  index={index}
                  last={index === rules.length - 1}
                  channels={channels}
                  loading={!categories}
                  first={first}
                  update={(patch) => setRules(rules.with(index, { ...rule, ...patch }))}
                  move={(to) => setRules(rules.toSpliced(index, 1).toSpliced(to, 0, rule))}
                  remove={() => setRules(rules.toSpliced(index, 1))}
                />
              ))}
            </Reorder.Group>
          </>
        ) : (
          <div className="mt-9 flex flex-col items-center gap-1.5 text-center text-muted-foreground">
            <ListFilter className="mb-1 size-6" />
            <h3 className="text-sm font-semibold text-foreground">No channel rules yet.</h3>
            <p className="max-w-68 text-xs">
              Choose channels and a destination to move matching threads out of Guest.
            </p>
          </div>
        )}
        <Button
          variant={rules.length ? "workspace" : "secondary"}
          size="sm"
          className={cn(
            "flex text-[13px]",
            rules.length ? "mt-1 ml-12 @max-[28rem]:ml-6" : "mx-auto mt-3.5 mb-7",
          )}
          onClick={() =>
            setRules([
              ...rules,
              { key: crypto.randomUUID(), channelIds: [], spaceId: spaces[0]!.id },
            ])
          }
        >
          <Plus /> Add rule
        </Button>
        <AiRouting />
      </motion.div>
      <SheetFooter className="shrink-0 gap-1 px-1 pt-3 pb-1">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-1">
          {incomplete && (
            <span className="mr-auto text-xs text-amber-700 dark:text-amber-300">
              Pick channels to save.
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="text-[13px]"
            onClick={close}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button size="sm" className="text-[13px]" disabled={saving || incomplete} onClick={save}>
            {saving ? "Saving…" : "Save rules"}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}

type RowProps = {
  rule: Draft;
  index: number;
  last: boolean;
  channels: ReadonlyMap<string, ListedChannel>;
  loading: boolean;
  first: ReadonlyMap<string, number>;
  update: (patch: Partial<SpaceRule>) => void;
  move: (to: number) => void;
  remove: () => void;
};

function RuleRow({ rule, index, last, channels, loading, first, update, move, remove }: RowProps) {
  const drag = useDragControls();
  const { channelIds, spaceId } = rule;
  const name = (id: string) =>
    channels.get(id)?.name ?? (loading ? "Loading…" : "Unavailable channel");
  const earlier = (id: string) => (first.get(id) ?? index) < index;
  const toggle = (id: string) =>
    update({
      channelIds: channelIds.includes(id)
        ? channelIds.filter((other) => other !== id)
        : [...channelIds, id],
    });
  const unavailable = loading ? [] : channelIds.filter((id) => !channels.has(id));

  return (
    <Reorder.Item
      value={rule}
      dragControls={drag}
      dragListener={false}
      layout="position"
      aria-label={`Rule ${index + 1}`}
      className={cn(
        columns,
        "relative min-h-[45px] rounded-lg bg-card py-1 hover:bg-secondary focus-within:bg-secondary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workspace-focus focus-visible:outline-none",
      )}
      whileDrag={{ boxShadow: "0 4px 16px #0002" }}
    >
      <span
        className="flex touch-none items-center justify-center gap-1 self-stretch text-xs font-medium text-muted-foreground tabular-nums select-none cursor-grab active:cursor-grabbing"
        title="Drag to reorder"
        onPointerDown={(event) => drag.start(event)}
      >
        <GripVertical className="size-4 opacity-75 @max-[28rem]:hidden" />
        {index + 1}
      </span>
      <Popover defaultOpen={!channelIds.length}>
        <PopoverTrigger asChild>
          <button
            className={cn(cell, "group flex flex-wrap items-center gap-x-2 gap-y-0.5")}
            aria-label={`Channels for rule ${index + 1}: ${channelIds.map(name).join(", ") || "Pick channels"}`}
          >
            {!channelIds.length && (
              <span className="text-amber-700 dark:text-amber-300">Pick channels</span>
            )}
            {channelIds.map((id) => {
              const Icon = channels.get(id)?.direct ? AtSign : Hash;
              return (
                <span
                  key={id}
                  className={cn(
                    "flex min-w-0 items-center gap-0.5",
                    earlier(id) && "text-amber-700 dark:text-amber-300",
                  )}
                >
                  <Icon className="size-3.5 shrink-0 opacity-65" />
                  <span className="truncate">{name(id)}</span>
                </span>
              );
            })}
            <ChevronDown className="ml-auto size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 @max-[28rem]:hidden" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={8}
          aria-label="Choose channels"
          className={cn(menu, "w-73 max-w-[calc(100vw-16px)] p-1.5")}
        >
          <Command className="max-h-[calc(var(--radix-popover-content-available-height)-12px)] gap-1 [&_[data-slot=command-input-wrapper]]:shrink-0 [&_[data-slot=command-input-wrapper]]:rounded-lg [&_[data-slot=command-input-wrapper]]:border-0 [&_[data-slot=command-input-wrapper]]:bg-foreground/6 [&_[data-slot=command-input-wrapper]:focus-within]:ring-2 [&_[data-slot=command-input-wrapper]:focus-within]:ring-inset [&_[data-slot=command-input-wrapper]:focus-within]:ring-workspace-focus">
            <CommandInput placeholder="Search channels…" />
            <CommandList className="max-h-54">
              <CommandEmpty>{loading ? "Loading channels…" : "No matching channels."}</CommandEmpty>
              {unavailable.map((id) => (
                <CommandItem key={id} value={id} onSelect={() => toggle(id)}>
                  Unavailable channel <Check className="ml-auto" />
                </CommandItem>
              ))}
              {Array.from(channels.values(), (channel) => {
                const Icon = channel.direct ? AtSign : Hash;
                const selected = channelIds.includes(channel.id);
                const hint = earlier(channel.id)
                  ? `Rule ${first.get(channel.id)! + 1}`
                  : channel.team;
                return (
                  <CommandItem
                    key={channel.id}
                    aria-label={channel.name}
                    aria-description={hint}
                    aria-checked={selected}
                    value={`${channel.name} ${channel.slug ?? ""} ${channel.team ?? ""} ${channel.id}`}
                    onSelect={() => toggle(channel.id)}
                    className="rounded-md text-[13px]"
                  >
                    <Icon className="size-3.5" />
                    <span className="truncate">{channel.name}</span>
                    <span className="ml-auto truncate text-xs text-muted-foreground">{hint}</span>
                    {selected && <Check />}
                  </CommandItem>
                );
              })}
            </CommandList>
            <div className="flex items-center justify-between pl-2 text-xs text-muted-foreground">
              {channelIds.length} selected
              <PopoverPrimitive.Close asChild>
                <Button variant="secondary" size="sm" className="text-[13px]">
                  Done
                </Button>
              </PopoverPrimitive.Close>
            </div>
          </Command>
        </PopoverContent>
      </Popover>
      <ArrowRight className="size-4 justify-self-center text-muted-foreground" />
      <Destination value={spaceId} onChange={(id) => update({ spaceId: id })} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="workspace" size="icon-sm" aria-label={`Rule ${index + 1} actions`}>
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={cn(menu, "w-48 p-1.5")}>
          <DropdownMenuItem disabled={!index} onSelect={() => move(index - 1)}>
            <ArrowUp /> Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={last} onSelect={() => move(index + 1)}>
            <ArrowDown /> Move down
          </DropdownMenuItem>
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={remove}>
            <Trash2 /> Delete rule
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {channelIds.filter(earlier).map((id) => (
        <p
          key={id}
          className="col-span-3 col-start-2 flex items-start gap-1 px-2 pb-1 text-xs wrap-anywhere text-amber-700 dark:text-amber-300 @max-[28rem]:px-1"
        >
          <CornerDownRight className="mt-0.5 size-3.5 shrink-0" />
          Rule {first.get(id)! + 1} already handles {name(id)}.
        </p>
      ))}
    </Reorder.Item>
  );
}

function Destination({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label="Move to"
        className={cn(
          cell,
          "h-auto! w-full border-0 shadow-none dark:bg-transparent dark:hover:bg-foreground/5 @max-[28rem]:[&>svg]:hidden",
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="start"
        className={cn(menu, "min-w-48 max-w-[calc(100vw-16px)]")}
      >
        {spaces.map((space) => (
          <SelectItem value={space.id} key={space.id} textValue={space.name}>
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
              <span className="truncate">{space.name}</span>
              {hidden.includes(space.id) && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <EyeOff className="size-3.5" />
                  Hidden
                </span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function AiRouting() {
  const settings = AppActor.useSelector((s) => s.context.settings);
  if (!hasProvider(settings)) return null;
  const provider = settings.aiProvider === "claude" ? "Claude" : "Codex";
  return (
    <details className="group mt-3 rounded-xl bg-foreground/6">
      <summary className="flex cursor-pointer items-center gap-2.5 rounded-xl p-3 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workspace-focus @max-[28rem]:gap-1.5 @max-[28rem]:px-2">
        <Sparkles className="size-4 shrink-0" />
        <span className="flex-1">
          <strong className="font-semibold">AI routing</strong>
          <span className="block text-xs text-muted-foreground">
            {settings.aiRouting
              ? `${provider} checks unmatched mentions.`
              : "Unmatched mentions stay in Guest."}
          </span>
        </span>
        <span
          className={cn(
            "size-1.5 rounded-full",
            settings.aiRouting ? "bg-emerald-500" : "bg-muted-foreground",
          )}
        />
        <span className="text-xs font-medium">{settings.aiRouting ? "On" : "Off"}</span>
        <ChevronRight className="size-4 text-muted-foreground group-open:rotate-90" />
      </summary>
      <div className="space-y-1.5 pr-3 pb-3 pl-9 text-xs leading-relaxed text-pretty text-muted-foreground">
        <p>
          When enabled, Horse sends {provider} the channel, root post, mention and opted-in space
          descriptions for unmatched mentions. If none match, the thread stays in Guest.
        </p>
        <p>
          Toggle routing with the sparkles button in Spaces. Choose a model in Settings → Models.
          Opt in under Description &amp; AI for each space.
        </p>
      </div>
    </details>
  );
}
