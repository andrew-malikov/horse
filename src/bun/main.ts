import * as ApplicationMenu from "electrobun/main/app-menu";
import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";
import { quit } from "electrobun/main/utils";

import type { HorseRPC } from "@shared/rpc";
import { doublePress } from "./double-press";
import { mockBackend } from "./mock";

const backend = mockBackend();

const rpc = BrowserView.defineRPC<HorseRPC>({
  handlers: {
    requests: { threads: backend.threads, reply: backend.reply, ask: backend.ask },
    messages: {},
  },
});

new BrowserWindow({
  title: "Horse",
  url: "views://mainview/index.html",
  rpc,
  frame: { width: 1200, height: 800 },
  titleBarStyle: "hiddenInset",
  trafficLightOffset: { x: 4, y: 4 },
});

const quitPressed = doublePress(1000);
ApplicationMenu.setApplicationMenu([
  { submenu: [{ label: "Quit Horse", action: "quit", accelerator: "q" }] },
]);
ApplicationMenu.on("application-menu-clicked", (event) => {
  const { action } = (event as { data: { action: string } }).data;
  if (action === "quit" && quitPressed()) quit();
});
