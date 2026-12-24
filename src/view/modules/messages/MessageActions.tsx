import { ThreadEditor, $prependLink } from "../composer/PreparedDraft";
import type { FileDownload, Message, PostAction } from "@domain/thread";
import {
  Bookmark,
  Bot,
  Copy,
  Download,
  Ellipsis,
  Link2,
  Reply,
  MessageSquare,
  Pencil,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { useEmojiUsage } from "./useEmojiSearch";
import { useSavedPosts } from "../saved/SavedPosts";
import { type RefObject, useContext, useRef, useState } from "react";

import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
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
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@view/components/ui/popover";

import { SheetTrigger } from "@view/components/ui/sheet";
import { ReactionPicker } from "./ReactionPicker";

const actionButton =
  "opacity-0 group-hover/message:opacity-100 group-has-focus-visible/message:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100";

function useMessageLink(message: Message) {
  const server = AppActor.useSelector((s) => s.context.settings.server);
  const categories = AppActor.useSelector((s) => s.context.channels);
  const channels = categories?.flatMap((category) => category.channels);
  const team =
    channels?.find((channel) => channel.id === message.channelId)?.teamSlug ??
    channels?.[0]?.teamSlug;
  return team && !message.ephemeral
    ? URL.parse(`/${team}/pl/${message.id}`, server)?.href
    : undefined;
}

export function ReplyWithLink({ message, menu }: { message: Message; menu?: () => void }) {
  const thread = useContext(ThreadEditor);
  const link = useMessageLink(message);
  if (!thread || !link) return null;
  function reply() {
    const editor = thread?.current;
    if (!editor || !link || !editor.isEditable()) return;
    editor.update(() => $prependLink(link), { discrete: true });
    editor.focus();
  }
  const label = "Reply with message link";
  return menu ? (
    <DropdownMenuItem
      title={label}
      onSelect={() => {
        menu();
        reply();
      }}
    >
      <Reply />
      <span className="sr-only">{label}</span>
    </DropdownMenuItem>
  ) : (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      title={label}
      aria-label={label}
      onClick={reply}
    >
      <Reply />
    </Button>
  );
}

function CopyActions({ message, onError }: { message: Message; onError: () => void }) {
  const link = useMessageLink(message);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      onError();
    }
  }

  return (
    <>
      {link && (
        <DropdownMenuItem title="Copy message link" onSelect={() => copy(link)}>
          <Link2 />
          <span className="sr-only">Copy message link</span>
        </DropdownMenuItem>
      )}
      {message.text && (
        <DropdownMenuItem title="Copy raw Markdown" onSelect={() => copy(message.text)}>
          <Copy />
          <span className="sr-only">Copy raw Markdown</span>
        </DropdownMenuItem>
      )}
    </>
  );
}

