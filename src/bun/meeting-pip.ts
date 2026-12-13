import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";

import type { PipRPC } from "@shared/rpc";
import { meetingPreviewSize } from "@domain/meeting";

export function meetingPip(main: BrowserWindow, visibility: (visible: boolean) => void) {
  let pip: BrowserWindow | undefined;
  let focused = true;
  let enabled = false;
  let visible = false;

  const sync = () => {
    const show = enabled && !focused;
    if (visible === show) return;
    visible = show;
    if (show) {
      if (!pip) {
        const frame = main.getFrame();
        const size = {
          width: Math.max(240, Math.min(meetingPreviewSize.width, frame.width)),
          height: Math.max(135, Math.min(meetingPreviewSize.height, frame.height)),
        };
        pip = new BrowserWindow({
          title: "Horse meeting",
          rpc: BrowserView.defineRPC<PipRPC>({
            handlers: { requests: {}, messages: { dismiss: () => pip?.close() } },
          }),
          url: "views://mainview/index.html#pip",
          frame: {
            x: frame.x + Math.max(0, frame.width - size.width - 24),
            y: frame.y + Math.max(0, frame.height - size.height - 24),
            ...size,
          },
          styleMask: { Resizable: false },
          titleBarStyle: "hidden",
          transparent: true,
          hidden: true,
          activate: false,
        });
        pip.setAlwaysOnTop(true);
        pip.setVisibleOnAllWorkspaces(true);
        pip.on("close", () => {
          pip = undefined;
          if (visible) visibility(false);
          visible = false;
        });
      }
      pip.showInactive();
    } else pip?.hide();
    visibility(show);
  };

  main.on("focus", () => {
    focused = true;
    sync();
  });
  main.on("blur", () => {
    focused = false;
    sync();
  });
  main.on("close", () => {
    visible = false;
    pip?.close();
  });
  return (active: boolean) => {
    enabled = active;
    sync();
  };
}
