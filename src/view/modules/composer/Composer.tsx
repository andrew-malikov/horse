import type { Category, MentionUser, Message, Reply, Upload } from "@domain/thread";
import { AutoFocusPlugin } from "@lexical/react/LexicalAutoFocusPlugin";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { PlainTextPlugin } from "@lexical/react/LexicalPlainTextPlugin";
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  PUNCTUATION,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import {
  $createParagraphNode,
  $createTextNode,
  $generateNodesFromRawText,
  $getRoot,
  CLEAR_HISTORY_COMMAND,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  type EditorConfig,
  type EditorState,
  KEY_ENTER_COMMAND,
  type LexicalEditor,
  type SerializedTextNode,
  TextNode,
} from "lexical";
import { ArrowUp, ArrowUpRight, Paperclip, Pencil, X } from "lucide-react";
import {
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

import { Avatar } from "../messages/Avatar";
import { ComposerSuggestions, suggestionAnchorClass } from "./ComposerSuggestions";
import { UploadAction, UploadStatus } from "./UploadStatus";
import { ComposerTools, DeliveryOptions } from "./ComposerTools";
import { usePostAction } from "../messages/MessageActions";
import { emptyDraft, useDraft, type ReplyDraft, type UpdateDraft } from "./useDraft";
import { ThreadEditor, PreparedDraft, $appendDraft } from "./PreparedDraft";

type FindUsers = (term: string) => Promise<MentionUser[]>;
type ComposerProps = {
  id: string;
  typingId?: string;
  label: string;
  placeholder: string;
  destination: string;
  disabled: boolean;
  canSchedule?: boolean;
  threadReply?: boolean;
  users: FindUsers;
  allowFiles?: boolean;
  formattingAbove?: boolean;
  onSend: (
    text: string,
    files: Upload[],
    scheduledAt: number | undefined,
    onSent: () => void,
    priority: Reply["priority"],
  ) => boolean;
};

/** The message box: plain markdown text, with @mentions shown as chips that send as `@username`, and files. */
export function Composer({ id, ...props }: ComposerProps) {
  const draft = useDraft(id);
  if (!draft.reply && draft.sending?.uploadId)
    return (
      <div className="composer-surface">
        <UploadStatus reply={draft.sending} />
        <div className="flex justify-end p-2">
          <UploadAction id={draft.sending.uploadId} />
        </div>
      </div>
    );
  if (!draft.reply)
    return (
      // Reserve the empty editor and toolbar so cached messages stay put as the draft loads.
      <div className="composer-surface min-h-[5.75rem] px-4 py-3 text-sm">
        {draft.loadFailed ? (
          <div role="alert">
            Couldn’t restore this draft.
            <Button variant="ghost" size="sm" onClick={draft.retryLoad}>
              Retry
            </Button>
          </div>
        ) : (
          <p role="status" className="text-muted-foreground">
            {draft.sending ? "Sending…" : "Loading draft…"}
          </p>
        )}
      </div>
    );
  return (
    <MessageInput
      key={draft.key}
      label={props.label}
      placeholder={props.placeholder}
      disabled={props.disabled}
      users={props.users}
      allowFiles={props.allowFiles}
      formattingAbove={props.formattingAbove}
      reply={{
        ...draft.reply,
        typingId: props.typingId ?? id,
        destination: props.destination,
        canSchedule: props.canSchedule,
        threadReply: props.threadReply,
        onSend: props.onSend,
      }}
    />
  );
}

function TypingStatus({ id }: { id: string }) {
  const names = AppActor.useSelector(({ context }) => context.typing[id]);
  if (!names?.length) return null;
  const who = names.length > 2 ? "Several people" : names.join(" and ");
  return (
    <span role="status" className="text-muted-foreground min-w-0 truncate px-1 text-xs">
      {who} {names.length === 1 ? "is" : "are"} typing…
    </span>
  );
}

export type MessageEdit = {
  message: Message;
  onJump: () => void;
  onClose: () => void;
};

export function EditComposer({
  edit,
  disabled,
  users,
}: {
  edit: MessageEdit;
  disabled: boolean;
  users: FindUsers;
}) {
  const { pending, error, run } = usePostAction();
  return (
    <MessageInput
      label="Edit message"
      placeholder="Edit message…"
      disabled={disabled || pending}
      users={users}
      edit={{
        ...edit,
        pending,
        error,
        save: async (text) => {
          if (await run({ type: "edit", id: edit.message.id, text })) edit.onClose();
        },
      }}
    />
  );
}

type ReplyInput = Pick<ComposerProps, "canSchedule" | "threadReply" | "onSend" | "destination"> &
  ReplyDraft & { typingId: string };

type EditInput = MessageEdit & {
  pending: boolean;
  error: string;
  save: (text: string) => Promise<void>;
};

function EditBanner({ edit }: { edit: EditInput }) {
  const description = edit.message.text || edit.message.files?.[0]?.name;
  return (
    <div className="bg-foreground/5 flex items-center gap-1 rounded-t-[inherit] px-2">
      <Button
        variant="ghost"
        className="h-auto min-h-14 min-w-0 flex-1 justify-start gap-2.5 px-2 py-2.5 text-left hover:bg-transparent focus-visible:ring-inset dark:hover:bg-transparent"
        aria-label="Jump to original message"
        aria-description={description}
        title="Jump to original message"
        onMouseDown={(event) => event.preventDefault()}
        onClick={edit.onJump}
      >
        <Pencil aria-hidden="true" className="text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="block text-xs font-semibold">Editing message</span>
          <span className="text-muted-foreground block truncate text-xs">{description}</span>
        </span>
        <ArrowUpRight aria-hidden="true" className="text-muted-foreground" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground size-11 hover:bg-transparent dark:hover:bg-transparent"
        aria-label="Cancel edit"
        title="Cancel edit"
        disabled={edit.pending}
        onClick={edit.onClose}
      >
        <X />
      </Button>
    </div>
  );
}

function ComposerStatus({
  reply,
  edit,
  disabled,
  submit,
}: {
  reply?: ReplyInput;
  edit?: EditInput;
  disabled: boolean;
  submit: Submit;
}) {
  const { pendingFileReads, fileError, scheduledAt } = reply?.draft ?? emptyDraft;
  const reading = pendingFileReads > 0;
  return (
    <>
      {" "}
      {(reading || (reply?.sending && !reply.sending.uploadId)) && (
        <p role="status" className="text-muted-foreground px-4 pb-2 text-xs">
          {reading ? "Reading files…" : "Sending…"}
        </p>
      )}
      {reply?.failure && !reply.failure.uploadFailed && (
        <SendFailure failure={reply.failure} disabled={disabled} onSend={submit} />
      )}
      {fileError && (
        <p role="alert" className="text-destructive px-4 pb-2 text-xs">
          {fileError}
        </p>
      )}
      {reply?.saveError && (
        <div role="alert" className="text-destructive px-4 pb-2 text-xs">
          {reply.saveError}
          <Button variant="ghost" size="xs" onClick={reply.retrySave}>
            Retry saving
          </Button>
        </div>
      )}
      {edit?.error && (
        <p role="alert" className="text-destructive px-4 pb-2 text-xs">
          {edit.error}
        </p>
      )}
      {scheduledAt !== undefined && (
        <p role="status" className="text-muted-foreground px-4 pb-2 text-xs">
          Scheduled for{" "}
          {new Date(scheduledAt).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </p>
      )}
    </>
  );
}

function useSubmission({ reply, edit, disabled }: MessageInputProps) {
  const draft = reply?.draft ?? emptyDraft;
  const { files } = draft;
  const reading = draft.pendingFileReads > 0;
  const [canSaveEdit, setCanSaveEdit] = useState(false);
  const original = edit?.message.text.replaceAll("\r\n", "\n");
  const isValidEdit = (text: string) =>
    text !== original && (text.trim() !== "" || !!edit?.message.files?.length);
  const submit: Submit = (text, at) => {
    if (disabled) return false;
    if (edit) {
      if (!isValidEdit(text)) return false;
      void edit.save(text);
      return true;
    }
    if (reading || (!text.trim() && files.length === 0)) return false;
    // Mattermost only supports native priority on root posts.
    const labelText = draft.priority === "urgent" ? "Urgent" : "Important";
    return reply.onSend(
      reply.threadReply && draft.priority ? `**${labelText}**\n\n${text}` : text,
      files,
      at,
      () =>
        reply.updateDraft(({ revision }) => ({
          ...emptyDraft,
          scheduledAt: at,
          revision: revision + 1,
        })),
      reply.threadReply ? undefined : draft.priority,
    );
  };
  const submitDisabled =
    disabled || (edit ? !canSaveEdit : reading || (!draft.state && files.length === 0));

  function onEditChange(state: EditorState) {
    setCanSaveEdit(state.read(() => isValidEdit($getRoot().getTextContent())));
  }
  return { draft, original, submit, submitDisabled, onEditChange };
}

type MessageInputProps = Pick<
  ComposerProps,
  "label" | "placeholder" | "disabled" | "users" | "allowFiles" | "formattingAbove"
> &
  ({ reply: ReplyInput; edit?: undefined } | { edit: EditInput; reply?: undefined });

function MessageInput(props: MessageInputProps) {
  const {
    label,
    placeholder,
    disabled,
    users,
    allowFiles = true,
    formattingAbove,
    reply,
    edit,
  } = props;
  const { draft, original, submit, submitDisabled, onEditChange } = useSubmission(props);
  const { files } = draft;
  const picker = useRef<HTMLInputElement>(null);
  const [suggestionSlot, setSuggestionSlot] = useState<HTMLDivElement | null>(null);
  const attachFiles = allowFiles && !disabled ? reply?.attachFiles : undefined;
  return (
    <LexicalComposer
      initialConfig={{
        namespace: label,
        nodes: [MentionNode],
        editorState:
          original === undefined
            ? draft.state
            : () =>
                $getRoot().append(
                  $createParagraphNode().append(...$generateNodesFromRawText(original)),
                ),
        onError: (error) => {
          throw error;
        },
      }}
    >
      <div
        data-slot={edit ? "edit-composer" : "reply-composer"}
        onDragOverCapture={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = attachFiles ? "copy" : "none";
        }}
        onDropCapture={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          void attachFiles?.([...event.dataTransfer.files]);
        }}
        onKeyDown={
          edit &&
          ((event) => {
            if (event.key === "Escape" && !event.nativeEvent.isComposing && !edit.pending) {
              event.preventDefault();
              edit.onClose();
            }
          })
        }
        className="composer-surface relative"
      >
        {edit && <EditBanner edit={edit} />}
        <div ref={setSuggestionSlot} />
        {reply?.sending?.uploadId && <UploadStatus reply={reply.sending} />}
        {reply && !reply.sending?.uploadId && files.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {files.map((file, i) => (
              // oxlint-disable-next-line no-array-index-key -- two picks of one file share everything else
              <div key={i} className="relative max-w-full">
                {file.data.startsWith("data:image/") ? (
                  <img
                    src={file.data}
                    alt={file.name}
                    className="size-16 rounded-md border object-cover"
                  />
                ) : (
                  <span className="text-muted-foreground flex h-8 items-center gap-1 rounded-md border px-2 text-sm">
                    <Paperclip className="size-3.5" />
                    <span className="truncate" title={file.name}>
                      {file.name}
                    </span>
                  </span>
                )}
                <Button
                  variant="secondary"
                  size="icon-xs"
                  aria-label={`Remove ${file.name}`}
                  className="absolute -top-1.5 -right-1.5 size-5 rounded-full border"
                  disabled={disabled}
                  onClick={() =>
                    reply.updateDraft((current) => ({
                      ...current,
                      files: current.files.filter((_, j) => j !== i),
                    }))
                  }
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
        )}
        {reply?.failure?.uploadFailed && (
          <SendFailure failure={reply.failure} disabled={submitDisabled} onSend={submit} />
        )}
        <ComposerTools
          formattingAbove={formattingAbove}
          input={
            <div className="relative px-4 pt-3">
              <PlainTextPlugin
                contentEditable={
                  <ContentEditable
                    aria-label={label}
                    aria-description={reply?.destination}
                    aria-placeholder={placeholder}
                    onPasteCapture={
                      reply &&
                      ((event) => {
                        const picked = [...event.clipboardData.files];
                        if (!picked.length) return;
                        event.preventDefault();
                        event.stopPropagation();
                        void attachFiles?.(picked);
                      })
                    }
                    placeholder={
                      <div className="text-muted-foreground pointer-events-none absolute top-3 left-4 text-sm">
                        {placeholder}
                      </div>
                    }
                    className="max-h-60 min-h-8 overflow-y-auto text-sm break-words whitespace-pre-wrap outline-none"
                  />
                }
                ErrorBoundary={LexicalErrorBoundary}
              />
            </div>
          }
          box={suggestionSlot}
          disabled={disabled}
          attachments={
            allowFiles &&
            reply && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-full"
                aria-label="Attach files"
                disabled={disabled}
                onClick={() => picker.current?.click()}
              >
                <Paperclip />
              </Button>
            )
          }
        >
          {reply && (
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const picked = [...(e.currentTarget.files ?? [])];
                // Picking the same file again then still counts as a change.
                e.currentTarget.value = "";
                void attachFiles?.(picked);
              }}
            />
          )}
          {reply && <TypingStatus id={reply.typingId} />}
          <div className="ml-auto flex gap-1">
            {reply && reply.canSchedule !== undefined && (
              <DeliveryOptions
                disabled={disabled}
                canSchedule={reply.canSchedule}
                threadReply={reply.threadReply}
                canSubmit={!submitDisabled}
                priority={draft.priority}
                onPriority={(priority) =>
                  reply.updateDraft((current) => ({ ...current, priority }))
                }
                onSchedule={(editor, at) => send(editor, submit, at)}
              />
            )}
            {reply?.sending?.uploadId ? (
              <UploadAction id={reply.sending.uploadId} />
            ) : (
              <SubmitButton disabled={submitDisabled} onSend={submit} editing={!!edit} />
            )}
          </div>
        </ComposerTools>
        <ComposerStatus reply={reply} edit={edit} disabled={submitDisabled} submit={submit} />
      </div>
      <HistoryPlugin />
      <Mentions users={users} box={suggestionSlot} />
      <ChannelMentions box={suggestionSlot} />
      <SendOnEnter onSend={submit} />
      <Editable editable={!disabled} />
      {reply && <RememberDraft revision={draft.revision} updateDraft={reply.updateDraft} />}
      {reply && !disabled && <InsertDraft id={reply.typingId} />}
      {edit && (
        <>
          <AutoFocusPlugin defaultSelection="rootEnd" />
          <OnChangePlugin
            ignoreSelectionChange
            ignoreHistoryMergeTagChange={false}
            onChange={onEditChange}
          />
        </>
      )}
    </LexicalComposer>
  );
}
function InsertDraft({ id }: { id: string }) {
  const [editor] = useLexicalComposerContext();
  const threadRef = useContext(ThreadEditor);
  useLayoutEffect(() => {
    if (!threadRef) return;
    threadRef.current = editor;
    return () => {
      threadRef.current = null;
    };
  }, [threadRef, editor]);
  const insertion = useContext(PreparedDraft);
  const applied = useRef<typeof insertion>(null);
  useEffect(() => {
    if (!insertion || insertion.channelId !== id || applied.current === insertion) return;
    applied.current = insertion;
    editor.update(() => $appendDraft(insertion.text), { discrete: true });
    insertion.done();
  }, [editor, id, insertion]);
  return null;
}