export function usePostAction() {
  const { remember } = useEmojiUsage();
  const { postAction } = useConversationServices();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: PostAction) => {
    if (pending) return false;
    setPending(true);
    setError("");
    try {
      await postAction(action);
      if (action.type === "react" && action.active) remember(action.emoji);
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

export function MessageActions({
  message,
  action,
  onEdit,
  canStartThread,
  joined,
}: {
  message: Message;
  action: Action;
  onEdit: () => void;
  canStartThread: boolean;
  joined?: {
    trigger: RefObject<HTMLButtonElement | null>;
    agentOpen: boolean;
    agentCount: number;
    onToggleAgent?: () => void;
  };
}) {
  const { ids, pending, change } = useSavedPosts();
  const saved = ids?.has(message.id);
  const saveLabel = saved ? "Unsave message" : "Save message";
  const own = AppActor.useSelector(
    (snapshot) => snapshot.context.me?.username === message.username,
  );
  const [copyFailed, setCopyFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reacting, setReacting] = useState(false);
  const editMenu = useRef<HTMLButtonElement>(null);
  const menu = joined?.trigger ?? editMenu;
  const movingFocus = useRef(false);

  return (
    <>
      {!joined && canStartThread && (
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            className={actionButton}
            aria-label="Reply"
            title="Reply"
          >
            <MessageSquare />
          </Button>
        </SheetTrigger>
      )}
      {!joined && Object.keys(message.reactions ?? {}).length === 0 && (
        <AddReactionButton message={message} action={action} hoverOnly />
      )}
      <Popover open={reacting} onOpenChange={setReacting}>
        {copyFailed && (
          <span role="alert" className="text-destructive text-xs">
            Copy failed
          </span>
        )}
        <DropdownMenu
          modal={false}
          onOpenChange={(open) => {
            if (open) setCopyFailed(false);
          }}
        >
          <DropdownMenuTrigger asChild>
            <PopoverAnchor asChild>
              <Button
                ref={menu}
                variant="ghost"
                size="icon-xs"
                className={
                  reacting || joined?.agentOpen || joined?.agentCount ? undefined : actionButton
                }
                aria-label="Message actions"
                disabled={!joined && action.pending}
              >
                <Ellipsis />
              </Button>
            </PopoverAnchor>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="center"
            className="flex min-w-0 flex-col *:size-8 *:justify-center *:p-0 pointer-coarse:*:size-11"
            onCloseAutoFocus={(event) => {
              if (deleting || reacting || movingFocus.current) event.preventDefault();
              movingFocus.current = false;
            }}
          >
            {joined && (
              <>
                <ReplyWithLink
                  message={message}
                  menu={() => {
                    movingFocus.current = true;
                  }}
                />
                {canStartThread && (
                  <SheetTrigger asChild>
                    <DropdownMenuItem
                      title="Reply"
                      onSelect={() => {
                        movingFocus.current = true;
                      }}
                    >
                      <MessageSquare />
                      <span className="sr-only">Reply</span>
                    </DropdownMenuItem>
                  </SheetTrigger>
                )}
                <DropdownMenuItem disabled={action.pending} onSelect={() => setReacting(true)}>
                  <SmilePlus />
                  <span className="sr-only">Add reaction</span>
                </DropdownMenuItem>
                {joined.onToggleAgent && (
                  <DropdownMenuItem
                    onSelect={() => {
                      movingFocus.current = !joined.agentOpen;
                      joined.onToggleAgent?.();
                    }}
                  >
                    <Bot />
                    <span className="sr-only">
                      {joined.agentOpen
                        ? "Close agent panel"
                        : joined.agentCount > 0
                          ? `Open agent conversation (${joined.agentCount})`
                          : "Ask the agent"}
                    </span>
                  </DropdownMenuItem>
                )}
              </>
            )}
            <CopyActions message={message} onError={() => setCopyFailed(true)} />
            <DropdownMenuItem
              title={saveLabel}
              disabled={!ids || pending}
              onSelect={() => void change([message.id], !saved)}
            >
              <Bookmark className={saved ? "fill-current" : undefined} />
              <span className="sr-only">{saveLabel}</span>
            </DropdownMenuItem>
            {own && (
              <>
                <DropdownMenuItem
                  disabled={action.pending}
                  onSelect={() => {
                    movingFocus.current = true;
                    onEdit();
                  }}
                >
                  <Pencil />
                  <span className="sr-only">Edit message</span>
                </DropdownMenuItem>
                <DropdownMenuItem disabled={action.pending} onSelect={() => setDeleting(true)}>
                  <Trash2 className="text-destructive" />
                  <span className="sr-only">Delete message</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {joined && (
          <ReactionPopover
            message={message}
            action={action}
            onPick={() => setReacting(false)}
            align="start"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const button = menu.current;
              if (button && button.ownerDocument.activeElement === button.ownerDocument.body) {
                button.focus();
              }
            }}
          />
        )}
      </Popover>
      {own && (
        <Dialog
          open={deleting}
          onOpenChange={(open) => {
            if (!open && !action.pending) setDeleting(false);
          }}
        >
          <DialogContent
            showCloseButton={false}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              menu.current?.focus();
            }}
          >
            <DialogTitle>Delete message?</DialogTitle>
            <DialogDescription>
              This removes the message for everyone in the conversation.
            </DialogDescription>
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
                variant="destructive"
                disabled={action.pending}
                onClick={async () => {
                  if (await action.run({ id: message.id, type: "delete" })) setDeleting(false);
                }}
              >
                Delete message
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function AddReactionButton({
  message,
  action,
  hoverOnly,
}: {
  message: Message;
  action: Action;
  hoverOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          className={hoverOnly ? actionButton : "rounded-full"}
          aria-label="Add reaction"
          disabled={action.pending}
        >
          <SmilePlus />
        </Button>
      </PopoverTrigger>
      <ReactionPopover
        message={message}
        action={action}
        onPick={() => setOpen(false)}
        align={hoverOnly ? "end" : "start"}
      />
    </Popover>
  );
}

function ReactionPopover({
  message,
  action,
  onPick,
  align,
  onCloseAutoFocus,
}: {
  message: Message;
  action: Action;
  onPick: () => void;
  align: "start" | "end";
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <PopoverContent
      align={align}
      onCloseAutoFocus={onCloseAutoFocus}
      className="flex max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-1rem)] p-0"
    >
      <ReactionPicker
        onPick={(emoji) => {
          onPick();
          void action.run({
            id: message.id,
            type: "react",
            emoji,
            active: !message.myReactions?.includes(emoji),
          });
        }}
      />
    </PopoverContent>
  );
}

export function DownloadButton({ file, iconOnly }: { file: FileDownload; iconOnly?: boolean }) {
  const { download } = useConversationServices();
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();
  return (
    <div className="flex max-w-full flex-wrap items-center gap-1">
      <Button
        variant={iconOnly ? "ghost" : "outline"}
        size={iconOnly ? "icon-xs" : "xs"}
        className="max-w-full"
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
        {!iconOnly && <span className="truncate">{file.name}</span>}
      </Button>
      {result && (
        <span
          role={result.error ? "alert" : "status"}
          className="text-muted-foreground text-xs wrap-anywhere"
        >
          {result.message}
        </span>
      )}
    </div>
  );
}
