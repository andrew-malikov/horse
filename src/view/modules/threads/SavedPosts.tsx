import { Bookmark } from "lucide-react";
import { createContext, use, useMemo, useEffect, useState, type ReactNode } from "react";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";

const SavedPosts = createContext<{
  ids?: Set<string>;
  pending: boolean;
  revision: number;
  change: (ids: string[], saved: boolean) => Promise<void>;
} | null>(null);

export function SavedPostsProvider({
  backend,
  account,
  children,
}: {
  backend: Backend;
  account: string | null;
  children: ReactNode;
}) {
  const [ids, setIds] = useState<Set<string>>();
  const [pending, setPending] = useState(false);
  const [revision, refresh] = useState(0);
  const [error, setError] = useState("");
  const [owner, setOwner] = useState(account);
  if (owner !== account) {
    setOwner(account);
    setIds(undefined);
    setError("");
  }
  useEffect(() => {
    if (!account || ids || error) return;
    let current = true;
    void backend.savedIds().then(
      (result) => {
        if (current) setIds(new Set(result));
      },
      () => {
        if (current) setError("Could not load saved messages.");
      },
    );
    return () => {
      current = false;
    };
  }, [account, backend, ids, error]);

  const value = useMemo(
    () => ({
      ids,
      pending,
      revision,
      async change(posts: string[], saved: boolean) {
        if (pending || !ids || !posts.length) return;
        setPending(true);
        setError("");
        try {
          await backend.setSaved({ ids: posts, saved });
          setIds((previous) => {
            if (previous !== ids) return previous;
            const next = new Set(previous);
            for (const id of posts) {
              if (saved) next.add(id);
              else next.delete(id);
            }
            return next;
          });
          refresh((current) => current + 1);
        } catch {
          setError(saved ? "Could not save message." : "Could not remove from Saved.");
          return;
        } finally {
          setPending(false);
        }
      },
    }),
    [backend, ids, pending, revision],
  );
  return (
    <SavedPosts value={value}>
      {children}
      {error && (
        <div
          role="alert"
          className="bg-popover absolute top-10 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg border p-2 text-sm shadow"
        >
          {error}
          <Button variant="ghost" size="xs" onClick={() => setError("")}>
            {ids ? "Dismiss" : "Retry"}
          </Button>
        </div>
      )}
    </SavedPosts>
  );
}

export function useSavedPosts() {
  return use(SavedPosts)!;
}

export function ThreadBookmark({ id }: { id: string }) {
  const { ids, pending, change } = useSavedPosts();
  const saved = ids?.has(id);
  const label = saved ? "Unsave thread" : "Save thread";
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title={label}
      aria-label={label}
      aria-pressed={saved}
      disabled={!ids || pending}
      onClick={() => void change([id], !saved)}
    >
      <Bookmark className={saved ? "fill-current" : undefined} />
    </Button>
  );
}
