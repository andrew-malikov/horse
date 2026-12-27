import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { AppRef, AppView } from "@shared/agent-app";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { appHost, sandboxUrl, type Action } from "./app-host";

type Props = AppRef & { send?: (message: string) => void };
type Approval = { action: Action; finish: (allow: boolean) => void };

export function AgentApp({ id, chatId, send }: Props) {
  const { openAgentApp, callAgentApp } = useConversationServices();
  const [app, setApp] = useState<AppView>();
  const [approval, ask] = useState<Approval>();
  const [expanded, expand] = useState(false);
  const [fullscreen, allowFullscreen] = useState(false);
  const [height, resize] = useState(320);
  const panel = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    let active = true;
    void openAgentApp?.({ id, chatId })
      .then((view) => {
        if (active) setApp(view);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, chatId, openAgentApp]);

  const perform = useEffectEvent(async (action: Action) => {
    if ("message" in action) {
      if (!send || !(await openAgentApp?.({ id, chatId })) || !frame.current) return;
      send(action.message);
      return {};
    }
    return callAgentApp?.({ id, chatId, ...action });
  });
  const mode = () => (document.fullscreenElement === panel.current ? "fullscreen" : "inline");
  async function display(next: "inline" | "fullscreen") {
    if (next !== mode()) {
      if (next === "inline") await document.exitFullscreen().catch(() => {});
      else await panel.current?.requestFullscreen().catch(() => {});
    }
    return mode();
  }
  const changeMode = useEffectEvent(display);
  useLayoutEffect(() => {
    if (!app) return;
    const element = panel.current!;
    const iframe = frame.current!;
    let cancel: (() => void) | undefined;
    const host = appHost(app, {
      post: (data) => iframe.contentWindow?.postMessage(data, "*"),
      mode: () => (document.fullscreenElement === element ? "fullscreen" : "inline"),
      display: changeMode,
      resize,
      allowFullscreen,
      act: async (action) => {
        const allowed = await new Promise<boolean>((resolve) => {
          cancel = () => resolve(false);
          ask({ action, finish: resolve });
        });
        cancel = undefined;
        ask(undefined);
        if (allowed && iframe.isConnected) return perform(action);
      },
    });
    function receive(event: MessageEvent) {
      if (event.source === iframe.contentWindow && event.origin === "null")
        void host.receive(event.data);
    }
    function changed() {
      expand(document.fullscreenElement === element);
      host.changed();
    }
    window.addEventListener("message", receive);
    element.addEventListener("fullscreenchange", changed);
    return () => {
      cancel?.();
      host.close();
      window.removeEventListener("message", receive);
      element.removeEventListener("fullscreenchange", changed);
    };
  }, [app]);
  if (!app) return null;
  const action = approval?.action;
  return (
    <section
      ref={panel}
      className="my-2 flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card text-xs [&:fullscreen]:rounded-none"
    >
      <header className="flex items-center justify-between gap-2 px-3 py-1.5">
        <b className="min-w-0 [overflow-wrap:anywhere]">
          {app.server} · {app.tool}
        </b>
        {fullscreen && (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={expanded ? "Exit full screen" : "Full screen"}
            onClick={() => void display(expanded ? "inline" : "fullscreen")}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </Button>
        )}
      </header>
      {approval && action && (
        <div role="alert" className="space-y-2 border-t bg-secondary p-3 [overflow-wrap:anywhere]">
          <strong>
            {"message" in action
              ? `Send this message from ${app.server} to your private chat as you?`
              : `Run ${action.name} on ${app.server} and share the result with this app?`}
          </strong>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap">
            {"message" in action ? action.message : JSON.stringify(action.arguments, null, 2)}
          </pre>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => approval.finish(false)}>
              Decline
            </Button>
            <Button
              size="sm"
              disabled={"message" in action && !send}
              onClick={() => approval.finish(true)}
            >
              Allow once
            </Button>
          </div>
        </div>
      )}
      <iframe
        ref={frame}
        title={app.tool}
        style={{ height: expanded ? undefined : height }}
        className="min-h-0 w-full flex-auto border-t bg-white scheme-light"
        src={sandboxUrl}
        // oxlint-disable-next-line react/iframe-missing-sandbox -- Only the trusted data: proxy gets these flags. The app has its own opaque child.
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'"
      />
    </section>
  );
}
