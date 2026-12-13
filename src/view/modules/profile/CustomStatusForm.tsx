import type { CustomStatus } from "@domain/thread";
import { useState } from "react";
import { Clock, Smile } from "lucide-react";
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
import { formatUntil } from "@view/modules/threads/format";
import { CustomStatusEmoji } from "@view/modules/threads/Markdown";
import { ReactionPicker } from "@view/modules/threads/ReactionPicker";

export function CustomStatusForm({
  current,
  onClose,
}: {
  current?: CustomStatus;
  onClose: () => void;
}) {
  const { send } = AppActor.useActorRef();
  const [text, setText] = useState(current?.text ?? "");
  const [icon, setIcon] = useState({ emoji: current?.emoji ?? "", emojiSrc: current?.emojiSrc });
  const [picking, setPicking] = useState(false);
  const [duration, setDuration] = useState(current?.until ? "keep" : "never");
  const valid = !!(text.trim() || icon.emoji);
  return (
    <form
      className="grid gap-1 px-1 pb-2"
      // Keep menu typeahead and arrow navigation out of the editor.
      onKeyDown={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid || picking) return;
        const until =
          duration === "keep"
            ? current?.until
            : duration === "never"
              ? undefined
              : Date.now() + Number(duration) * 60_000;
        send({
          type: "setCustomStatus",
          status: { emoji: icon.emoji || "speech_balloon", text: text.trim(), until },
        });
        onClose();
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
              onPick={(emoji, emojiSrc) => {
                setIcon({ emoji, emojiSrc });
                setPicking(false);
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
    </form>
  );
}
