import type { CustomStatus, Status } from "@domain/thread";
import { format } from "date-fns";
import { type ReactNode, useRef, useState } from "react";
import { availabilityLabels, remember, statusPresets, type StatusPreset } from "@view/preferences";
import { BookmarkCheck, BookmarkPlus, Clock, Smile, X } from "lucide-react";
import { useConversationServices } from "@view/backend";
import { standardEmoji } from "@shared/emoji";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { Calendar } from "@view/components/ui/calendar";
import { TimeFields } from "@view/components/ui/date-time-picker";
import { Input } from "@view/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger, popoverCard } from "@view/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@view/components/ui/select";
import { formatUntil } from "@view/modules/messages/format";
import { useEmojiUsage } from "../messages/useEmojiSearch";
import { CustomStatusEmoji } from "@view/modules/messages/Markdown";
import { ReactionPicker } from "@view/modules/messages/ReactionPicker";
import { StatusDot } from "@view/modules/messages/Avatar";

function StatusField({
  label,
  heading,
  children,
}: {
  label: string;
  heading?: boolean;
  children: ReactNode;
}) {
  const Label = heading ? "h3" : "span";
  return (
    <div className="grid grid-cols-1 items-start @min-[17rem]:grid-cols-[5.125rem_minmax(0,1fr)]">
      <Label className="px-2.5 py-1 text-xs font-medium text-muted-foreground @min-[17rem]:py-2">
        {label}
      </Label>
      {children}
    </div>
  );
}

function StatusSelect({
  label,
  ariaLabel,
  value,
  onValueChange,
  icon,
  displayValue,
  children,
}: {
  label: string;
  ariaLabel: string;
  value: string;
  onValueChange: (value: string) => void;
  icon?: ReactNode;
  displayValue?: string;
  children: ReactNode;
}) {
  return (
    <StatusField label={label}>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger
          size="sm"
          aria-label={ariaLabel}
          className="w-full min-w-0 gap-2.5 border-0 px-2.5 text-sm shadow-none hover:bg-foreground/6 dark:bg-transparent dark:hover:bg-foreground/6 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workspace-focus data-[size=sm]:h-8.5 *:data-[slot=select-value]:mr-auto"
        >
          {icon}
          <SelectValue>{displayValue}</SelectValue>
        </SelectTrigger>
        <SelectContent className={`${popoverCard} rounded-xl p-0`}>{children}</SelectContent>
      </Select>
    </StatusField>
  );
}

function presetDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  if (!hours) return `${minutes}m`;
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}