function RememberDraft({ revision, updateDraft }: { revision: number; updateDraft: UpdateDraft }) {
  const [editor] = useLexicalComposerContext();
  const lastRevision = useRef(revision);
  useLayoutEffect(() => {
    if (lastRevision.current === revision) return;
    lastRevision.current = revision;
    editor.update(() => $getRoot().clear().append($createParagraphNode()), { discrete: true });
    editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
  }, [revision, editor]);
  useLayoutEffect(
    () =>
      editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves }) => {
        if (dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
        const hasText = editorState.read(() => $getRoot().getTextContent().trim() !== "");
        updateDraft((current) => ({
          ...current,
          state: hasText ? JSON.stringify(editorState) : undefined,
        }));
      }),
    [editor, updateDraft],
  );
  return null;
}

/** Mention chips contribute their `@username` or `~channel` to the Markdown sent to Mattermost. */
type Submit = (text: string, scheduledAt?: number) => boolean;
function send(editor: LexicalEditor, onSend: Submit, scheduledAt?: number) {
  const text = editor.getEditorState().read(() => $getRoot().getTextContent());
  return onSend(text, scheduledAt);
}

function SendFailure({
  failure,
  disabled,
  onSend,
}: {
  failure: NonNullable<ReplyInput["failure"]>;
  disabled: boolean;
  onSend: Submit;
}) {
  const [editor] = useLexicalComposerContext();
  const { scheduledAt, message, uploadFailed } = failure;
  const summary = uploadFailed
    ? "Upload failed."
    : scheduledAt === undefined
      ? "Couldn’t send."
      : "Couldn’t schedule.";
  return (
    <div
      role="alert"
      className={cn(
        "text-destructive flex items-center gap-2 px-4 text-xs",
        uploadFailed ? "pt-2" : "pb-2",
      )}
    >
      <span className="min-w-0 break-words">
        {summary} {message}
      </span>
      <Button
        variant="ghost"
        size="xs"
        disabled={disabled}
        onClick={() => send(editor, onSend, scheduledAt)}
      >
        {scheduledAt === undefined ? "Retry send" : "Retry scheduling"}
      </Button>
    </div>
  );
}

