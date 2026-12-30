import * as ApplicationMenu from "electrobun/main/app-menu";
import { openPath, paths, quit } from "electrobun/main/utils";

import { doublePress } from "@shared/double-press";
import type { MenuCommand } from "@shared/rpc";

const quitItem = { label: "Quit Horse", action: "quit", accelerator: "q" };
const clipboard = [{ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }];
const divider = { type: "divider" } as const;

const macMenu: ApplicationMenu.ApplicationMenuItemConfig[] = [
  {
    submenu: [
      { role: "about", label: "About Horse" },
      divider,
      { label: "Settings…", action: "settings", accelerator: "Cmd+," },
      divider,
      { role: "hide", label: "Hide Horse", accelerator: "Cmd+H" },
      { role: "hideOthers", accelerator: "Cmd+Alt+H" },
      { role: "showAll" },
      divider,
      quitItem,
    ],
  },
  { label: "File", submenu: [{ role: "close", label: "Close Window", accelerator: "Cmd+W" }] },
  {
    label: "Edit",
    submenu: [
      { role: "undo", accelerator: "Cmd+Z" },
      { role: "redo", accelerator: "Cmd+Shift+Z" },
      divider,
      ...clipboard,
      divider,
      { label: "Cut with Control", role: "cut", accelerator: "Control+X" },
      { label: "Copy with Control", role: "copy", accelerator: "Control+C" },
      { label: "Paste with Control", role: "paste", accelerator: "Control+V" },
    ],
  },
  {
    label: "View",
    submenu: [
      { label: "Command Palette…", action: "commands", accelerator: "Cmd+Shift+P" },
      divider,
      { role: "toggleFullScreen", accelerator: "Cmd+Control+F" },
    ],
  },
  {
    label: "Window",
    submenu: [
      { role: "minimize", accelerator: "Cmd+M" },
      { role: "zoom" },
      divider,
      { role: "bringAllToFront" },
    ],
  },
  { label: "Help", submenu: [{ label: "Show Logs in Finder", action: "logs" }] },
];

export function installApplicationMenu(send: (command: MenuCommand) => void) {
  ApplicationMenu.setApplicationMenu(
    process.platform === "darwin"
      ? macMenu
      : [{ submenu: [quitItem] }, { label: "Edit", submenu: clipboard }],
  );
  const quitPressed = doublePress(1000);
  const actions = new Map<string, () => void>([
    [
      "quit",
      () => {
        if (quitPressed()) quit();
      },
    ],
    ["logs", () => openPath(paths.userLogs)],
    ["settings", () => send("settings")],
    ["commands", () => send("commands")],
  ]);
  ApplicationMenu.on("application-menu-clicked", (event) => {
    const { action } = (event as { data: { action: string } }).data;
    actions.get(action)?.();
  });
}
