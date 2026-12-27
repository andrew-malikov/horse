import { createContext, useContext, useLayoutEffect, useState } from "react";
import type { Settings } from "@domain/settings";
import type { Ask, ThreadChat } from "@domain/thread";
import { AppActor } from "@view/app-machine";

type Tab = { id: string; config: ThreadChat; draft: string };
export type Tabs = { active: string; tabs: Tab[] };
// Owned by the account workspace. Unmounting a virtualized pane must not discard drafts.
export const ChatDrafts = createContext<Map<string, Tabs> | null>(null);
export const ProviderSettings = createContext<() => void>(() => {});

function preferredProvider(settings: Settings) {
  const preferred = settings.chatDefaults?.provider ?? settings.aiProvider ?? "codex";
  const other = preferred === "codex" ? "claude" : "codex";
  return !settings.adapters?.[preferred] && settings.adapters?.[other] ? other : preferred;
}

export function defaults(
  settings: Settings,
  threadId: string,
  provider = preferredProvider(settings),
): ThreadChat {
  const saved = settings.chatDefaults?.choices[provider];
  return {
    threadId,
    provider,
    model: saved?.model ?? settings.aiModels?.[provider] ?? "",
    effort: saved?.effort ?? settings.aiEfforts?.[provider] ?? "",
  };
}
function newTab(config: ThreadChat): Tab {
  return { id: crypto.randomUUID(), config, draft: "" };
}

export function restoreChats(threadId: string, asks: Record<string, readonly Ask[]>) {
  return Object.entries(asks).flatMap(([id, turns]) => {
    const config = turns.at(-1)?.chat;
    return config?.threadId === threadId ? [{ id, config, draft: "" }] : [];
  });
}

export function useChats(threadId: string) {
  const { send } = AppActor.useActorRef();
  const saved = useContext(ChatDrafts)!;
  const asks = AppActor.useSelector((s) => s.context.asks);
  const settings = AppActor.useSelector((s) => s.context.settings);
  const [state, set] = useState<Tabs>(() => {
    const previous = saved.get(threadId);
    if (previous) return previous;
    const tabs = restoreChats(threadId, asks);
    if (!tabs.length) tabs.push(newTab(defaults(settings, threadId)));
    return { tabs, active: tabs.at(-1)!.id };
  });
  useLayoutEffect(() => {
    saved.set(threadId, state);
  }, [saved, threadId, state]);
  const current = state.tabs.find((t) => t.id === state.active)!;
  function patch(change: Partial<Tab>) {
    if (change.config) {
      const { provider, model, effort } = change.config;
      const choices = { ...settings.chatDefaults?.choices, [provider]: { model, effort } };
      send({ type: "preferences", preferences: { chatDefaults: { provider, choices } } });
    }
    set((s) => ({
      ...s,
      tabs: s.tabs.map((t) => (t.id === current.id ? { ...t, ...change } : t)),
    }));
  }
  function add() {
    const blank = state.tabs.find((t) => !asks[t.id] && !t.draft);
    const next = blank ?? newTab(defaults(settings, threadId));
    set({ tabs: blank ? state.tabs : [...state.tabs, next], active: next.id });
  }
  function ask(text?: string) {
    const question = text ?? current.draft;
    if (!question.trim()) return;
    send({ type: "ask", messageId: current.id, text: question, chat: current.config });
    if (text === undefined) patch({ draft: "" });
  }
  return {
    settings,
    asks,
    current,
    turns: asks[current.id] ?? [],
    tabs: state.tabs,
    add,
    patch,
    ask,
    select: (active: string) => set((s) => ({ ...s, active })),
  };
}
