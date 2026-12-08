import type { FileDownload, Message, PostAction } from "@domain/thread";
import { Download, Ellipsis, Pencil, SmilePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@view/components/ui/command";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@view/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { Textarea } from "@view/components/ui/textarea";

import { findEmoji } from "./ComposerEmoji";

const actionButton =
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100";

export function usePostAction() {
  const { postAction } = useConversationServices();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: PostAction) => {
    if (pending) return false;
    setPending(true);
    setError("");
    try {
      await postAction(action);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t update this message.");
      return false;
    } finally {
      setPending(false);
    }
  };
  return { pending, error, run };
}

type Action = ReturnType<typeof usePostAction>;

export function MessageActions({ message, action }: { message: Message; action: Action }) {
  const own = AppActor.useSelector(
    (snapshot) => snapshot.context.me?.username === message.username,
  );
  const [mode, setMode] = useState<"edit" | "delete" | null>(null);
  const [text, setText] = useState("");
  const [picker, setPicker] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Popover open={picker} onOpenChange={setPicker}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            className={actionButton}
            aria-label="Add reaction"
            disabled={action.pending}
          >
            <SmilePlus />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-0">
          <ReactionPicker
            onPick={(emoji) => {
              setPicker(false);
              void action.run({
                id: message.id,
                type: "react",
                emoji,
                active: !message.myReactions?.includes(emoji),
              });
            }}
          />
        </PopoverContent>
      </Popover>
      {own && (
        <>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                ref={menu}
                variant="ghost"
                size="icon-xs"
                className={actionButton}
                aria-label="Message actions"
                disabled={action.pending}
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(event) => mode && event.preventDefault()}
            >
              <DropdownMenuItem
                onSelect={() => {
                  setText(message.text);
                  setMode("edit");
                }}
              >
                <Pencil /> Edit message
              </DropdownMenuItem>
              <DropdownMenuItem className="text-destructive" onSelect={() => setMode("delete")}>
                <Trash2 /> Delete message
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog
            open={mode !== null}
            onOpenChange={(open) => {
              if (!open && !action.pending) setMode(null);
            }}
          >
            <DialogContent
              showCloseButton={false}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                menu.current?.focus();
              }}
            >
              {mode === "edit" ? (
                <>
                  <DialogTitle>Edit message</DialogTitle>
                  <DialogDescription>Markdown is supported.</DialogDescription>
                  <Textarea
                    aria-label="Message text"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    disabled={action.pending}
                    className="min-h-28"
                  />
                </>
              ) : (
                <>
                  <DialogTitle>Delete message?</DialogTitle>
                  <DialogDescription>
                    This removes the message for everyone in the conversation.
                  </DialogDescription>
                </>
              )}
              {action.error && (
                <p role="alert" className="text-destructive text-sm">
                  {action.error}
                </p>
              )}
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline" disabled={action.pending}>
                    Cancel
                  </Button>
                </DialogClose>
                <Button
                  variant={mode === "delete" ? "destructive" : "default"}
                  disabled={
                    action.pending ||
                    (mode === "edit" &&
                      (text === message.text || (!text.trim() && !message.files?.length)))
                  }
                  onClick={async () => {
                    const saved = await action.run(
                      mode === "edit"
                        ? { id: message.id, type: "edit", text }
                        : { id: message.id, type: "delete" },
                    );
                    if (saved) setMode(null);
                  }}
                >
                  {mode === "edit" ? "Save changes" : "Delete message"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </>
  );
}

function ReactionPicker({ onPick }: { onPick: (name: string) => void }) {
  const { reactionEmojis } = useConversationServices();
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState<{ term: string; names: string[] }>();
  const term = query.trim().toLowerCase().replace(/^:|:$/g, "");
  useEffect(() => {
    if (!term) return;
    let active = true;
    const wait = setTimeout(() => {
      void reactionEmojis(term).then(
        (names) => {
          if (active) setCustom({ term, names });
        },
        () => undefined,
      );
    }, 150);
    return () => {
      active = false;
      clearTimeout(wait);
    };
  }, [reactionEmojis, term]);

  const standard = (
    term
      ? findEmoji(term)
      : [
          { name: "+1", emoji: "👍" },
          { name: "heart", emoji: "❤️" },
          { name: "tada", emoji: "🎉" },
          { name: "eyes", emoji: "👀" },
          { name: "white_check_mark", emoji: "✅" },
          { name: "smile", emoji: "😄" },
        ]
  ).slice(0, 40);
  const names = new Map(standard.map(({ name, emoji }) => [name, emoji]));
  for (const name of custom?.term === term ? custom.names : []) {
    if (!names.has(name)) names.set(name, "");
  }
  return (
    <Command shouldFilter={false} label="Search emoji">
      <CommandInput
        value={query}
        onValueChange={setQuery}
        aria-label="Search emoji"
        placeholder="Search emoji…"
      />
      <CommandList>
        <CommandEmpty>No matching emoji</CommandEmpty>
        {[...names].map(([name, emoji]) => (
          <CommandItem key={name} value={name} onSelect={() => onPick(name)}>
            {emoji && <span aria-hidden="true">{emoji}</span>}
            {name}
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  );
}

export function DownloadButton({ file, iconOnly }: { file: FileDownload; iconOnly?: boolean }) {
  const { download } = useConversationServices();
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button
        variant={iconOnly ? "ghost" : "outline"}
        size={iconOnly ? "icon-xs" : "xs"}
        aria-label={`Download ${file.name}`}
        title={`Download ${file.name}`}
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setResult(undefined);
          try {
            const name = await download({ id: file.id, name: file.name });
            setResult({ message: `Saved to Downloads as ${name}.` });
          } catch (reason) {
            setResult({
              message: reason instanceof Error ? reason.message : "Download failed.",
              error: true,
            });
          } finally {
            setPending(false);
          }
        }}
      >
        <Download />
        {!iconOnly && file.name}
      </Button>
      {result && (
        <span role={result.error ? "alert" : "status"} className="text-muted-foreground text-xs">
          {result.message}
        </span>
      )}
    </div>
  );
}
