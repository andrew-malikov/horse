import { copyItem, type MenuAction, type MenuEntry } from "@view/components/ui/context-menu";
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
import { type RefObject, useImperativeHandle, useContext, useRef, useState } from "react";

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

import { ReactionPicker } from "./ReactionPicker";

const actionButton =
  "opacity-0 group-hover/message:opacity-100 group-has-focus-visible/message:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100";

export function usePostLink() {
  const server = AppActor.useSelector((s) => s.context.settings.server);
  const categories = AppActor.useSelector((s) => s.context.channels);
  return (id: string, channelId?: string) => {
    const channels = categories?.flatMap((category) => category.channels);
    const team =
      channels?.find((channel) => channel.id === channelId)?.teamSlug ??
      channels?.find((channel) => channel.teamSlug)?.teamSlug;
    return team ? URL.parse(`/${team}/pl/${id}`, server)?.href : undefined;
  };
}

type MessageAction = MenuAction & { icon: typeof Reply; moveFocus?: boolean };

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

function useMessageLink(message: Message) {
  const thread = useContext(ThreadEditor);
  const postLink = usePostLink();
  const link = !message.ephemeral && postLink(message.id, message.channelId);
  const replyWithLink: MessageAction | undefined =
    thread && link
      ? {
          label: "Reply with message link",
          icon: Reply,
          moveFocus: true,
          run: () => {
            const editor = thread.current;
            if (!editor?.isEditable()) return;
            editor.update(() => $prependLink(link), { discrete: true });
            editor.focus();
          },
        }
      : undefined;
  return { link, replyWithLink };
}

export function MessageActions({
  message,
  action,
  onEdit,
  onReply,
  joined,
  agent,
  contextMenu,
}: {
  message: Message;
  action: Action;
  onEdit: () => void;
  onReply?: () => void;
  joined?: RefObject<HTMLButtonElement | null>;
  contextMenu: RefObject<MenuEntry[]>;
  agent: {
    agentOpen: boolean;
    agentCount: number;
    onToggleAgent?: () => void;
  };
}) {
  const { ids, pending, change } = useSavedPosts();
  const saved = ids?.has(message.id);
  const saveLabel = saved ? "Unsave message" : "Save message";
  const own = AppActor.useSelector(
    (snapshot) => !!message.username && snapshot.context.me?.username === message.username,
  );
  const [copyFailed, setCopyFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reacting, setReacting] = useState(false);
  const editMenu = useRef<HTMLButtonElement>(null);
  const menu = joined ?? editMenu;
  const movingFocus = useRef(false);

  const { link, replyWithLink } = useMessageLink(message);
  const primary: MessageAction[] = [];
  if (replyWithLink) primary.push(replyWithLink);
  if (onReply)
    primary.push({
      label: "Reply",
      icon: MessageSquare,
      moveFocus: true,
      run: onReply,
    });
  primary.push({
    label: "Add reaction",
    icon: SmilePlus,
    disabled: action.pending,
    run: () => setReacting(true),
  });
  if (agent.onToggleAgent)
    primary.push({
      label: agent.agentOpen
        ? "Close agent panel"
        : agent.agentCount > 0
          ? `Open agent conversation (${agent.agentCount})`
          : "Ask the agent",
      icon: Bot,
      moveFocus: !agent.agentOpen,
      run: agent.onToggleAgent,
    });
  const common: MessageAction[] = [];
  const failed = () => setCopyFailed(true);
  if (link) common.push({ ...copyItem("Copy message link", link, failed), icon: Link2 });
  if (message.text)
    common.push({ ...copyItem("Copy raw Markdown", message.text, failed), icon: Copy });
  common.push({
    label: saveLabel,
    icon: Bookmark,
    disabled: !ids || pending,
    run: () => void change([message.id], !saved),
  });
  const ownActions: MessageAction[] = own
    ? [
        {
          label: "Edit message",
          icon: Pencil,
          disabled: action.pending,
          moveFocus: true,
          run: onEdit,
        },
        {
          label: "Delete message",
          icon: Trash2,
          disabled: action.pending,
          run: () => setDeleting(true),
        },
      ]
    : [];
  useImperativeHandle(
    contextMenu,
    () => [...primary, "separator", ...common, "separator", ...ownActions] as MenuEntry[],
  );
  return (
    <>
      {!joined && replyWithLink && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={actionButton}
          title={replyWithLink.label}
          aria-label={replyWithLink.label}
          onClick={replyWithLink.run}
        >
          <Reply />
        </Button>
      )}
      {!joined && onReply && (
        <Button
          onClick={onReply}
          variant="ghost"
          size="icon-xs"
          className={actionButton}
          aria-label="Reply"
          title="Reply"
        >
          <MessageSquare />
        </Button>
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
                  reacting || (joined && (agent.agentOpen || agent.agentCount))
                    ? undefined
                    : actionButton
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
            // A closing menu can regain focus on pointer leave after the editor opens.
            className="data-[state=closed]:animate-none! flex min-w-0 flex-col *:size-8 *:justify-center *:p-0 pointer-coarse:*:size-11"
            onCloseAutoFocus={(event) => {
              if (deleting || reacting || movingFocus.current) event.preventDefault();
              movingFocus.current = false;
            }}
          >
            {[...(joined ? primary : []), ...common, ...ownActions].map(
              ({ label, icon: Icon, disabled, run, moveFocus }) => (
                <DropdownMenuItem
                  key={label}
                  title={label}
                  disabled={disabled}
                  onSelect={() => {
                    movingFocus.current = !!moveFocus;
                    run();
                  }}
                >
                  <Icon
                    className={
                      Icon === Bookmark && saved
                        ? "fill-current"
                        : Icon === Trash2
                          ? "text-destructive"
                          : undefined
                    }
                  />
                  <span className="sr-only">{label}</span>
                </DropdownMenuItem>
              ),
            )}
          </DropdownMenuContent>
        </DropdownMenu>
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

export function useDownload(file: FileDownload) {
  const { download } = useConversationServices();
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();
  const run = async () => {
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
  };
  return { pending, run, result };
}
export function DownloadButton({
  file,
  iconOnly,
  download: { pending, run, result },
}: {
  file: FileDownload;
  iconOnly?: boolean;
  download: ReturnType<typeof useDownload>;
}) {
  return (
    <div className="flex max-w-full flex-wrap items-center gap-1">
      <Button
        variant={iconOnly ? "ghost" : "outline"}
        size={iconOnly ? "icon-xs" : "xs"}
        className="max-w-full"
        aria-label={`Download ${file.name}`}
        title={`Download ${file.name}`}
        disabled={pending}
        onClick={run}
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
