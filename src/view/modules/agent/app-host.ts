import { renderSandbox, sandboxHead } from "@shared/sandbox";
import type { AppView } from "@shared/agent-app";

// A data URL gives even the trusted relay a unique opaque origin. Its policy
// also governs the inner frame's navigation, including attempts to replace it.
export const sandboxUrl =
  "data:text/html;charset=utf-8," +
  encodeURIComponent(`<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' data: blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'; frame-src 'none'">
<style>*{border:0;margin:0}iframe{width:100%;height:100vh;display:block}</style>
<body><script>
let frame;
addEventListener("message", ({ source, origin, data }) => {
  if (data?.jsonrpc !== "2.0") return;
  if (source === parent && !frame && data.method === "ui/notifications/sandbox-resource-ready") {
    frame = document.createElement("iframe");
    frame.sandbox = "allow-scripts";
    frame.title = "App content";
    frame.referrerPolicy = "no-referrer";
    const html = JSON.stringify(data.params.html).replaceAll("<", "\\\\u003c");
    frame.srcdoc = ${JSON.stringify("<!doctype html>" + sandboxHead + "<script>" + renderSandbox)} + "(" + html + ");<\\/script>";
    let loaded = false;
    frame.onload = () => { if (loaded) frame.remove(); loaded = true };
    document.body.append(frame);
  } else if (frame?.isConnected && !String(data.method).startsWith("ui/notifications/sandbox-")) {
    if (source === frame.contentWindow && origin === "null") parent.postMessage(data, "*");
    if (source === parent) frame.contentWindow.postMessage(data, "*");
  }
});
parent.postMessage({jsonrpc:"2.0",method:"ui/notifications/sandbox-proxy-ready",params:{}}, "*");
</script>`);

export type Action = { message: string } | { name: string; arguments: Record<string, unknown> };
type Mode = "inline" | "fullscreen";
type Host = {
  post: (message: unknown) => void;
  resize: (height: number) => void;
  mode: () => Mode;
  display: (mode: Mode) => Promise<Mode>;
  allowFullscreen: (available: boolean) => void;
  act: (action: Action) => Promise<unknown>;
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

type Params = Record<string, unknown>;

function parseAction(
  method: "tools/call" | "ui/message",
  params: Params,
  tools: string[],
): Action | string {
  if (method === "tools/call") {
    const args = params.arguments ?? {};
    if (typeof params.name !== "string" || !tools.includes(params.name) || !record(args))
      return "Tool unavailable";
    return { name: params.name, arguments: args };
  }
  const blocks = Array.isArray(params.content) ? params.content : [params.content];
  if (
    params.role !== "user" ||
    !blocks.every((b) => record(b) && b.type === "text" && typeof b.text === "string")
  )
    return "Only user text is supported";
  const message = blocks
    .map((b) => b.text)
    .join("\n")
    .trim();
  return message ? { message } : "Empty message";
}

export function appHost(app: AppView, host: Host) {
  let phase: "sandbox" | "loading" | "initializing" | "ready" | "closed" = "sandbox";
  let fullscreen = false;
  let busy = false;
  function notify(method: string, params: unknown) {
    host.post({ jsonrpc: "2.0", method, params });
  }
  const context = () => ({
    displayMode: host.mode(),
    availableDisplayModes: fullscreen ? ["inline", "fullscreen"] : ["inline"],
    theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
    platform: "desktop",
  });
  function notification(method: string, params: Params) {
    if (phase === "sandbox" && method === "ui/notifications/sandbox-proxy-ready") {
      phase = "loading";
      notify("ui/notifications/sandbox-resource-ready", {
        html: app.html,
        csp: {},
        permissions: {},
      });
    } else if (phase === "initializing" && method === "ui/notifications/initialized") {
      phase = "ready";
      notify("ui/notifications/tool-input", { arguments: app.input });
      notify("ui/notifications/tool-result", app.result);
    } else if (phase === "ready" && method === "ui/notifications/size-changed") {
      const { height } = params;
      if (typeof height === "number" && Number.isFinite(height))
        host.resize(Math.max(80, Math.min(1600, Math.ceil(height))));
    }
  }

  function initialize(params: Params) {
    phase = "initializing";
    const modes = record(params.appCapabilities)
      ? params.appCapabilities.availableDisplayModes
      : undefined;
    fullscreen = modes === undefined || (Array.isArray(modes) && modes.includes("fullscreen"));
    host.allowFullscreen(fullscreen);
    return {
      protocolVersion: "2026-01-26",
      hostInfo: { name: "Horse", version: "0.0.0" },
      hostCapabilities: {
        sandbox: { permissions: {}, csp: {} },
        message: { text: {} },
        ...(app.tools.length && { serverTools: {} }),
      },
      hostContext: context(),
    };
  }

  async function request(id: string | number, method: string, params: Params) {
    const reply = (result: unknown) => host.post({ jsonrpc: "2.0", id, result });
    const error = (code: number, message: string) =>
      host.post({ jsonrpc: "2.0", id, error: { code, message } });
    if (phase === "loading" && method === "ui/initialize") return reply(initialize(params));
    if (phase !== "ready") return;
    if (method === "ping") return reply({});
    if (method === "ui/request-display-mode") {
      const mode = params.mode;
      const allowed = mode === "inline" || (mode === "fullscreen" && fullscreen);
      return reply({ mode: allowed ? await host.display(mode) : host.mode() });
    }
    if (method !== "tools/call" && method !== "ui/message")
      return error(-32601, "Unsupported method");
    if (busy) return error(-32000, "Another request is in progress");
    const action = parseAction(method, params, app.tools);
    if (typeof action === "string") return error(-32602, action);
    busy = true;
    try {
      const json = JSON.stringify(action);
      if (json.length > 64000) return error(-32602, "Request too large");
      const result = await host.act(JSON.parse(json));
      if (result === undefined) return error(-32000, "Request declined or unavailable");
      reply(result);
    } catch {
      error(-32000, "Request failed");
    } finally {
      busy = false;
    }
  }

  return {
    async receive(data: unknown) {
      if (!record(data) || data.jsonrpc !== "2.0" || typeof data.method !== "string") return;
      const { id, method } = data;
      const params = record(data.params) ? data.params : {};
      if (id === undefined || phase === "sandbox") return notification(method, params);
      if (typeof id === "string" || typeof id === "number") return request(id, method, params);
    },
    changed() {
      if (phase === "ready") notify("ui/notifications/host-context-changed", context());
    },
    close() {
      if (phase === "ready")
        host.post({
          jsonrpc: "2.0",
          id: "close",
          method: "ui/resource-teardown",
          params: { reason: "Closed" },
        });
      phase = "closed";
    },
  };
}
