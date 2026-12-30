import type { CustomStatus, Status } from "@domain/thread";
import { useState } from "react";
import { availabilityLabels, remember, statusPresets, type StatusPreset } from "@view/preferences";
import { BookmarkCheck, BookmarkPlus, Clock, Smile, UserRound, X } from "lucide-react";
import { useConversationServices } from "@view/backend";
import { standardEmoji } from "@shared/emoji";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { DateTimePicker } from "@view/components/ui/date-time-picker";
import { Input } from "@view/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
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

const settingTrigger =
  "w-full min-w-0 gap-1.5 border-0 px-1.5 text-sm shadow-none hover:bg-accent dark:bg-transparent dark:hover:bg-accent/50";

function presetDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  if (!hours) return `${minutes}m`;
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
}

export function CustomStatusForm({
  account,
  current,
  onClose,
}: {
  account: string;
  current?: CustomStatus;
  onClose: () => void;
}) {
  const { emojiImage } = useConversationServices();
  const { send } = AppActor.useActorRef();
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

  function apply(status?: CustomStatus, presence?: Status) {
    send({ type: "setCustomStatus", status, availability: presence });
    onClose();
  }
  return (
    <form
      className="grid grid-cols-1 gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid || picking) return;
        const at = Date.now();
        const timing = timingAt(at);
        if (timing.invalidTime) return setNow(at);
        apply({ ...draft, until: timing.until }, availability);
      }}
    >
      <div className="border-input bg-muted/50 has-[input:focus]:border-ring flex items-center rounded-lg border p-0.5 transition-colors">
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
            className="flex max-h-(--radix-popover-content-available-height) p-0"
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
          className="h-8 border-0 bg-transparent pr-2 pl-1 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
          autoFocus
          aria-label="Status message"
          placeholder="What’s your status?"
          maxLength={100}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div>
        <Select
          value={availability ?? "keep"}
          onValueChange={(value) =>
            setAvailability(value === "keep" ? undefined : (value as Status))
          }
        >
          <SelectTrigger size="sm" aria-label="Availability" className={settingTrigger}>
            <UserRound className="size-3.5" />
            <span className="text-muted-foreground mr-auto">Availability</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="keep">Keep current</SelectItem>
            {Object.entries(availabilityLabels).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                <StatusDot status={value as Status} className="size-2" />
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={duration} onValueChange={setDuration}>
          <SelectTrigger size="sm" aria-label="Duration" className={settingTrigger}>
            <Clock className="size-3.5" />
            <span className="text-muted-foreground mr-auto">Duration</span>
            <SelectValue>{duration === "custom" ? "Custom (local time)" : undefined}</SelectValue>
          </SelectTrigger>
          <SelectContent>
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
          </SelectContent>
        </Select>
        {duration === "custom" && (
          <div className="mt-1 grid gap-1.5">
            <DateTimePicker
              label="Clear at (local time)"
              value={time}
              invalid={invalidTime}
              onChange={(next) => {
                setTime(next);
                setNow(Date.now());
              }}
            />
            {invalidTime && (
              <span className="text-destructive px-1.5 text-xs" role="alert">
                Choose a future date and time.
              </span>
            )}
          </div>
        )}
      </div>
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
      <Presets
        account={account}
        draft={preset}
        valid={valid}
        preparePreset={() => {
          const at = Date.now();
          setNow(at);
          const timing = timingAt(at);
          if (!timing.invalidTime) return { ...preset, minutes: timing.minutes };
        }}
        onApply={(saved) =>
          apply(
            {
              emoji: saved.emoji,
              text: saved.text,
              until: saved.minutes && Date.now() + saved.minutes * 60_000,
            },
            saved.availability ?? availability,
          )
        }
      />
    </form>
  );
}

function presetKey({ emoji, text, minutes, availability }: StatusPreset) {
  return JSON.stringify([emoji, text, minutes, availability]);
}

function Presets({
  account,
  draft,
  valid,
  preparePreset,
  onApply,
}: {
  account: string;
  draft: StatusPreset;
  valid: boolean;
  preparePreset: () => StatusPreset | undefined;
  onApply: (preset: StatusPreset) => void;
}) {
  const key = "horse.statusPresets." + account;
  const [presets, setPresets] = useState(() => statusPresets(key));
  const savePresets = (next: StatusPreset[]) => {
    setPresets(next);
    remember(key, JSON.stringify(next));
  };
  const draftKey = presetKey(draft);
  const duplicate = presets.some((preset) => presetKey(preset) === draftKey);

  return (
    <div className="mt-1 border-t pt-2">
      <div className="text-muted-foreground flex items-center justify-between">
        {presets.length > 0 && <h3 className="pl-1.5 text-xs font-medium">Presets</h3>}
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="gap-1.5 disabled:opacity-75 [&_svg]:size-3.5"
          disabled={!valid || duplicate}
          onClick={() => {
            const preset = preparePreset();
            if (preset) savePresets([...presets, preset]);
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
      <div className="max-h-40 overflow-y-auto not-empty:mt-1">
        {presets.map((preset, index) => (
          <div className="flex items-center" key={presetKey(preset)}>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-w-0 flex-1 justify-start gap-2 px-1.5 font-normal focus-visible:ring-inset"
              aria-label={`Use ${preset.text || preset.emoji} preset${preset.availability ? " · " + availabilityLabels[preset.availability] : ""}`}
              onClick={() => onApply(preset)}
            >
              <CustomStatusEmoji {...preset} />
              <span className="truncate" title={preset.text}>
                {preset.text}
              </span>
              <span className="text-muted-foreground ml-auto flex shrink-0 items-center gap-2 text-xs tabular-nums">
                {preset.availability && availabilityLabels[preset.availability]}
                {preset.minutes && <span>{presetDuration(preset.minutes)}</span>}
              </span>
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive focus-visible:ring-inset"
              aria-label={`Remove ${preset.text || preset.emoji} preset`}
              onClick={() => savePresets(presets.toSpliced(index, 1))}
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
