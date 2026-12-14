import { dlopen } from "bun:ffi";
import { dirname, join } from "node:path";
import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";

import type { PipRPC } from "@shared/rpc";
import { meetingPreviewSize } from "@domain/meeting";

const macWindow =
  process.platform === "darwin"
    ? dlopen(join(dirname(process.execPath), "../Frameworks/HorseWindows.dylib"), {
        startWindowDrag: { args: ["ptr"], returns: "void" },
        restrictWindowDrag: { args: ["ptr"], returns: "void" },
        setPipVisible: { args: ["ptr", "bool"], returns: "void" },
      }).symbols
    : undefined;

export function startWindowDrag(main: BrowserWindow) {
  if (main.ptr) macWindow?.startWindowDrag(main.ptr);
}

export function configureWindows(main: BrowserWindow, visibility: (visible: boolean) => void) {
  if (main.ptr) macWindow?.restrictWindowDrag(main.ptr);
  return meetingPip(main, visibility);
}

function meetingPip(main: BrowserWindow, visibility: (visible: boolean) => void) {
  let pip: BrowserWindow | undefined;
  let focused = true;
  let enabled = false;
  let visible = false;

  const setVisible = (show: boolean) => {
    if (visible === show) return;
    visible = show;
    if (show && !pip) {
      const frame = main.getFrame();
      const size = {
        width: Math.max(240, Math.min(meetingPreviewSize.width, frame.width)),
        height: Math.max(135, Math.min(meetingPreviewSize.height, frame.height)),
      };
      pip = new BrowserWindow({
        title: "Horse meeting",
        rpc: BrowserView.defineRPC<PipRPC>({
          handlers: {
            requests: {},
            messages: {
              activateWindow: () => main.activate(),
              dismiss: () => {
                enabled = false;
                setVisible(false);
              },
            },
          },
        }),
        url: "views://mainview/index.html#pip",
        frame: {
          x: frame.x + Math.max(0, frame.width - size.width - 24),
          y: frame.y + Math.max(0, frame.height - size.height - 24),
          ...size,
        },
        styleMask: { Resizable: false },
        titleBarStyle: "hidden",
        // Transparent windows use CEF's 1x offscreen buffer and log every paint on macOS.
        transparent: false,
        hidden: true,
        activate: false,
      });
      pip.setAlwaysOnTop(true);
      pip.setVisibleOnAllWorkspaces(true);
      pip.on("close", () => {
        if (visible && pip?.ptr) macWindow?.setPipVisible(pip.ptr, false);
        pip = undefined;
        setVisible(false);
      });
    }
    if (macWindow && pip?.ptr) macWindow.setPipVisible(pip.ptr, show);
    else if (show) pip?.showInactive();
    else pip?.hide();
    visibility(show);
  };

  main.on("focus", () => {
    focused = true;
    setVisible(false);
  });
  main.on("blur", () => {
    focused = false;
    setVisible(enabled);
  });
  main.on("close", () => {
    setVisible(false);
    pip?.close();
  });
  return (active: boolean) => {
    enabled = active;
    setVisible(enabled && !focused);
  };
}
