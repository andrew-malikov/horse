import { CString, dlopen, JSCallback, type Pointer } from "bun:ffi";
import { dirname, join } from "node:path";
import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";

import type { PipRPC } from "@shared/rpc";
import { meetingPreviewSize } from "@domain/meeting";
import { log } from "../log";

const macWindow =
  process.platform === "darwin"
    ? dlopen(join(dirname(process.execPath), "../Frameworks/HorseWindows.dylib"), {
        videoPoster: { args: ["cstring", "u32", "function"], returns: "void" },
        free: { args: ["ptr"], returns: "void" },
        playVideo: { args: ["ptr", "cstring", "cstring", "ptr", "u32"], returns: "void" },
        startWindowDrag: { args: ["ptr"], returns: "void" },
        configureMainWindow: { args: ["ptr"], returns: "void" },
        setPipVisible: { args: ["ptr", "bool"], returns: "bool" },
      }).symbols
    : undefined;

let nextPoster = 0;
const pending = new Map<number, (image: string | null) => void>();
const posterReady = new JSCallback(
  (id: number, data: Pointer | null) => {
    const image = data ? new CString(data).toString() : null;
    if (data) macWindow!.free(data);
    pending.get(id)?.(image);
    pending.delete(id);
  },
  { args: ["u32", "ptr"], returns: "void", threadsafe: true },
);

export function videoPoster(src: string) {
  if (!macWindow) return null;
  const id = ++nextPoster;
  const { promise, resolve } = Promise.withResolvers<string | null>();
  pending.set(id, resolve);
  macWindow.videoPoster(Buffer.from(src + "\0"), id, posterReady.ptr);
  return promise;
}

export function playVideo(main: BrowserWindow, src: string, name: string, poster: string) {
  if (!main.ptr || !macWindow) throw new Error("Native video unavailable");
  const jpeg = Buffer.from(poster, "base64");
  macWindow.playVideo(
    main.ptr,
    Buffer.from(src + "\0"),
    Buffer.from(name + "\0"),
    jpeg,
    jpeg.length,
  );
}

export function startWindowDrag(main: BrowserWindow) {
  if (main.ptr) macWindow?.startWindowDrag(main.ptr);
}

export function configureWindows(main: BrowserWindow, visibility: (visible: boolean) => void) {
  if (main.ptr) macWindow?.configureMainWindow(main.ptr);
  return meetingPip(main, visibility);
}

function meetingPip(main: BrowserWindow, visibility: (visible: boolean) => void) {
  let pip: BrowserWindow | undefined;
  let focused = true;
  let enabled = false;
  let visible = false;

  function createPip() {
    const frame = main.getFrame();
    const size = {
      width: Math.max(240, Math.min(meetingPreviewSize.width, frame.width)),
      height: Math.max(135, Math.min(meetingPreviewSize.height, frame.height)),
    };
    const window = new BrowserWindow({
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
    window.setAlwaysOnTop(true);
    window.setVisibleOnAllWorkspaces(true);
    window.on("close", () => {
      pip = undefined;
      if (!visible) return;
      if (window.ptr) macWindow?.setPipVisible(window.ptr, false);
      reportVisibility(false);
    });
    return window;
  }

  function display(window: BrowserWindow, show: boolean) {
    if (macWindow && window.ptr) return macWindow.setPipVisible(window.ptr, show);
    if (show) window.showInactive();
    else window.hide();
  }

  function setVisible(show: boolean) {
    if (visible === show) return;
    // A visible window always exists. Closing it reports the transition directly.
    pip ??= createPip();
    reportVisibility(show, display(pip, show));
  }

  function reportVisibility(show: boolean, onScreen?: boolean) {
    visible = show;
    log.info("pip", show ? "Show" : "Hide", { enabled, focused, onScreen });
    visibility(show);
  }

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
    log.info("pip", active ? "Enabled for meeting" : "Disabled for meeting", { focused, visible });
    setVisible(enabled && !focused);
  };
}
