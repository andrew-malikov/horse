import { Mic, MicOff, Video, VideoOff, MonitorUp, MonitorOff, Maximize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { remember } from "@view/preferences";
import { meetingPreviewSize } from "@domain/meeting";
import type { ConferenceCall } from "../../../jitsi/conference";
import type { MeetingSession } from "./meeting-session";

export const pipPreference = "horse.meeting.pip";
const channelName = "horse-meeting-pip";
type Preview = {
  attempt: number;
  speaker: string | null;
  name: string;
  audioMuted: boolean;
  audioDisabled: boolean;
  videoMuted: boolean;
  videoDisabled: boolean;
  sharing: boolean;
};

// Keep media in the two views. The host only manages window visibility.
export function usePipSource(
  session: MeetingSession | undefined,
  call: ConferenceCall | undefined,
  cameras: ReadonlyMap<string | null, HTMLVideoElement>,
  onActivationRequired: () => void,
) {
  const activity = session?.activity;
  const participants = session?.participants;
  const attempt = session?.attempt;
  useEffect(() => {
    if (!call || !activity || !participants || attempt === undefined) return;
    const channel = new BroadcastChannel(channelName);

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
        sharing: call.sharing,
      };
      if (
        !force &&
        previous &&
        previous.speaker === speaker &&
        previous.audioMuted === audioMuted &&
        previous.audioDisabled === audioDisabled &&
        previous.videoMuted === videoMuted &&
        previous.videoDisabled === videoDisabled &&
        previous.sharing === state.sharing
      )
        return;
      channel.postMessage({ state });
      previous = state;
    };
    // Read the playing gallery tile. A detached autoplay video can stall in background CEF.
    const surface = new OffscreenCanvas(meetingPreviewSize.width, meetingPreviewSize.height);
    const context = surface.getContext("2d", { willReadFrequently: true });
    const capture = (speaker: Preview["speaker"]) => {
      if (!context) return;
      const video = cameras.get(speaker);
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      const scale = Math.max(surface.width / video.videoWidth, surface.height / video.videoHeight);
      const w = video.videoWidth * scale,
        h = video.videoHeight * scale;
      context.drawImage(video, (surface.width - w) / 2, (surface.height - h) / 2, w, h);
      // Copy pixels across renderer processes instead of sharing a GPU-backed bitmap.
      return context.getImageData(0, 0, surface.width, surface.height);
    };
    channel.onmessage = ({ data }) => {
      if (data.ready) publish(true);
      if (data.attempt !== attempt) return;
      if (data.requestFrame) {
        publish();
        const speaker = previous!.speaker;
        channel.postMessage({ frame: capture(speaker), speaker, attempt });
      }
      if (data.device === "audio" || data.device === "video") activity.toggleMedia(data.device);
      if (data.device === "desktop" && data.sharing === call.sharing)
        void call.toggle("desktop", onActivationRequired);
    };
    const unsubscribe = activity.subscribe(() => publish());
    publish();
    return () => {
      unsubscribe();
      channel.postMessage({ state: null });
      channel.close();
    };
  }, [activity, participants, attempt, call, cameras, onActivationRequired]);
}

export function MeetingPip({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const connection = useRef<BroadcastChannel | null>(null);
  const [state, setState] = useState<Preview | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const channel = new BroadcastChannel(channelName);
    connection.current = channel;
    let current: Preview | null = null;
    // Pace capture from the visible window. Never queue frames behind a slow renderer.
    let pending = false;
    const timer = setInterval(() => {
      if (!current || pending) return;
      pending = true;
      channel.postMessage({ attempt: current.attempt, requestFrame: true });
    }, 1000 / 30);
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
        if (current?.attempt !== data.state?.attempt) pending = false;
        current = data.state;
        setState(current);
      } else if ("frame" in data && current && current.attempt === data.attempt) {
        pending = false;
        const { frame, speaker } = data;
        if (frame instanceof ImageData && current.speaker === speaker) {
          if (surface.width !== frame.width) surface.width = frame.width;
          if (surface.height !== frame.height) surface.height = frame.height;
          surface.getContext("2d")?.putImageData(frame, 0, 0);
          surface.hidden = false;
          clearTimeout(timeout);
          timeout = setTimeout(clear, 1200);
        }
      }
    };
    channel.postMessage({ ready: true });
    return () => {
      clearInterval(timer);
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
  // The macOS panel handles dragging itself. Electrobun would move its hidden host.
  const drag = navigator.platform.startsWith("Mac") ? "" : "electrobun-webkit-app-region-drag";
  return (
    <main
      className={`${drag} relative grid h-dvh select-none place-items-center overflow-hidden bg-zinc-950 text-white`}
    >
      <span className="mb-6 grid size-20 place-items-center rounded-full bg-indigo-400/20 text-3xl font-semibold text-indigo-200">
        {initials}
      </span>
      <canvas
        ref={canvas}
        hidden
        className="absolute inset-0 size-full bg-zinc-950 object-cover"
        style={{ transform: state?.speaker === null ? "scaleX(-1)" : undefined }}
      />
      <div className="electrobun-webkit-app-region-no-drag absolute top-2 right-2 z-10 flex gap-2 *:grid *:size-8 *:place-items-center *:rounded-full *:bg-black/50">
        <button
          type="button"
          aria-label="Back to Horse"
          title="Back to Horse"
          onClick={onBack}
          className="hover:bg-black/80"
        >
          <Maximize2 size={16} />
        </button>
        <button
          type="button"
          aria-label="Close picture-in-picture"
          title="Disable picture-in-picture"
          onClick={() => {
            remember(pipPreference, "false");
            onClose();
          }}
          className="hover:bg-black/80"
        >
          <X size={16} />
        </button>
      </div>
      {state && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/90 to-transparent px-3 pt-6 pb-3">
          <strong className="min-w-0 flex-1 truncate text-sm">{state.name}</strong>
          {[
            {
              device: "audio",
              label: state.audioMuted ? "Unmute microphone" : "Mute microphone",
              Icon: state.audioMuted ? MicOff : Mic,
              disabled: state.audioDisabled,
            },
            {
              device: "video",
              label: state.videoMuted ? "Turn on camera" : "Turn off camera",
              Icon: state.videoMuted ? VideoOff : Video,
              disabled: state.videoDisabled,
            },
            {
              device: "desktop",
              label: state.sharing ? "Stop sharing" : "Share screen",
              Icon: state.sharing ? MonitorOff : MonitorUp,
            },
          ].map(({ device, label, Icon, disabled }) => {
            return (
              <button
                key={device}
                type="button"
                aria-label={label}
                title={label}
                className="electrobun-webkit-app-region-no-drag grid size-10 place-items-center rounded-full bg-white/20 hover:bg-white/35 aria-pressed:bg-blue-600 disabled:opacity-50"
                disabled={disabled}
                aria-pressed={device === "desktop" ? state.sharing : undefined}
                onClick={() =>
                  connection.current?.postMessage({
                    attempt: state.attempt,
                    device,
                    sharing: state.sharing,
                  })
                }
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
