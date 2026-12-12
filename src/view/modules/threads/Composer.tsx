import type { DraftRequest, MentionUser, Message, SavedDraft, Upload } from "@domain/thread";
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
  KEY_ENTER_COMMAND,
  type LexicalEditor,
  type SerializedTextNode,
  TextNode,
} from "lexical";
import { ArrowUp, ArrowUpRight, Paperclip, Pencil, X } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Button } from "@view/components/ui/button";
import { AppActor } from "@view/app-machine";
import { type Backend, useConversationServices } from "@view/backend";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";
import { ComposerSuggestions } from "./ComposerSuggestions";
import { ComposerTools, ScheduleButton } from "./ComposerTools";
import { MeetingPipToggle, MeetingSuggestions } from "./Meeting";
import { usePostAction } from "./MessageActions";

type FindUsers = (term: string) => Promise<MentionUser[]>;
type ComposerProps = {
  id: string;
  label: string;
  placeholder: string;
  destination: string;
  disabled: boolean;
  canSchedule: boolean;
  users: FindUsers;
  showMeeting?: boolean;
  onSend: (
    text: string,
    files: Upload[],
    scheduledAt: number | undefined,
    onSent: () => void,
  ) => boolean;
};

type Draft = SavedDraft & {
  pendingFileReads: number;
  fileError?: string;
  scheduledAt?: number;
  revision: number;
};
const emptyDraft: Draft = { files: [], pendingFileReads: 0, revision: 0 };
type UpdateDraft = (change: (current: Draft) => Draft) => void;

// Order writes and reads even if the composer unmounts before a save comes back.
// A remounted composer must also wait for files still being read before loading the saved draft.
const fileReads = new Map<string, Promise<void>>();
// Keep an unsaved snapshot on failure, including a failed clear after a successful send.
const draftWrites = new WeakMap<Backend["draft"], Map<string, Promise<SavedDraft | undefined>>>();
const saveError = "Couldn’t save this draft.";

