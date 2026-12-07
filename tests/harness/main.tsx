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
    horseMe: Host["me"];
    horseSetStatus: Host["setStatus"];
    horseClearCustomStatus: Host["clearCustomStatus"];
    horseLogout: Host["logout"];
    horseSpaces: Host["spaces"];
    horseCounts: Host["counts"];
    horseChannels: Host["channels"];
    horsePeople: Host["people"];
    horsePosts: Host["posts"];
    horseMessages: Host["messages"];
    horseAsks: Host["asks"];
    horseReply: Host["reply"];
    horseAsk: Host["ask"];
    horseUsers: Host["users"];
    horseUser: Host["user"];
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
      me: () => window.horseMe(),
      setStatus: (p) => window.horseSetStatus(p),
      clearCustomStatus: () => window.horseClearCustomStatus(),
      logout: () => window.horseLogout(),
      spaces: (change) => window.horseSpaces(change),
      counts: () => window.horseCounts(),
      channels: () => window.horseChannels(),
      people: () => window.horsePeople(),
      posts: (p) => window.horsePosts(p),
      messages: (p) => window.horseMessages(p),
      asks: () => window.horseAsks(),
      reply: (p) => window.horseReply(p),
      ask: (q) => window.horseAsk(q),
      users: (term, id) => window.horseUsers(term, id),
      user: (username) => window.horseUser(username),
      // shortcut: the mock server never changes threads on its own.
      subscribe: () => () => {},
    }}
  />,
);
