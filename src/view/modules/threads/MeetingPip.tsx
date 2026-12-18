import { Mic, MicOff, Video, VideoOff, MonitorUp, MonitorOff, Maximize2, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { remember } from "@view/preferences";
import { meetingPreviewSize } from "@domain/meeting";
import type { ConferenceCall } from "../../../jitsi/conference";
import type { MeetingMessage } from "./meeting-call";
import type { MeetingSession } from "./meeting-session";

export const pipPreference = "horse.meeting.pip";
const channelName = "horse-meeting-pip";
type Preview = {
  attempt: number;
  speaker: string | null;
  name: string;
  screen: boolean;
  comment?: string;
  reaction: string;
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
  screens: ReadonlyMap<string | null, HTMLVideoElement>,
  onActivationRequired: () => void,
  message: MeetingMessage | undefined,
  reaction: string,
) {
  const overlays = useEffectEvent((since: number) => ({
    reaction,
    comment:
      message && message.at >= since && Date.now() - message.at < 6000 && message.text
        ? message.user + "  " + message.text
        : undefined,
  }));
  const activity = session?.activity;
  const participants = session?.participants;
  const attempt = session?.attempt;
  useEffect(() => {
    if (!call || !activity || !participants || attempt === undefined) return;
    const channel = new BroadcastChannel(channelName);

    const since = Date.now();
    let previous: Preview | undefined;
    const publish = (force = false) => {
      const { dominantSpeaker, lastSpeaker, audioMuted, audioDisabled, videoMuted, videoDisabled } =
        activity.snapshot();
      // Jitsi chooses a stable speaker. In rooms without that signal, hold the last voice through pauses.
      const selected = [dominantSpeaker, lastSpeaker].find(
        (id) => id === null || (id && participants.has(id)),
      );
      // Only the staged desktop is mounted. Skip our own to avoid capturing PiP recursively.
      const presenter = screens.keys().next().value;
      const speaker =
        presenter ??
        (selected === undefined ? (participants.keys().next().value ?? null) : selected);
      const name = speaker === null ? "You" : (participants.get(speaker) ?? "Guest");
      const state: Preview = {
        attempt,
        speaker,
        name,
        screen: presenter != null,
        ...overlays(since),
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
        previous.name === name &&
        previous.screen === state.screen &&
        previous.comment === state.comment &&
        previous.reaction === state.reaction &&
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
    const capture = ({ speaker, screen }: Preview, density: number) => {
      if (!context) return;
      const video = (screen ? screens : cameras).get(speaker);
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      const ratio = Math.min(2, density);
      const width = Math.round(meetingPreviewSize.width * ratio);
      const height = Math.round(meetingPreviewSize.height * ratio);
      if (surface.width !== width || surface.height !== height) {
        surface.width = width;
        surface.height = height;
      }
      context.imageSmoothingQuality = "high";
      const scale = (screen ? Math.min : Math.max)(
        surface.width / video.videoWidth,
        surface.height / video.videoHeight,
      );
      const w = video.videoWidth * scale,
        h = video.videoHeight * scale;
      if (screen) context.fillRect(0, 0, surface.width, surface.height);
      context.drawImage(video, (surface.width - w) / 2, (surface.height - h) / 2, w, h);
      // Copy pixels across renderer processes instead of sharing a GPU-backed bitmap.
      return context.getImageData(0, 0, surface.width, surface.height);
    };
    channel.onmessage = ({ data }) => {
      if (data.ready) publish(true);
      if (data.attempt !== attempt) return;
      if (data.requestFrame) {
        publish();
        channel.postMessage({ frame: capture(previous!, data.density ?? 1), attempt });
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
  }, [activity, participants, attempt, call, cameras, screens, onActivationRequired]);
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
      channel.postMessage({
        attempt: current.attempt,
        requestFrame: true,
        density: window.devicePixelRatio,
      });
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
          current?.screen !== data.state?.screen ||
          current?.speaker !== data.state?.speaker ||
          (data.state?.speaker === null && data.state.videoMuted)
        )
          clear();
        if (current?.attempt !== data.state?.attempt) pending = false;
        current = data.state;
        setState(current);
      } else if ("frame" in data && current && current.attempt === data.attempt) {
        pending = false;
        const { frame } = data;
        if (frame instanceof ImageData) {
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
        className="absolute inset-0 size-full bg-zinc-950 object-contain"
        style={{ transform: state?.speaker === null ? "scaleX(-1)" : undefined }}
      />
      <div className="electrobun-webkit-app-region-no-drag absolute top-1.5 right-1.5 z-10 flex overflow-hidden rounded-full bg-black/60 *:grid *:size-6 *:place-items-center">
        <button
          type="button"
          aria-label="Back to Horse"
          title="Back to Horse"
          onClick={onBack}
          className="hover:bg-black/80"
        >
          <Maximize2 size={13} />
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
          <X size={13} />
        </button>
      </div>
      {state && (
        <div className="absolute inset-x-1.5 bottom-1.5 flex flex-col items-start gap-1 text-xs">
          {state.reaction && (
            <span className="max-w-full truncate rounded-lg bg-black/75 px-2 py-1">
              {state.reaction}
            </span>
          )}
          {state.comment && (
            <div
              role="status"
              className="line-clamp-2 rounded-lg bg-black/75 px-2 py-1 wrap-anywhere"
            >
              {state.comment}
            </div>
          )}
          <div className="flex w-full items-center justify-between gap-2">
            <strong className="truncate rounded-full bg-black/60 px-2 py-1">
              {state.name}
              {state.screen && " · Screen"}
            </strong>
            <div className="electrobun-webkit-app-region-no-drag flex shrink-0 overflow-hidden rounded-full bg-black/65">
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
                    className="grid size-7 place-items-center hover:bg-white/25 aria-pressed:bg-blue-600 disabled:opacity-50"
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
                    <Icon size={15} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
