import type { CustomStatus, Status } from "@domain/thread";
import { useState } from "react";
import { availabilityLabels, remember, statusPresets, type StatusPreset } from "@view/preferences";
import { BookmarkCheck, BookmarkPlus, Clock, Smile, X } from "lucide-react";
import { useConversationServices } from "@view/backend";
import { standardEmoji } from "@shared/emoji";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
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
  const [availability, setAvailability] = useState<Status>();
  const valid = !!(text.trim() || icon.emoji);
  const { remember: rememberEmoji } = useEmojiUsage();
  const key = "horse.statusPresets." + account;
  const [presets, setPresets] = useState(() => statusPresets(key));
  const savePresets = (next: StatusPreset[]) => {
    setPresets(next);
    remember(key, JSON.stringify(next));
  };
  const draft = { emoji: icon.emoji || "speech_balloon", text: text.trim() };
  const [remaining] = useState(() =>
    current?.until ? Math.max(1, Math.ceil((current.until - Date.now()) / 60_000)) : undefined,
  );
  const minutes =
    duration === "keep" ? remaining : duration === "never" ? undefined : Number(duration);
  const duplicate = presets.some(
    (p) =>
      p.emoji === draft.emoji &&
      p.text === draft.text &&
      p.minutes === minutes &&
      p.availability === availability,
  );
  function apply(status?: CustomStatus, presence?: Status) {
    send({ type: "setCustomStatus", status, availability: presence });
    onClose();
  }
  return (
    <form
      className="grid min-w-0 gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid || picking) return;
        apply(
          {
            ...draft,
            until: duration === "keep" ? current?.until : minutes && Date.now() + minutes * 60_000,
          },
          availability,
        );
      }}
    >
      <div className="flex items-center">
        <Popover open={picking} onOpenChange={setPicking} modal>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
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
          className="h-8 border-0 bg-transparent px-1 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
          autoFocus
          aria-label="Status message"
          placeholder="What’s your status?"
          maxLength={100}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {current && (
          <Button
            type="button"
            size="xs"
            variant="secondary"
            className="shrink-0"
            onClick={() => apply()}
          >
            <X />
            Clear status
          </Button>
        )}
      </div>
      <div className="flex items-center gap-1">
        <Select
          value={availability ?? "keep"}
          onValueChange={(value) =>
            setAvailability(value === "keep" ? undefined : (value as Status))
          }
        >
          <SelectTrigger
            size="sm"
            aria-label="Availability"
            className="text-muted-foreground min-w-0 gap-1 border-0 px-1.5 text-xs shadow-none data-[size=sm]:h-6 dark:bg-transparent"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="keep">Keep availability</SelectItem>
            {Object.entries(availabilityLabels).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-1">
        <Select value={duration} onValueChange={setDuration}>
          <SelectTrigger
            size="sm"
            className="text-muted-foreground hover:bg-accent hover:text-accent-foreground mr-auto min-w-0 gap-1 border-0 px-1.5 text-xs shadow-none data-[size=sm]:h-6 dark:bg-transparent dark:hover:bg-accent/50 [&_svg]:size-3.5"
            aria-label="Clear after"
            title="Clear after"
          >
            <Clock />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {current?.until && (
              <SelectItem value="keep">
                <span className="truncate">Until {formatUntil(current.until)}</span>
              </SelectItem>
            )}
            <SelectItem value="never">Don't clear</SelectItem>
            <SelectItem value="30">30 mins</SelectItem>
            <SelectItem value="60">1 hour</SelectItem>
            <SelectItem value="240">4 hours</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="text-muted-foreground"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button type="submit" size="xs" disabled={!valid}>
          Save
        </Button>
      </div>
      <div className="mt-1 border-t pt-1">
        <div className="text-muted-foreground flex items-center justify-between">
          <Button
            type="button"
            size="xs"
            variant="ghost"
            className="gap-1.5 disabled:opacity-75 [&_svg]:size-3.5"
            disabled={!valid || duplicate}
            onClick={() =>
              savePresets([
                ...presets,
                { ...draft, emojiSrc: icon.emojiSrc, minutes, availability },
              ])
            }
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
        <div className="max-h-40 overflow-y-auto">
          {presets.map((preset, index) => (
            <div
              className="flex items-center"
              key={JSON.stringify([preset.emoji, preset.text, preset.minutes, preset.availability])}
            >
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-w-0 flex-1 justify-start px-2"
                aria-label={`Use ${preset.text || preset.emoji} preset${preset.availability ? " · " + availabilityLabels[preset.availability] : ""}`}
                onClick={() =>
                  apply(
                    {
                      emoji: preset.emoji,
                      text: preset.text,
                      until: preset.minutes && Date.now() + preset.minutes * 60_000,
                    },
                    preset.availability,
                  )
                }
              >
                <CustomStatusEmoji {...preset} />
                <span className="truncate">{preset.text}</span>
                {preset.availability && (
                  <span className="text-muted-foreground ml-auto text-xs">
                    {availabilityLabels[preset.availability]}
                  </span>
                )}
                {preset.minutes && (
                  <span className="text-muted-foreground ml-auto text-xs">{preset.minutes}m</span>
                )}
              </Button>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={`Remove ${preset.text || preset.emoji} preset`}
                onClick={() => savePresets(presets.toSpliced(index, 1))}
              >
                <X />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}
