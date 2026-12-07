import type { Profile } from "@domain/thread";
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
import { ArrowUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

export type User = Pick<Profile, "name" | "username">;
export type FindUsers = (term: string) => Promise<User[]>;

/** The message box: plain markdown text, with @mentions shown as chips that send as `@username`. */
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
  onSend: (text: string) => void;
}) {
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
      <div className="focus-within:border-ring bg-card mx-5 mb-4 rounded-2xl border shadow-xs">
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
        <div className="flex justify-end px-2 pb-2">
          <SendButton disabled={disabled} onSend={onSend} />
        </div>
      </div>
      <HistoryPlugin />
      <Mentions users={users} />
      <SendOnEnter onSend={onSend} />
      <Editable editable={!disabled} />
    </LexicalComposer>
  );
}

/** Sends the text as typed, chips as their `@username`, and empties the box; blank text stays. */
function send(editor: LexicalEditor, onSend: (text: string) => void) {
  const text = editor.getEditorState().read(() => $getRoot().getTextContent());
  if (!text.trim()) return;
  onSend(text);
  editor.update(() => $getRoot().clear().append($createParagraphNode()));
}

function SendButton({ disabled, onSend }: { disabled: boolean; onSend: (text: string) => void }) {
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
function SendOnEnter({ onSend }: { onSend: (text: string) => void }) {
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
  constructor(readonly user: User) {
    super(user.username);
  }
}

function Mentions({ users }: { users: FindUsers }) {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState<string | null>(null);
  const [found, setFound] = useState<User[]>([]);
  const trigger = useBasicTypeaheadTriggerMatch("@", { minLength: 0 });
  const options = useMemo(() => found.map((user) => new UserOption(user)), [found]);

  useEffect(() => {
    if (query === null) return;
    // Answers to older queries arrive late; only the latest one shows.
    let latest = true;
    users(query).then(
      (list) => latest && setFound(list),
      () => latest && setFound([]),
    );
    return () => {
      latest = false;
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
      menuRenderFn={(anchor, { selectedIndex, selectOptionAndCleanUp, setHighlightedIndex }) =>
        anchor.current && options.length > 0
          ? createPortal(
              // The box sits at the window's bottom, so the menu opens above the caret.
              <ul
                role="listbox"
                aria-label="Mention"
                className="bg-popover text-popover-foreground absolute bottom-full mb-1 w-64 rounded-md border p-1 text-sm shadow-md"
              >
                {options.map((option, i) => (
                  <li
                    key={option.key}
                    ref={(el) => option.setRefElement(el)}
                    role="option"
                    aria-selected={selectedIndex === i}
                    className={cn(
                      "flex cursor-default gap-2 rounded-sm px-2 py-1.5",
                      selectedIndex === i && "bg-accent text-accent-foreground",
                    )}
                    onMouseEnter={() => setHighlightedIndex(i)}
                    onClick={() => selectOptionAndCleanUp(option)}
                  >
                    <span className="truncate">{option.user.name}</span>
                    <span className="text-muted-foreground">@{option.user.username}</span>
                  </li>
                ))}
              </ul>,
              anchor.current,
            )
          : null
      }
    />
  );
}
