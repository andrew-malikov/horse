import "@view/index.css";

import { createRoot } from "react-dom/client";

import { App } from "@view/App";

import type { Backend } from "@view/backend";

// Playwright exposes the mock host through `page.exposeFunction`.
declare global {
  interface Window {
    horseThreads: Backend["threads"];
    horseReply: Backend["reply"];
    horseAsk: Backend["ask"];
  }
}

createRoot(document.getElementById("root")!).render(
  <App
    backend={{
      threads: () => window.horseThreads(),
      reply: (p) => window.horseReply(p),
      ask: (q) => window.horseAsk(q),
    }}
  />,
);
