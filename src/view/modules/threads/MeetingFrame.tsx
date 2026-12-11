import { useEffectEvent, useLayoutEffect, useRef } from "react";

export type MeetingOptions = {
  audioMuted: boolean;
  videoMuted: boolean;
  devices: {
    audioInput?: string;
    audioOutput?: string;
    videoInput?: string;
  };
};

export function meetingFrameUrl(
  roomUrl: string,
  attempt: number,
  options: MeetingOptions,
  displayName?: string,
) {
  const url = new URL(roomUrl);
  const params = {
    jitsi_meet_external_api_id: attempt,
    "config.prejoinConfig.enabled": false,
    "config.startWithAudioMuted": options.audioMuted,
    "config.startWithVideoMuted": options.videoMuted,
    "devices.audioInput": options.devices.audioInput,
    "devices.audioOutput": options.devices.audioOutput,
    "devices.videoInput": options.devices.videoInput,
    "userInfo.displayName": displayName,
  };
  url.hash = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(JSON.stringify(value))}`)
    .join("&");
  return url.href;
}

export type MeetingEvent = {
  name: string;
  id?: unknown;
  displayName?: unknown;
  displayname?: unknown;
  error?: { isFatal?: unknown; recoverable?: unknown; type?: unknown };
  quality?: unknown;
  latencyMs?: unknown;
  packetLossPercent?: unknown;
  downloadKbps?: unknown;
  uploadKbps?: unknown;
};

export function MeetingFrame({
  src,
  attempt,
  onEvent,
}: {
  src: string;
  attempt: number;
  onEvent: (event: MeetingEvent) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const notify = useEffectEvent(onEvent);
  const origin = new URL(src).origin;

  useLayoutEffect(() => {
    const scope = `jitsi_meet_external_api_${attempt}`;
    const timeout = setTimeout(() => notify({ name: "load-timeout" }), 25_000);
    const receive = (event: MessageEvent) => {
      const child = frame.current?.contentWindow;
      if (
        !child ||
        event.source !== child ||
        event.origin !== origin ||
        typeof event.data !== "string"
      )
        return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message?.postis !== true || message.scope !== scope) return;
      // Acknowledge Jitsi's iframe handshake so it can flush its queued events.
      if (message.method === "__ready__" && typeof message.params === "string") {
        child.postMessage(event.data, origin);
      } else if (message.method === "message" && message.params?.type === "event") {
        const data = message.params.data;
        if (typeof data?.name !== "string") return;
        if (data.name === "ready" || data.name === "video-conference-joined") clearTimeout(timeout);
        notify(data);
      }
    };
    window.addEventListener("message", receive);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
    };
  }, [attempt, origin]);

  return (
    <iframe
      ref={frame}
      title="Meeting video"
      src={src}
      // oxlint-disable-next-line react/iframe-missing-sandbox -- MeetZone is cross-origin and needs its origin for WebRTC permissions.
      sandbox="allow-scripts allow-same-origin allow-forms"
      referrerPolicy="no-referrer"
      allow="autoplay; camera; microphone; display-capture; speaker-selection; fullscreen; clipboard-write"
      className="size-full border-0"
    />
  );
}