function SubmitButton({
  disabled,
  onSend,
  editing,
}: {
  disabled: boolean;
  onSend: Submit;
  editing: boolean;
}) {
  const [editor] = useLexicalComposerContext();
  return (
    <Button
      size={editing ? "sm" : "icon-sm"}
      className="rounded-full"
      aria-label={editing ? undefined : "Send"}
      disabled={disabled}
      onClick={() => send(editor, onSend)}
    >
      {editing ? "Save changes" : <ArrowUp />}
    </Button>
  );
}

/** Enter sends; Shift+Enter keeps the newline. Below the mention menu, which takes Enter while open. */
function SendOnEnter({ onSend }: { onSend: Submit }) {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event) => {
          if (event?.shiftKey || event?.isComposing || editor.isComposing()) return false;
          event?.preventDefault();
          send(editor, onSend);
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor, onSend],
  );
  return null;
}

function Editable({ editable }: { editable: boolean }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => editor.setEditable(editable), [editor, editable]);
  return null;
}

/** A mention chip; its text is the handle that gets sent, and it deletes as one piece. */
class MentionNode extends TextNode {
  static override getType() {
    return "mention";
  }
  static override clone(node: MentionNode) {
    // oxlint-disable-next-line no-underscore-dangle -- Lexical's clone contract reads the raw fields.
    return new MentionNode(node.__text, node.__key);
  }
  static override importJSON(json: SerializedTextNode) {
    return new MentionNode(json.text).updateFromJSON(json);
  }
  override createDOM(config: EditorConfig) {
    const dom = super.createDOM(config);
    dom.className = "bg-primary/15 text-primary rounded px-1";
    return dom;
  }
}

