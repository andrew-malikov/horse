import { createContext, useContext, useLayoutEffect, useState } from "react";
import { hasProvider, type Settings, type ModelChoice } from "@domain/settings";
import type { Ask } from "@domain/thread";
import { AppActor } from "@view/app-machine";

type Tab = { id: string; config: ModelChoice; draft: string };
export type Tabs = { active: string; tabs: Tab[] };
// Owned by the account workspace. Unmounting a virtualized pane must not discard drafts.
export const ChatDrafts = createContext<Map<string, Tabs> | null>(null);
export const ProviderSettings = createContext<() => void>(() => {});

function preferredProvider(settings: Settings) {
  const preferred = settings.chatDefaults?.provider ?? "codex";
  const other = preferred === "codex" ? "claude" : "codex";
  return !hasProvider(settings, preferred) && hasProvider(settings, other) ? other : preferred;
}

export function chatDefaults(settings: Settings, { provider, model, effort }: ModelChoice) {
  const choices = { ...settings.chatDefaults?.choices, [provider]: { model, effort } };
  return { provider, choices };
}

export function defaults(settings: Settings, provider = preferredProvider(settings)): ModelChoice {
  const saved = settings.chatDefaults?.choices[provider];
  return {
    provider,
    model: saved?.model ?? "",
    effort: saved?.effort ?? "",
  };
}
function newTab(config: ModelChoice): Tab {
  return { id: crypto.randomUUID(), config, draft: "" };
}

export function restoreChats(threadId: string, asks: Record<string, readonly Ask[]>): Tab[] {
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
    if (!tabs.length) tabs.push(newTab(defaults(settings)));
    return { tabs, active: tabs.at(-1)!.id };
  });
  useLayoutEffect(() => {
    saved.set(threadId, state);
  }, [saved, threadId, state]);
  const tab = state.tabs.find((t) => t.id === state.active)!;
  const current = !asks[tab.id] && !tab.draft ? { ...tab, config: defaults(settings) } : tab;
  function patch(change: Partial<Tab>) {
    if (change.config) {
      send({
        type: "preferences",
        preferences: { chatDefaults: chatDefaults(settings, change.config) },
      });
    }
    set((s) => ({
      ...s,
      tabs: s.tabs.map((t) => (t.id === current.id ? { ...current, ...change } : t)),
    }));
  }
  function add() {
    const blank = state.tabs.find((t) => !asks[t.id] && !t.draft);
    const next = blank ?? newTab(defaults(settings));
    set({ tabs: blank ? state.tabs : [...state.tabs, next], active: next.id });
  }
  function ask(text?: string) {
    const question = text ?? current.draft;
    if (!question.trim()) return;
    send({
      type: "ask",
      messageId: current.id,
      text: question,
      chat: { ...current.config, threadId },
    });
    patch({ draft: text === undefined ? "" : current.draft });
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
