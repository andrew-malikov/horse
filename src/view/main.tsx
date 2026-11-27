import "./index.css";

import { Electroview } from "electrobun/view";
import { createRoot } from "react-dom/client";

import type { HorseRPC } from "@shared/rpc";
import { App } from "./App";

const rpc = Electroview.defineRPC<HorseRPC>({
  handlers: { requests: {}, messages: {} },
  // Agent asks run for minutes; the 1s default would fail them.
  maxRequestTime: Infinity,
});

new Electroview({ rpc });

createRoot(document.getElementById("root")!).render(
  <App
    backend={{
      threads: () => rpc.request.threads(),
      reply: (params) => rpc.request.reply(params),
      ask: (question) => rpc.request.ask(question),
    }}
  />,
);
