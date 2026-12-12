import { BrowserWindow } from "electrobun/main/browser-window";

import { meetingPreviewSize } from "../jitsi/chatzone-meet";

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
        const { x, y, width, height } = main.getFrame();
        pip = new BrowserWindow({
          title: "Horse meeting",
          url: "views://mainview/index.html#pip",
          frame: {
            x: x + Math.max(0, width - meetingPreviewSize.width - 24),
            y: y + Math.max(0, height - meetingPreviewSize.height - 24),
            ...meetingPreviewSize,
          },
          titleBarStyle: "hidden",
          transparent: true,
          styleMask: { Resizable: false },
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
