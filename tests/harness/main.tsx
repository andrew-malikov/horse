import "@view/index.css";

import { createRoot } from "react-dom/client";

import { App } from "@view/App";

import type { Backend } from "@view/backend";

type Host = Omit<Backend, "subscribe">;

// Playwright exposes the mock host through `page.exposeFunction`, one `horse<Name>` per call.
declare global {
  interface Window {
    horseSettings: Host["settings"];
    horseSetPreferences: Host["setPreferences"];
    horseConnect: Host["connect"];
    horseThreads: Host["threads"];
    horsePlace: Host["place"];
    horseRead: Host["read"];
    horseCounts: Host["counts"];
    horseChannels: Host["channels"];
    horseMessages: Host["messages"];
    horseAsks: Host["asks"];
    horseReply: Host["reply"];
    horseAsk: Host["ask"];
  }
}

createRoot(document.getElementById("root")!).render(
  <App
    backend={{
      settings: () => window.horseSettings(),
      setPreferences: (preferences) => window.horseSetPreferences(preferences),
      connect: (connection) => window.horseConnect(connection),
      threads: (p) => window.horseThreads(p),
      place: (p) => window.horsePlace(p),
      read: (p) => window.horseRead(p),
      counts: () => window.horseCounts(),
      channels: () => window.horseChannels(),
      messages: (p) => window.horseMessages(p),
      asks: () => window.horseAsks(),
      reply: (p) => window.horseReply(p),
      ask: (q) => window.horseAsk(q),
      // shortcut: the mock server never changes threads on its own.
      subscribe: () => () => {},
    }}
  />,
);
