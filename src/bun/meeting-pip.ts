import { dlopen } from "bun:ffi";
import { dirname, join } from "node:path";
import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";

import type { PipRPC } from "@shared/rpc";
import { meetingPreviewSize } from "@domain/meeting";

export function meetingPip(main: BrowserWindow, visibility: (visible: boolean) => void) {
  const panel =
    process.platform === "darwin"
      ? dlopen(join(dirname(process.execPath), "../Frameworks/HorsePip.dylib"), {
          setPipVisible: { args: ["ptr", "bool"], returns: "void" },
        }).symbols
      : undefined;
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
        if (visible && pip?.ptr) panel?.setPipVisible(pip.ptr, false);
        pip = undefined;
        setVisible(false);
      });
    }
    if (panel && pip?.ptr) panel.setPipVisible(pip.ptr, show);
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