function $insertMention(option: MenuOption, typed: TextNode | null, close: () => void) {
  if (!typed) return;
  const mention = new MentionNode(option.key).setMode("token");
  const space = $createTextNode(" ");
  typed.replace(mention);
  mention.insertAfter(space);
  space.select();
  close();
}

class ChannelOption extends MenuOption {
  constructor(
    slug: string,
    readonly name: string,
  ) {
    super(`~${slug}`);
  }
}

function channelOptions(categories: readonly Category[] | undefined, query: string | null) {
  if (query === null || !categories) return [];
  const term = query.toLowerCase();
  const matches = new Map<string, ChannelOption>();
  for (const { channels } of categories) {
    for (const { slug, name } of channels) {
      if (!slug || matches.has(slug)) continue;
      // A complete channel link should leave Enter free to send.
      if (slug === query) return [];
      if (slug.includes(term) || name.toLowerCase().includes(term)) {
        matches.set(slug, new ChannelOption(slug, name));
      }
    }
  }
  const prefix = (option: ChannelOption) =>
    option.key.startsWith("~" + term) || option.name.toLowerCase().startsWith(term);
  return [...matches.values()].sort((a, b) => Number(prefix(b)) - Number(prefix(a))).slice(0, 10);
}

function ChannelMentions({ box }: { box: HTMLElement | null }) {
  const [query, setQuery] = useState<string | null>(null);
  const categories = AppActor.useSelector((s) => s.context.channels);
  const { send: dispatch } = AppActor.useActorRef();
  useEffect(() => {
    if (query !== null && !categories) dispatch({ type: "channels" });
  }, [query, categories, dispatch]);
  const trigger = useBasicTypeaheadTriggerMatch("~", {
    minLength: 0,
    punctuation: PUNCTUATION.replace("_", "").replace("\\-", ""),
  });
  const options = useMemo(() => channelOptions(categories, query), [categories, query]);

  return (
    <LexicalTypeaheadMenuPlugin
      anchorClassName={suggestionAnchorClass}
      options={options}
      triggerFn={trigger}
      onQueryChange={setQuery}
      commandPriority={COMMAND_PRIORITY_NORMAL}
      onSelectOption={$insertMention}
      menuRenderFn={(_, menu) =>
        suggestions("Channel", box, options, menu, ({ name, key }) => (
          <>
            <span className="truncate">{name}</span>
            <span className="text-muted-foreground truncate">{key}</span>
          </>
        ))
      }
    />
  );
}