/** The message box: plain markdown text, with @mentions shown as chips that send as `@username`, and files. */
export function Composer({ id, ...props }: ComposerProps) {
  const { draft: accessDraft } = useConversationServices();
  const failure = AppActor.useSelector((s) => s.context.replyErrors[id]);
  const sending = AppActor.useSelector((s) => s.context.pending?.reply.threadId === id);
  const owner = AppActor.useSelector(({ context: { settings, me } }) =>
    me
      ? JSON.stringify([
          URL.parse(settings.server)?.origin ?? settings.server,
          me.id ?? me.username,
        ])
      : "",
  );
  const key = JSON.stringify([owner, id]);
  const draftCache = useRef(new Map<string, Draft>());
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loadError, setLoadError] = useState("");
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const current = drafts[key];
  const putDraft = useCallback(
    (draftKey: string, draft: Draft) => {
      draftCache.current.set(draftKey, draft);
      setDrafts((all) => ({ ...all, [draftKey]: draft }));
    },
    [setDrafts],
  );

  useEffect(() => {
    // A composer reopened during a send waits for that send's draft update before restoring.
    if (!owner || sending || loadError === key || draftCache.current.has(key)) return;
    let active = true;

    void (async () => {
      await fileReads.get(key);
      const unsaved = await draftWrites.get(accessDraft)?.get(key);
      const saved = unsaved ?? (await accessDraft({ owner, id }));
      if (!active) return;
      if (unsaved) setSaveErrors((errors) => ({ ...errors, [key]: saveError }));
      putDraft(key, { ...emptyDraft, ...saved });
    })().catch(() => {
      if (active) setLoadError(key);
    });
    return () => {
      active = false;
    };
  }, [accessDraft, id, key, loadError, owner, putDraft, sending]);

  const persist = useCallback(
    (patch: NonNullable<DraftRequest["patch"]>, snapshot: SavedDraft) => {
      let pending = draftWrites.get(accessDraft);
      if (!pending) draftWrites.set(accessDraft, (pending = new Map()));
      const writes = pending;
      const write = (writes.get(key) ?? Promise.resolve(undefined))
        .then((unsaved) =>
          accessDraft({
            owner,
            id,
            patch: unsaved ? { state: snapshot.state ?? null, files: snapshot.files } : patch,
          }),
        )
        .then(
          () => undefined,
          () => ({ state: snapshot.state, files: snapshot.files }),
        );
      writes.set(key, write);
      void write.then((unsaved) => {
        if (writes.get(key) !== write) return;
        if (!unsaved) writes.delete(key);
        const error = unsaved ? saveError : "";
        setSaveErrors((errors) => (errors[key] || error ? { ...errors, [key]: error } : errors));
      });
    },
    [accessDraft, id, key, owner, setSaveErrors],
  );
  const updateDraft: UpdateDraft = useCallback(
    (change) => {
      const before = draftCache.current.get(key) ?? emptyDraft;
      const next = change(before);
      putDraft(key, next);
      const patch = {
        state: next.state !== before.state ? (next.state ?? null) : undefined,
        files: next.files !== before.files ? next.files : undefined,
      };
      if (patch.state !== undefined || patch.files !== undefined) persist(patch, next);
    },
    [key, persist, putDraft],
  );
  if (!current)
    return (
      <div className="bg-card mx-5 mb-4 rounded-2xl border px-4 py-3 text-sm">
        {loadError === key ? (
          <div role="alert">
            Couldn’t restore this draft.
            <Button variant="ghost" size="sm" onClick={() => setLoadError("")}>
              Retry
            </Button>
          </div>
        ) : (
          <p role="status" className="text-muted-foreground">
            {sending ? "Sending…" : "Loading draft…"}
          </p>
        )}
      </div>
    );
  return (
    <MessageInput
      key={key}
      label={props.label}
      placeholder={props.placeholder}
      disabled={props.disabled}
      users={props.users}
      showMeeting={props.showMeeting}
      reply={{
        draft: current,
        destination: props.destination,
        failure,
        sending,
        draftKey: key,
        updateDraft,
        saveError: saveErrors[key],
        retrySave: () => persist({ state: current.state ?? null, files: current.files }, current),
        canSchedule: props.canSchedule,
        onSend: props.onSend,
      }}
    />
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
  showMeeting,
}: {
  edit: MessageEdit;
  disabled: boolean;
  users: FindUsers;
  showMeeting?: boolean;
}) {
  const { pending, error, run } = usePostAction();
  return (
    <MessageInput
      label="Edit message"
      placeholder="Edit message…"
      disabled={disabled || pending}
      users={users}
      showMeeting={showMeeting}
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

type ReplyInput = Pick<ComposerProps, "canSchedule" | "onSend" | "destination"> & {
  failure?: { message: string; scheduledAt?: number };
  sending: boolean;
  draftKey: string;
  draft: Draft;
  updateDraft: UpdateDraft;
  saveError?: string;
  retrySave: () => void;
};

type EditInput = MessageEdit & {
  pending: boolean;
  error: string;
  save: (text: string) => Promise<void>;
};

function MessageInput({
  label,
  placeholder,
  disabled,
  users,
  showMeeting,
  reply,
  edit,
}: Pick<ComposerProps, "label" | "placeholder" | "disabled" | "users" | "showMeeting"> &
  ({ reply: ReplyInput; edit?: undefined } | { edit: EditInput; reply?: undefined })) {
  const draft = reply?.draft ?? emptyDraft;
  const { files, fileError, scheduledAt } = draft;
  const reading = draft.pendingFileReads > 0;
  const [canSaveEdit, setCanSaveEdit] = useState(false);
  const original = edit?.message.text.replaceAll("\r\n", "\n");
  const isValidEdit = (text: string) =>
    text !== original && (text.trim() !== "" || !!edit?.message.files?.length);
  const picker = useRef<HTMLInputElement>(null);
  const [suggestionSlot, setSuggestionSlot] = useState<HTMLDivElement | null>(null);
  const attachFiles = async (picked: File[]) => {
    if (!reply || disabled || picked.length === 0) return;
    reply.updateDraft((current) => ({
      ...current,
      pendingFileReads: current.pendingFileReads + 1,
      fileError: undefined,
    }));
    const key = reply.draftKey;
    const readFiles = async () => {
      try {
        const read = await Promise.all(
          picked.map(async (file) => ({ name: file.name, data: await dataUri(file) })),
        );
        reply.updateDraft((current) => ({
          ...current,
          pendingFileReads: current.pendingFileReads - 1,
          files: [...current.files, ...read],
        }));
      } catch {
        reply.updateDraft((current) => ({
          ...current,
          pendingFileReads: current.pendingFileReads - 1,
          fileError: "Could not read the attachment.",
        }));
      }
    };
    const pending = (fileReads.get(key) ?? Promise.resolve()).then(readFiles);
    fileReads.set(key, pending);
    await pending;
    if (fileReads.get(key) === pending) fileReads.delete(key);
  };
  const submit: Submit = (text, at) => {
    if (disabled) return false;
    if (edit) {
      if (!isValidEdit(text)) return false;
      void edit.save(text);
      return true;
    }
    if (reading || (!text.trim() && files.length === 0)) return false;
    return reply.onSend(text, files, at, () =>
      reply.updateDraft(({ revision }) => ({
        ...emptyDraft,
        scheduledAt: at,
        revision: revision + 1,
      })),
    );
  };
  const submitDisabled =
    disabled || (edit ? !canSaveEdit : reading || (!draft.state && files.length === 0));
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
          event.dataTransfer.dropEffect = reply && !disabled ? "copy" : "none";
        }}
        onDropCapture={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          void attachFiles([...event.dataTransfer.files]);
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
        className="focus-within:border-ring/50 bg-card relative mx-5 mb-4 rounded-2xl border shadow-xs"
      >
        {showMeeting && <MeetingSuggestions />}
        {edit && (
          <div className="bg-muted/40 hover:bg-muted focus-within:bg-muted flex items-center gap-1 rounded-t-[inherit] border-b px-2">
            <Button
              variant="ghost"
              className="h-auto min-h-14 min-w-0 flex-1 justify-start gap-2.5 px-2 py-2.5 text-left hover:bg-transparent focus-visible:ring-inset dark:hover:bg-transparent"
              aria-label="Jump to original message"
              aria-description={edit.message.text || edit.message.files?.[0]?.name}
              title="Jump to original message"
              onMouseDown={(event) => event.preventDefault()}
              onClick={edit.onJump}
            >
              <Pencil aria-hidden="true" className="text-muted-foreground" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="block text-xs font-semibold">Editing message</span>
                <span className="text-muted-foreground block truncate text-xs">
                  {edit.message.text || edit.message.files?.[0]?.name}
                </span>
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
        )}
        <div ref={setSuggestionSlot} />
        {reply && files.length > 0 && (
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
                    void attachFiles(picked);
                  })
                }
                placeholder={
                  <div className="text-muted-foreground pointer-events-none absolute top-3 left-4 text-sm">
                    {placeholder}
                  </div>
                }
                className="max-h-60 min-h-10 overflow-y-auto text-sm break-words whitespace-pre-wrap outline-none"
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
        <ComposerTools
          box={suggestionSlot}
          disabled={disabled}
          attachments={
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
          {showMeeting && <MeetingPipToggle />}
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
                void attachFiles(picked);
              }}
            />
          )}
          <div className="ml-auto flex gap-1">
            <SubmitButton disabled={submitDisabled} onSend={submit} editing={!!edit} />
            {reply?.canSchedule && (
              <ScheduleButton
                disabled={submitDisabled}
                onSchedule={(editor, at) => send(editor, submit, at)}
              />
            )}
          </div>
        </ComposerTools>
        {(reading || reply?.sending) && (
          <p role="status" className="text-muted-foreground px-4 pb-2 text-xs">
            {reading ? "Reading files…" : "Sending…"}
          </p>
        )}
        {reply?.failure && (
          <SendFailure failure={reply.failure} disabled={submitDisabled} onSend={submit} />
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
      </div>
      <HistoryPlugin />
      <Mentions users={users} box={suggestionSlot} />
      <SendOnEnter onSend={submit} />
      <Editable editable={!disabled} />
      {reply && <RememberDraft revision={draft.revision} updateDraft={reply.updateDraft} />}
      {edit && (
        <>
          <AutoFocusPlugin defaultSelection="rootEnd" />
          <OnChangePlugin
            ignoreSelectionChange
            ignoreHistoryMergeTagChange={false}
            onChange={(state) =>
              setCanSaveEdit(state.read(() => isValidEdit($getRoot().getTextContent())))
            }
          />
        </>
      )}
    </LexicalComposer>
  );
}

