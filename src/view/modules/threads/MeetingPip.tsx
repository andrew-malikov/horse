import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { MeetingSession } from "./meeting-session";

const channelName = "horse-meeting-pip";
type Preview = {
  attempt: number;
  speaker: string | null;
  name: string;
  audioMuted: boolean;
  audioDisabled: boolean;
  videoMuted: boolean;
  videoDisabled: boolean;
};

// Keep media in the two views. The host only manages window visibility.
export function usePipSource(
  session: MeetingSession | undefined,
  frame: RefObject<HTMLIFrameElement | null>,
  origin: string,
) {
  const activity = session?.activity;
  const participants = session?.participants;
  const attempt = session?.attempt;
  useEffect(() => {
    const child = frame.current?.contentWindow;
    if (!child || !activity || !participants || attempt === undefined) return;
    const channel = new BroadcastChannel(channelName);
    const scope = "jitsi_meet_external_api_" + attempt;
    let previous: Preview | undefined;
    const publish = (force = false) => {
      const { dominantSpeaker, lastSpeaker, audioMuted, audioDisabled, videoMuted, videoDisabled } =
        activity.snapshot();
      // Jitsi chooses a stable speaker. In rooms without that signal, hold the last voice through pauses.
      const selected = [dominantSpeaker, lastSpeaker].find(
        (id) => id === null || (id && participants.has(id)),
      );
      const speaker =
        selected === undefined ? (participants.keys().next().value ?? null) : selected;
      const name = speaker === null ? "You" : (participants.get(speaker) ?? "Guest");
      const state: Preview = {
        attempt,
        speaker,
        name,
        audioMuted,
        audioDisabled,
        videoMuted,
        videoDisabled,
      };
      if (
        !force &&
        previous &&
        previous.speaker === speaker &&
        previous.audioMuted === audioMuted &&
        previous.audioDisabled === audioDisabled &&
        previous.videoMuted === videoMuted &&
        previous.videoDisabled === videoDisabled
      )
        return;
      channel.postMessage({ state });
      if (
        !previous ||
        previous.speaker !== speaker ||
        (speaker === null && previous.videoMuted !== videoMuted)
      )
        child.postMessage(
          {
            scope,
            command: "preview",
            speaker: speaker === null && videoMuted ? undefined : speaker,
          },
          origin,
        );
      previous = state;
    };
    channel.onmessage = ({ data }) => {
      if (data.ready) publish(true);
      if (data.attempt === attempt && (data.device === "audio" || data.device === "video"))
        activity.toggleMedia(data.device);
    };
    const receive = (event: MessageEvent) => {
      if (event.source !== child || event.origin !== origin || event.data?.scope !== scope) return;
      const { bitmap, speaker } = event.data;
      if (!(bitmap instanceof ImageBitmap)) return;
      if (previous?.speaker === speaker) channel.postMessage({ bitmap, speaker, attempt });
      bitmap.close();
    };
    window.addEventListener("message", receive);
    const unsubscribe = activity.subscribe(() => publish());
    publish();
    return () => {
      unsubscribe();
      window.removeEventListener("message", receive);
      child.postMessage({ scope, command: "preview" }, origin);
      channel.postMessage({ state: null });
      channel.close();
    };
  }, [activity, participants, attempt, frame, origin]);
}

export function MeetingPip() {
  const connection = useRef<BroadcastChannel | null>(null);
  const [state, setState] = useState<Preview | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const channel = new BroadcastChannel(channelName);
    connection.current = channel;
    let current: Preview | null = null;
    let timeout: ReturnType<typeof setTimeout>;
    const surface = canvas.current!;
    const clear = () => {
      clearTimeout(timeout);
      surface.hidden = true;
    };
    channel.onmessage = ({ data }) => {
      if ("state" in data) {
        if (
          current?.attempt !== data.state?.attempt ||
          current?.speaker !== data.state?.speaker ||
          (data.state?.speaker === null && data.state.videoMuted)
        )
          clear();
        current = data.state;
        setState(current);
      } else if (data.bitmap instanceof ImageBitmap) {
        const { bitmap, attempt, speaker } = data;
        if (current && current.attempt === attempt && current.speaker === speaker) {
          if (surface.width !== bitmap.width) surface.width = bitmap.width;
          if (surface.height !== bitmap.height) surface.height = bitmap.height;
          surface.getContext("2d")?.drawImage(bitmap, 0, 0);
          surface.hidden = false;
          clearTimeout(timeout);
          timeout = setTimeout(clear, 1200);
        }
        bitmap.close();
      }
    };
    channel.postMessage({ ready: true });
    return () => {
      clear();
      channel.close();
    };
  }, []);
  const initials = state?.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  return (
    <main className="electrobun-webkit-app-region-drag relative grid h-dvh select-none place-items-center overflow-hidden rounded-2xl bg-zinc-950 text-white">
      <span className="mb-6 grid size-20 place-items-center rounded-full bg-indigo-400/20 text-3xl font-semibold text-indigo-200">
        {initials}
      </span>
      <canvas ref={canvas} hidden className="absolute inset-0 size-full bg-zinc-950 object-cover" />
      {state && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/90 to-transparent px-3 pt-6 pb-3">
          <strong className="min-w-0 flex-1 truncate text-sm">{state.name}</strong>
          {(["audio", "video"] as const).map((device) => {
            const audio = device === "audio";
            const muted = audio ? state.audioMuted : state.videoMuted;
            const label = audio
              ? muted
                ? "Unmute microphone"
                : "Mute microphone"
              : muted
                ? "Turn on camera"
                : "Turn off camera";
            const Icon = audio ? (muted ? MicOff : Mic) : muted ? VideoOff : Video;
            return (
              <button
                key={device}
                type="button"
                aria-label={label}
                title={label}
                className="electrobun-webkit-app-region-no-drag grid size-10 place-items-center rounded-full bg-white/20 hover:bg-white/35 disabled:opacity-50"
                disabled={audio ? state.audioDisabled : state.videoDisabled}
                onClick={() => connection.current?.postMessage({ attempt: state.attempt, device })}
              >
                <Icon size={18} />
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
}
