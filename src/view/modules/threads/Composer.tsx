import type { MentionUser, Upload } from "@domain/thread";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { PlainTextPlugin } from "@lexical/react/LexicalPlainTextPlugin";
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  COMMAND_PRIORITY_LOW,
  COMMAND_PRIORITY_NORMAL,
  type EditorConfig,
  KEY_ENTER_COMMAND,
  type LexicalEditor,
  type SerializedTextNode,
  TextNode,
} from "lexical";
import { ArrowUp, Paperclip, X } from "lucide-react";
import { search } from "node-emoji";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";

type FindUsers = (term: string) => Promise<MentionUser[]>;

/** The message box: plain markdown text, with @mentions shown as chips that send as `@username`, and files. */
export function Composer({
  label,
  placeholder,
  disabled,
  users,
  onSend,
}: {
  label: string;
  placeholder: string;
  disabled: boolean;
  users: FindUsers;
  onSend: (text: string, files: Upload[]) => void;
}) {
  const [files, setFiles] = useState<Upload[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  // Suggestions open above the whole box, so they never cover what is typed.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  // Files alone make a post too; blank text without any stays.
  const submit = (text: string) => {
    if (!text.trim() && files.length === 0) return false;
    onSend(text, files);
    setFiles([]);
    return true;
  };
  return (
    <LexicalComposer
      initialConfig={{
        namespace: label,
        nodes: [MentionNode],
        onError: (error) => {
          throw error;
        },
      }}
    >
      <div
        ref={setBox}
        className="focus-within:border-ring/50 bg-card relative mx-5 mb-4 rounded-2xl border shadow-xs has-[>[data-slot=composer-suggestions]]:rounded-t-none"
      >
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {files.map((file, i) => (
              // oxlint-disable-next-line no-array-index-key -- two picks of one file share everything else
              <div key={i} className="relative">
                {file.data.startsWith("data:image/") ? (
                  <img
                    src={file.data}
                    alt={file.name}
                    className="size-16 rounded-md border object-cover"
                  />
                ) : (
                  <span className="text-muted-foreground flex h-8 items-center gap-1 rounded-md border px-2 text-sm">
                    <Paperclip className="size-3.5" />
                    {file.name}
                  </span>
                )}
                <Button
                  variant="secondary"
                  size="icon-xs"
                  aria-label={`Remove ${file.name}`}
                  className="absolute -top-1.5 -right-1.5 size-5 rounded-full border"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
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
                aria-placeholder={placeholder}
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
        <div className="flex justify-between px-2 pb-2">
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
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={async (e) => {
              const picked = [...(e.currentTarget.files ?? [])];
              // Picking the same file again then still counts as a change.
              e.currentTarget.value = "";
              const read = await Promise.all(
                picked.map(async (file) => ({ name: file.name, data: await dataUri(file) })),
              );
              setFiles((current) => [...current, ...read]);
            }}
          />
          <SendButton disabled={disabled} onSend={submit} />
        </div>
      </div>
      <HistoryPlugin />
      <Mentions users={users} box={box} />
      <Emojis box={box} />
      <SendOnEnter onSend={submit} />
      <Editable editable={!disabled} />
    </LexicalComposer>
  );
}

/** A file's contents as a data URI, which crosses to the host as text. */
const dataUri = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** `onSend` takes the text as typed, chips as their `@username`, and says whether it sent it. */
type Submit = (text: string) => boolean;

/** Sends the text and, once sent, empties the box. */
function send(editor: LexicalEditor, onSend: Submit) {
  const text = editor.getEditorState().read(() => $getRoot().getTextContent());
  if (onSend(text)) editor.update(() => $getRoot().clear().append($createParagraphNode()));
}

function SendButton({ disabled, onSend }: { disabled: boolean; onSend: Submit }) {
  const [editor] = useLexicalComposerContext();
  return (
    <Button
      size="icon-sm"
      className="rounded-full"
      aria-label="Send"
      disabled={disabled}
      onClick={() => send(editor, onSend)}
    >
      <ArrowUp />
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
          if (event?.shiftKey) return false;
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

class EmojiOption extends MenuOption {
  constructor(
    readonly emoji: string,
    readonly name: string,
  ) {
    super(name);
  }
}

/** Emoji whose name holds the typed text, those starting with it first. */
export const findEmoji = (query: string, limit = 8) => {
  const typed = query.toLowerCase();
  const later = (name: string) => Number(!name.startsWith(typed));
  return search(typed)
    .toSorted((a, b) => later(a.name) - later(b.name))
    .slice(0, limit);
};

/** `:` and two letters suggest emoji; picking one puts the emoji itself in, which every client shows. */
function Emojis({ box }: { box: HTMLElement | null }) {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState<string | null>(null);
  const trigger = useBasicTypeaheadTriggerMatch(":", { minLength: 2 });
  const options = useMemo(
    () => (query ? findEmoji(query).map(({ emoji, name }) => new EmojiOption(emoji, name)) : []),
    [query],
  );
  return (
    <LexicalTypeaheadMenuPlugin
      options={options}
      triggerFn={trigger}
      onQueryChange={setQuery}
      commandPriority={COMMAND_PRIORITY_NORMAL}
      onSelectOption={(option, typed, close) => {
        editor.update(() => {
          const emoji = $createTextNode(`${option.emoji} `);
          typed?.replace(emoji);
          emoji.select();
        });
        close();
      }}
      menuRenderFn={(_, menu) =>
        suggestions("Emoji", box, options, menu, ({ emoji, name }) => (
          <>
            <span>{emoji}</span>
            <span className="truncate">:{name}:</span>
          </>
        ))
      }
    />
  );
}

/** The suggestions under a typeahead trigger, as a listbox above the message box. */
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
  if (!anchor || options.length === 0) return null;
  return createPortal(
    // Clip the slide at the composer's top edge so it never crosses the text input.
    <div
      data-slot="composer-suggestions"
      className="absolute -inset-x-px bottom-full z-10 mb-px overflow-hidden rounded-t-2xl"
    >
      <ul
        role="listbox"
        aria-label={label}
        className="bg-card text-card-foreground max-h-72 overflow-y-auto rounded-t-2xl border border-b-0 p-1.5 text-sm motion-safe:transition-[translate,opacity] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:translate-y-3 motion-safe:starting:opacity-0"
      >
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
    </div>,
    anchor,
  );
}