/** A file's contents as a data URI, which crosses to the host as text. */
const dataUri = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reader.onabort = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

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

/** Mention chips contribute their `@username` to the Markdown sent to Mattermost. */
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
  const { scheduledAt, message } = failure;
  return (
    <div role="alert" className="text-destructive flex items-center gap-2 px-4 pb-2 text-xs">
      <span className="min-w-0 break-words">
        {scheduledAt === undefined ? "Couldn’t send." : "Couldn’t schedule."} {message}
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

/** A mention chip; its text is the `@username` that gets sent, and it deletes as one piece. */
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

class UserOption extends MenuOption {
  constructor(readonly user: MentionUser) {
    super(user.username);
  }
}

function Mentions({ users, box }: { users: FindUsers; box: HTMLElement | null }) {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState<string | null>(null);
  const [found, setFound] = useState<MentionUser[]>([]);
  const trigger = useBasicTypeaheadTriggerMatch("@", { minLength: 0 });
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
      options={options}
      triggerFn={trigger}
      onQueryChange={setQuery}
      commandPriority={COMMAND_PRIORITY_NORMAL}
      onSelectOption={(option, typed, close) => {
        editor.update(() => {
          const mention = new MentionNode(`@${option.user.username}`).setMode("token");
          const space = $createTextNode(" ");
          typed?.replace(mention);
          mention.insertAfter(space);
          space.select();
        });
        close();
      }}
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