class UserOption extends MenuOption {
  constructor(readonly user: MentionUser) {
    super(`@${user.username}`);
  }
}

function Mentions({ users, box }: { users: FindUsers; box: HTMLElement | null }) {
  const [query, setQuery] = useState<string | null>(null);
  const [found, setFound] = useState<MentionUser[]>([]);
  const trigger = useBasicTypeaheadTriggerMatch("@", {
    minLength: 0,
    punctuation: PUNCTUATION.replace("_", "").replace("\\-", "").replace("\\.", ""),
  });
  const options = useMemo(() => found.map((user) => new UserOption(user)), [found]);

  useEffect(() => {
    if (query === null) return;
    // Asks once typing pauses; answers to older queries arrive late, and only the latest one shows.
    let latest = true;
    const timer = setTimeout(
      () =>
        users(query).then(
          (list) => latest && setFound(list),
          () => latest && setFound([]),
        ),
      150,
    );
    return () => {
      latest = false;
      clearTimeout(timer);
    };
  }, [users, query]);

  return (
    <LexicalTypeaheadMenuPlugin
      anchorClassName={suggestionAnchorClass}
      options={options}
      triggerFn={trigger}
      onQueryChange={setQuery}
      commandPriority={COMMAND_PRIORITY_NORMAL}
      onSelectOption={$insertMention}
      menuRenderFn={(_, menu) =>
        suggestions("Mention", box, options, menu, ({ user }) => (
          <>
            <Avatar name={user.name} src={user.avatar} className="size-5 text-[8px]" />
            <span className="truncate">{user.name}</span>
            <span className="text-muted-foreground truncate">@{user.username}</span>
          </>
        ))
      }
    />
  );
}

/** The suggestions under a typeahead trigger, before the message input. */
function suggestions<T extends MenuOption>(
  label: string,
  anchor: HTMLElement | null,
  options: T[],
  {
    selectedIndex,
    selectOptionAndCleanUp,
    setHighlightedIndex,
  }: {
    selectedIndex: number | null;
    selectOptionAndCleanUp: (option: T) => void;
    setHighlightedIndex: (index: number) => void;
  },
  render: (option: T) => ReactNode,
) {
  if (options.length === 0) return null;
  return (
    <ComposerSuggestions anchor={anchor}>
      <ul role="listbox" aria-label={label} className="max-h-72 overflow-y-auto p-1.5 text-sm">
        {options.map((option, i) => (
          <li
            key={option.key}
            ref={(el) => option.setRefElement(el)}
            role="option"
            aria-selected={selectedIndex === i}
            className={cn(
              "flex cursor-default items-center gap-2 rounded-lg px-2.5 py-1.5",
              selectedIndex === i && "bg-accent text-accent-foreground",
            )}
            onMouseEnter={() => setHighlightedIndex(i)}
            onClick={() => selectOptionAndCleanUp(option)}
          >
            {render(option)}
          </li>
        ))}
      </ul>
    </ComposerSuggestions>
  );
}