export function CustomStatusForm({
  account,
  status,
  current,
  onClose,
}: {
  account: string;
  status: Status;
  current?: CustomStatus;
  onClose: () => void;
}) {
  const { emojiImage } = useConversationServices();
  const { send } = AppActor.useActorRef();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(current?.text ?? "");
  const [icon, setIcon] = useState({ emoji: current?.emoji ?? "", emojiSrc: current?.emojiSrc });
  const [picking, setPicking] = useState(false);
  const [duration, setDuration] = useState(current?.until ? "keep" : "never");
  const [now, setNow] = useState(Date.now);
  const [time, setTime] = useState(() =>
    new Date(current?.until ?? now + 3_600_000).setSeconds(0, 0),
  );
  const [availability, setAvailability] = useState<Status>();
  const { remember: rememberEmoji } = useEmojiUsage();
  const draft = { emoji: icon.emoji || "speech_balloon", text: text.trim() };

  // Presets store a reusable interval, while Save keeps the exact time chosen.
  function timingAt(at: number) {
    const until = duration === "custom" ? time : duration === "keep" ? current?.until : undefined;
    if (until !== undefined) {
      return { until, minutes: Math.ceil((until - at) / 60_000), invalidTime: until <= at };
    }
    const minutes = duration === "never" ? undefined : Number(duration);
    return { until: minutes && at + minutes * 60_000, minutes, invalidTime: false };
  }

  const { minutes, invalidTime } = timingAt(now);
  const valid = !!(draft.text || icon.emoji) && !invalidTime;
  const preset = { ...draft, emojiSrc: icon.emojiSrc, minutes, availability };

  const key = "horse.statusPresets." + account;
  const [presets, setPresets] = useState(() => statusPresets(key));
  const draftKey = presetKey(preset);
  const duplicate = presets.some((saved) => presetKey(saved) === draftKey);

  function savePresets(next: StatusPreset[]) {
    setPresets(next);
    remember(key, JSON.stringify(next));
  }

  function changeTime(next: number) {
    setTime(next);
    setNow(Date.now());
  }

  function apply(next?: CustomStatus, presence?: Status) {
    send({ type: "setCustomStatus", status: next, availability: presence });
    onClose();
  }
  return (
    <form
      className="@container grid grid-cols-1 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid || picking) return;
        const at = Date.now();
        const timing = timingAt(at);
        if (timing.invalidTime) return setNow(at);
        apply({ ...draft, until: timing.until }, availability);
      }}
    >
      <div className="flex h-8.5 items-center justify-between pr-1 pl-2.5">
        <h2 className="text-sm font-semibold">Custom status</h2>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="text-muted-foreground h-8 gap-1.5 disabled:opacity-75 [&_svg]:size-3.5"
          disabled={!valid || duplicate}
          onClick={() => {
            const at = Date.now();
            setNow(at);
            const timing = timingAt(at);
            if (timing.invalidTime) return;
            const next = { ...preset, minutes: timing.minutes };
            if (!presets.some((saved) => presetKey(saved) === presetKey(next)))
              savePresets([...presets, next]);
          }}
        >
          {duplicate ? (
            <>
              <BookmarkCheck /> Preset saved
            </>
          ) : (
            <>
              <BookmarkPlus /> Save as preset
            </>
          )}
        </Button>
      </div>
      <div className="bg-foreground/6 flex h-10.5 items-center rounded-lg px-1.5 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-workspace-focus has-[input:focus-visible]:ring-inset">
        <Popover open={picking} onOpenChange={setPicking} modal>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground text-base"
              aria-label="Choose status emoji"
            >
              {icon.emoji ? <CustomStatusEmoji {...icon} text="" /> : <Smile />}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            collisionPadding={8}
            className={`${popoverCard} flex max-h-(--radix-popover-content-available-height) overflow-hidden p-0`}
          >
            <ReactionPicker
              onPick={(emoji) => {
                rememberEmoji(emoji);
                setIcon({ emoji, emojiSrc: undefined });
                setPicking(false);
                if (!standardEmoji(emoji))
                  void emojiImage(emoji).then(
                    (emojiSrc) => {
                      setIcon((previous) =>
                        previous.emoji === emoji ? { emoji, emojiSrc } : previous,
                      );
                    },
                    () => {},
                  );
              }}
            />
          </PopoverContent>
        </Popover>
        <Input
          ref={input}
          className="h-8 border-0 bg-transparent px-1 text-[15px] shadow-none focus-visible:ring-0 md:text-[15px] dark:bg-transparent"
          autoFocus
          aria-label="Status message"
          placeholder="What’s your status?"
          maxLength={100}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {text && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Clear message"
            className="text-muted-foreground"
            onClick={() => {
              setText("");
              input.current?.focus();
            }}
          >
            <X />
          </Button>
        )}
      </div>
      <StatusSelect
        label="Show as"
        ariaLabel="Availability"
        value={availability ?? "keep"}
        onValueChange={(value) => setAvailability(value === "keep" ? undefined : (value as Status))}
      >
        <SelectItem value="keep">
          <StatusDot status={status} className="mx-1 size-2" /> Keep current
        </SelectItem>
        {Object.entries(availabilityLabels).map(([value, label]) => (
          <SelectItem key={value} value={value}>
            <StatusDot status={value as Status} className="mx-1 size-2" />
            {label}
          </SelectItem>
        ))}
      </StatusSelect>
      <StatusSelect
        label="Clear after"
        ariaLabel="Duration"
        value={duration}
        onValueChange={setDuration}
        icon={<Clock />}
        displayValue={duration === "custom" ? format(time, "MMM d · HH:mm") : undefined}
      >
        {current?.until && (
          <SelectItem value="keep">
            <span className="truncate">Until {formatUntil(current.until)}</span>
          </SelectItem>
        )}
        <SelectItem value="never">No limit</SelectItem>
        <SelectItem value="30">30 minutes</SelectItem>
        <SelectItem value="60">1 hour</SelectItem>
        <SelectItem value="240">4 hours</SelectItem>
        <SelectItem value="custom">Custom…</SelectItem>
      </StatusSelect>
      {duration === "custom" ? (
        <div className="bg-foreground/4 rounded-lg p-1.5">
          <Calendar
            mode="single"
            required
            weekStartsOn={1}
            showOutsideDays={false}
            defaultMonth={new Date(time)}
            selected={new Date(time)}
            startMonth={new Date(now)}
            disabled={{ before: new Date(now) }}
            className="w-full p-0 [--cell-size:--spacing(7)]"
            classNames={{
              month: "flex w-full flex-col gap-1",
              week: "mt-0.5 flex w-full",
              disabled: "text-muted-foreground [&_button]:opacity-70",
              day: "group/day relative flex-1 text-center [&_button]:h-7 [&_button]:aspect-auto [&_button]:text-xs",
            }}
            onSelect={(day) => {
              const date = new Date(time);
              changeTime(new Date(day).setHours(date.getHours(), date.getMinutes(), 0, 0));
            }}
          />
          <div className="flex items-center gap-1.5 px-1.5 pt-2 tabular-nums [&_button]:border-0 [&_button]:bg-foreground/6 [&_button]:px-2 [&_button]:shadow-none">
            <span className="text-muted-foreground mr-auto text-xs">Local time</span>
            <TimeFields value={time} onChange={changeTime} />
          </div>
        </div>
      ) : (
        presets.length > 0 && (
          <StatusField label="Presets" heading>
            <div className="max-h-40 overflow-y-auto">
              {presets.map((saved, index) => (
                <div className="group flex items-center" key={presetKey(saved)}>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8.5 min-w-0 flex-1 justify-start gap-2.5 px-2.5 font-normal focus-visible:ring-inset"
                    aria-label={`Use ${saved.text || saved.emoji} preset${saved.availability ? " · " + availabilityLabels[saved.availability] : ""}`}
                    onClick={() =>
                      apply(
                        {
                          emoji: saved.emoji,
                          text: saved.text,
                          until: saved.minutes && Date.now() + saved.minutes * 60_000,
                        },
                        saved.availability ?? availability,
                      )
                    }
                  >
                    <CustomStatusEmoji {...saved} />
                    <span className="truncate" title={saved.text}>
                      {saved.text}
                    </span>
                    <span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-2 text-xs tabular-nums">
                      {saved.availability && (
                        <StatusDot status={saved.availability} className="size-2" />
                      )}
                      {saved.minutes ? presetDuration(saved.minutes) : "No limit"}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive focus-visible:ring-inset pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                    aria-label={`Remove ${saved.text || saved.emoji} preset`}
                    onClick={() => savePresets(presets.toSpliced(index, 1))}
                  >
                    <X />
                  </Button>
                </div>
              ))}
            </div>
          </StatusField>
        )
      )}
      {invalidTime && (
        <p className="text-destructive px-2.5 text-xs" role="alert">
          Choose a future date and time.
        </p>
      )}
      <div className="flex items-center justify-end gap-1">
        {current && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:text-destructive mr-auto px-1.5 text-xs"
            onClick={() => apply()}
          >
            Clear status
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-muted-foreground px-2.5"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!valid}>
          Save
        </Button>
      </div>
    </form>
  );
}

function presetKey({ emoji, text, minutes, availability }: StatusPreset) {
  return JSON.stringify([emoji, text, minutes, availability]);
}
