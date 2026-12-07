import "./index.css";

import { Electroview } from "electrobun/view";
import { createRoot } from "react-dom/client";

import type { HorseRPC } from "@shared/rpc";
import { App } from "./App";
import type { Update } from "./backend";

const listeners = new Set<(update: Update) => void>();
const notify = (update: Update) => listeners.forEach((listener) => listener(update));

const rpc = Electroview.defineRPC<HorseRPC>({
  handlers: {
    requests: {},
    messages: {
      thread: (thread) => notify({ type: "thread", thread }),
      message: ({ threadId, message }) => notify({ type: "message", threadId, message }),
    },
  },
  // Agent asks run for minutes; the 1s default would fail them.
  maxRequestTime: Infinity,
});

new Electroview({ rpc });

createRoot(document.getElementById("root")!).render(
  <App
    backend={{
      settings: () => rpc.request.settings(),
      setPreferences: (preferences) => rpc.request.setPreferences(preferences),
      connect: (connection) => rpc.request.connect(connection),
      threads: (params) => rpc.request.threads(params),
      place: (params) => rpc.request.place(params),
      read: (params) => rpc.request.read(params),
      me: () => rpc.request.me(),
      setStatus: (p) => rpc.request.setStatus(p),
      clearCustomStatus: () => rpc.request.clearCustomStatus(),
      logout: () => rpc.request.logout(),
      spaces: (change) => rpc.request.spaces(change),
      counts: () => rpc.request.counts(),
      channels: () => rpc.request.channels(),
      people: () => rpc.request.people(),
      posts: (params) => rpc.request.posts(params),
      messages: (params) => rpc.request.messages(params),
      asks: () => rpc.request.asks(),
      reply: (params) => rpc.request.reply(params),
      ask: (question) => rpc.request.ask(question),
      users: (term, id) => rpc.request.users({ term, id }),
      user: (username) => rpc.request.user({ username }),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }}
  />,
);
