import type { Reply, DraftRequest, DraftSummary, SavedDraft } from "@domain/thread";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppActor } from "@view/app-machine";
import { type Backend, useConversationServices } from "@view/backend";

type Draft = SavedDraft & {
  pendingFileReads: number;
  fileError?: string;
  scheduledAt?: number;
  priority?: Reply["priority"];
  revision: number;
};
export const emptyDraft: Draft = { files: [], pendingFileReads: 0, revision: 0 };
export type UpdateDraft = (change: (current: Draft) => Draft) => void;

// Order writes and reads even if the composer unmounts before a save comes back.
// A remounted composer must also wait for files still being read before loading the saved draft.
const fileReads = new Map<string, Promise<void>>();
// Keep an unsaved snapshot on failure, including a failed clear after a successful send.
const draftWrites = new WeakMap<Backend["draft"], Map<string, Promise<SavedDraft | undefined>>>();
const saveError = "Couldn’t save this draft.";

export function useDraftOwner() {
  return AppActor.useSelector(({ context: { settings, me } }) =>
    me
      ? JSON.stringify([
          URL.parse(settings.server)?.origin ?? settings.server,
          me.id ?? me.username,
        ])
      : "",
  );
}

type Node = { text?: string; type: string; children?: Node[] };
export function draftText({ state, filenames }: DraftSummary) {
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

const discarded = new EventTarget();
const draftChanges = new Set<(owner: string, id: string, draft: SavedDraft) => void>();

export function useDraftPreviews() {
  const owner = useDraftOwner();
  const backend = useConversationServices();
  const [previews, setPreviews] = useState<{ owner: string; texts: Map<string, string> }>();
  useEffect(() => {
    const texts = new Map<string, string>();
    if (!owner) return;
    // A composer can change or discard a draft while the initial read is in flight.
    const change = (account: string, id: string, draft: SavedDraft) => {
      if (account !== owner) return;
      const text = draftText({
        id,
        state: draft.state ?? null,
        filenames: draft.files.map((f) => f.name),
      }).trim();
      if (texts.get(id) === text) return;
      texts.set(id, text);
      setPreviews({ owner, texts: new Map(texts) });
    };
    draftChanges.add(change);
    void listDrafts(backend, owner)
      .then((rows) => {
        if (!draftChanges.has(change)) return;
        for (const row of rows) if (!texts.has(row.id)) texts.set(row.id, draftText(row).trim());
        setPreviews({ owner, texts: new Map(texts) });
      })
      .catch(() => {});
    return () => {
      draftChanges.delete(change);
    };
  }, [backend, owner]);
  return previews?.owner === owner ? previews.texts : new Map<string, string>();
}

export async function listDrafts(backend: Pick<Backend, "draft" | "listDrafts">, owner: string) {
  await Promise.all(fileReads.values());
  const writes = draftWrites.get(backend.draft);
  const pending = await Promise.all(
    Array.from(writes ?? [], async ([key, write]) => [key, await write] as const),
  );
  const rows = await backend.listDrafts(owner);
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const [key, unsaved] of pending) {
    const [account, id] = JSON.parse(key);
    if (account !== owner) continue;
    if (!unsaved) continue;
    if (!unsaved.state && !unsaved.files.length) byId.delete(id);
    else
      byId.set(id, {
        id,
        state: unsaved.state ?? null,
        filenames: unsaved.files.map((file) => file.name),
      });
  }
  return [...byId.values()];
}

export async function discardDraft(accessDraft: Backend["draft"], owner: string, id: string) {
  const key = JSON.stringify([owner, id]);
  await fileReads.get(key);
  const writes = draftWrites.get(accessDraft);
  await writes?.get(key);
  await accessDraft({ owner, id, patch: { state: null, files: [] } });
  writes?.delete(key);
  discarded.dispatchEvent(new Event(key));
  for (const change of draftChanges) change(owner, id, emptyDraft);
}

export function useDraft(id: string) {
  const { draft: accessDraft } = useConversationServices();
  const failure = AppActor.useSelector((s) => s.context.replyErrors[id]);
  const sending = AppActor.useSelector(({ context: { pending } }) =>
    pending?.reply.threadId === id ? pending.reply : undefined,
  );
  const owner = useDraftOwner();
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

  // This is a receipt, not a live record of the schedule.
  const receipt = current?.scheduledAt;
  useEffect(() => {
    if (receipt === undefined) return;
    const timer = setTimeout(() => {
      const draft = draftCache.current.get(key);
      if (draft?.scheduledAt === receipt) putDraft(key, { ...draft, scheduledAt: undefined });
    }, 5000);
    return () => clearTimeout(timer);
  }, [key, receipt, putDraft]);

  useEffect(() => {
    const clear = () => {
      putDraft(key, { ...emptyDraft, revision: (draftCache.current.get(key)?.revision ?? 0) + 1 });
      setSaveErrors((errors) => ({ ...errors, [key]: "" }));
    };
    discarded.addEventListener(key, clear);
    return () => discarded.removeEventListener(key, clear);
  }, [key, putDraft]);

  useEffect(() => {
    // A composer reopened during a send waits for that send's draft update before restoring.
    if (!owner || sending || loadError === key || draftCache.current.has(key)) return;
    let active = true;

    void (async () => {
      await fileReads.get(key);
      const unsaved = await draftWrites.get(accessDraft)?.get(key);
      const saved = unsaved ?? (await accessDraft({ owner, id }));
      if (!active || draftCache.current.has(key)) return;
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
      for (const change of draftChanges) change(owner, id, snapshot);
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
    return { sending, loadFailed: loadError === key, retryLoad: () => setLoadError("") };
  return {
    key,
    reply: {
      draft: current,
      failure,
      sending,
      updateDraft,
      saveError: saveErrors[key],
      retrySave: () => persist({ state: current.state ?? null, files: current.files }, current),
      attachFiles: (picked: File[]) => attachFiles(key, updateDraft, picked),
    },
  };
}

export type ReplyDraft = NonNullable<ReturnType<typeof useDraft>["reply"]>;

async function attachFiles(key: string, updateDraft: UpdateDraft, picked: File[]) {
  if (!picked.length) return;
  updateDraft((current) => ({
    ...current,
    pendingFileReads: current.pendingFileReads + 1,
    fileError: undefined,
  }));
  const readFiles = async () => {
    try {
      const read = await Promise.all(
        picked.map(async (file) => ({ name: file.name, data: await dataUri(file) })),
      );
      updateDraft((current) => ({
        ...current,
        pendingFileReads: current.pendingFileReads - 1,
        files: [...current.files, ...read],
      }));
    } catch {
      updateDraft((current) => ({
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
}

/** A file's contents as a data URI, which crosses to the host as text. */
const dataUri = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reader.onabort = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
