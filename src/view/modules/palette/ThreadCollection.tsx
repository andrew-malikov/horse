import { useSelection } from "@view/lib/useSelection";
import { ArrowLeft, BookmarkMinus, Square, SquareCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { DraftSummary, SavedMessage } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { CommandInput, CommandItem, CommandList } from "@view/components/ui/command";
import { copyItem, showContextMenu } from "@view/components/ui/context-menu";
import { usePostLink } from "../messages/MessageActions";
import { MarkdownPreview } from "../messages/Markdown";
import { useSavedPosts } from "../saved/SavedPosts";
import { formatAge, formatTime } from "../messages/format";
import { discardDraft, listDrafts, useDraftOwner } from "../composer/useDraft";

type CollectionItem = Pick<SavedMessage, "id" | "text" | "emojis"> &
  Partial<Pick<SavedMessage, "at" | "user" | "channel">>;

type Node = { text?: string; type: string; children?: Node[] };
function draftText({ state, filenames }: DraftSummary) {
  function read(node: Node): string {
    if (node.type === "linebreak") return " ";
    return node.text ?? node.children?.map(read).join(node.type === "root" ? " " : "") ?? "";
  }
  try {
    return [state && read(JSON.parse(state).root), ...filenames].filter(Boolean).join(" · ");
  } catch {
    return "Couldn’t preview draft";
  }
}

type Props = {
  kind: "Saved" | "Drafts";
  backend: Backend;
  onOpen: () => void;
  onBack: () => void;
};

export function ThreadCollection(props: Props) {
  const owner = useDraftOwner();
  return <Rows key={owner} owner={owner} {...props} />;
}

function useCollection(
  backend: Backend,
  owner: string,
  drafts: boolean,
  revision: number,
  query: string,
  clearSelection: () => void,
) {
  const [messages, setMessages] = useState<readonly CollectionItem[]>([]);
  const [offset, setOffset] = useState<number | undefined>(0);
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
  const term = query.trim().toLowerCase();
  const loading = status === "loading" || (status === "loaded" && !!term && offset !== undefined);

  const [loadedRevision, setLoadedRevision] = useState(revision);
  if (loadedRevision !== revision) {
    setLoadedRevision(revision);
    setMessages([]);
    setOffset(0);
    setStatus("loading");
    clearSelection();
  }

  useEffect(() => {
    if (!loading || offset === undefined) return;
    let active = true;
    async function load() {
      if (drafts) {
        const rows = await listDrafts(backend, owner);
        if (!active) return;
        // Meeting chat has a separate composer tied to a call session.
        setMessages(
          rows
            .filter((row) => !row.id.startsWith("meeting:"))
            .map((row) => ({ id: row.id, text: draftText(row) })),
        );
        setOffset(undefined);
      } else {
        const page = await backend.savedMessages(offset!);
        if (!active) return;
        setMessages((previous) => [
          ...new Map([...previous, ...page.messages].map((m) => [m.id, m])).values(),
        ]);
        setOffset(page.nextOffset);
      }
      setStatus("loaded");
    }
    void load().catch(() => {
      if (active) setStatus("failed");
    });
    return () => {
      active = false;
    };
  }, [backend, drafts, owner, offset, loading]);

  return {
    messages,
    setMessages,
    loading,
    status,
    offset,
    term,
    loadMore: () => setStatus("loading"),
  };
}

function Rows({ kind, backend, owner, onOpen, onBack }: Props & { owner: string }) {
  const postLink = usePostLink();
  const saved = useSavedPosts();
  const drafts = kind === "Drafts";
  const { send } = AppActor.useActorRef();
  const channels = AppActor.useSelector((s) => s.context.channels);
  const lists = AppActor.useSelector((s) => s.context.lists);
  const sending = AppActor.useSelector((s) => s.context.pending?.reply.threadId);
  const [query, setQuery] = useState("");
  const activeId = AppActor.useSelector(({ context: { page } }) =>
    page?.kind === "thread" || (drafts && page?.kind === "channel") ? page.id : undefined,
  );
  const { selection, select, toggleItem } = useSelection(activeId);
  const [discarding, setDiscarding] = useState(false);
  const [error, setError] = useState(false);
  const { messages, setMessages, loading, status, offset, term, loadMore } = useCollection(
    backend,
    owner,
    drafts,
    drafts ? 0 : saved.revision,
    query,
    () => select(null),
  );

  const busy = drafts ? discarding : saved.pending || !saved.ids;
  const action = drafts ? "Discard" : "Unsave";
  const removeLabel = drafts ? "Discard draft" : "Unsave message";
  const Remove = drafts ? Trash2 : BookmarkMinus;
  const label = drafts ? "drafts" : "saved messages";
  async function remove(ids: string[]) {
    if (!drafts) return saved.change(ids, false);
    setDiscarding(true);
    setError(false);
    const results = await Promise.allSettled(
      ids.map((id) => discardDraft(backend.draft, owner, id)),
    );
    const failed = ids.filter((_, i) => results[i]?.status === "rejected");
    setMessages((rows) => rows.filter((row) => !ids.includes(row.id) || failed.includes(row.id)));
    select(selection && failed.length ? failed : null);
    setError(!!failed.length);
    setDiscarding(false);
  }

  const channelNames = new Map(
    channels?.flatMap((group) => group.channels.map((c) => [c.id, c.name] as const)),
  );
  const threads = new Map(
    Object.values(lists).flatMap((list) => list.threads.map((t) => [t.id, t] as const)),
  );
  const rows = messages
    .map((message) => {
      const { id, user, channel } = message;
      const thread = threads.get(id);
      const title = drafts
        ? (channelNames.get(id) ?? (thread ? [thread.channel, thread.text].join(" · ") : "Thread"))
        : [user, channel].filter(Boolean).join(" · ");
      return { ...message, title };
    })
    .filter((row) => [row.title, row.text].some((value) => value.toLowerCase().includes(term)));

  function open(id: string) {
    onOpen();
    if (drafts && channelNames.has(id)) send({ type: "selectChannel", channelId: id });
    else send({ type: "openSearchResult", result: { kind: "message", id } });
  }

  return (
    <div
      className="contents"
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLButtonElement)
          event.stopPropagation();
      }}
    >
      <CommandInput
        autoFocus
        placeholder={`Search ${label}…`}
        value={query}
        onValueChange={setQuery}
      />
      <div className="flex items-center gap-2 px-2 py-1 border-b">
        <Button size="icon-xs" variant="ghost" aria-label="Back to commands" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <span className="mr-auto text-sm font-medium">{kind}</span>
        {(messages.length > 0 || selection) && (
          <Button
            variant="ghost"
            size="xs"
            disabled={busy}
            onClick={() => select(selection ? null : [])}
          >
            {!selection && <SquareCheck />}
            {selection ? "Cancel" : "Select"}
          </Button>
        )}
        {selection && (
          <Button
            size="xs"
            disabled={
              busy || !selection.length || (drafts && !!sending && selection.includes(sending))
            }
            onClick={() => void remove(selection)}
          >
            <Remove />
            {action} ({selection.length})
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="p-2 text-sm">
          Couldn’t discard some drafts. Try again.
        </p>
      )}
      <CommandList className="max-h-[min(55vh,24rem)] p-1">
        {rows.map(({ id, title, at, text, emojis }) => {
          const disabled = busy || (drafts && sending === id);
          const checked = selection?.includes(id);
          const Check = checked ? SquareCheck : Square;
          return (
            <div
              key={id}
              className="relative"
              onMouseDown={(event) => {
                if (event.button === 2) event.preventDefault();
              }}
              onContextMenu={(event) => {
                const link = !drafts && postLink(id);
                showContextMenu(event, [
                  !selection && {
                    label: drafts ? "Open draft" : "Open message",
                    run: () => open(id),
                  },
                  {
                    label: checked ? "Deselect" : "Select",
                    disabled,
                    run: () => (selection ? toggleItem(id) : select([id])),
                  },
                  "separator",
                  link ? copyItem("Copy message link", link) : undefined,
                  text
                    ? copyItem(drafts ? "Copy draft preview" : "Copy raw Markdown", text)
                    : undefined,
                  "separator",
                  !selection && { label: removeLabel, disabled, run: () => void remove([id]) },
                ]);
              }}
            >
              <CommandItem
                value={id}
                disabled={discarding || (!!selection && drafts && sending === id)}
                onClickCapture={(event) => {
                  // cmdk's onSelect drops the click modifiers.
                  if (!event.shiftKey || discarding || (drafts && sending === id)) return;
                  event.stopPropagation();
                  toggleItem(
                    id,
                    rows.filter((row) => !drafts || row.id !== sending).map((row) => row.id),
                  );
                }}
                onSelect={() => (selection ? toggleItem(id) : open(id))}
              >
                {selection && <Check aria-label={checked ? "Selected" : "Unselected"} />}
                <div className={selection ? "min-w-0 flex-1" : "min-w-0 flex-1 pr-8"}>
                  <div className="flex gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{title}</span>
                    {at !== undefined && (
                      <time className="ml-auto shrink-0" title={formatTime(at)}>
                        {formatAge(at)}
                      </time>
                    )}
                  </div>
                  <div className="line-clamp-2 wrap-anywhere">
                    {drafts ? text : <MarkdownPreview text={text} emojis={emojis} />}
                  </div>
                </div>
              </CommandItem>
              {!selection && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="absolute top-1/2 right-1 -translate-y-1/2"
                  aria-label={removeLabel}
                  disabled={disabled}
                  onClick={() => void remove([id])}
                >
                  <Remove />
                </Button>
              )}
            </div>
          );
        })}
        <div role="status" className="text-muted-foreground text-center text-sm">
          {loading && <p className="p-3">Loading {label}…</p>}
          {status === "failed" && <p className="p-3">Could not load {label}.</p>}
          {!loading && status === "loaded" && !rows.length && offset === undefined && (
            <p className="p-3">{term ? "No matches." : `No ${label}.`}</p>
          )}
        </div>
        {offset !== undefined && !loading && (
          <Button variant="ghost" size="xs" className="w-full" onClick={loadMore}>
            {status === "failed" ? "Retry" : "More saved messages"}
          </Button>
        )}
      </CommandList>
    </div>
  );
}
