import { Mic, MicOff, Video, VideoOff } from "lucide-react";
import { useEffect, useState } from "react";

import { inputError } from "../../../jitsi/input-error";
import { preference, remember } from "@view/preferences";
import type { MeetingOptions } from "./meeting-session";

export function inputControls(state: {
  audioMuted: boolean;
  audioDisabled: boolean;
  videoMuted: boolean;
  videoDisabled: boolean;
}) {
  return [
    {
      device: "audio" as const,
      label: state.audioMuted ? "Unmute microphone" : "Mute microphone",
      Icon: state.audioMuted ? MicOff : Mic,
      muted: state.audioMuted,
      disabled: state.audioDisabled,
    },
    {
      device: "video" as const,
      label: state.videoMuted ? "Turn on camera" : "Turn off camera",
      Icon: state.videoMuted ? VideoOff : Video,
      muted: state.videoMuted,
      disabled: state.videoDisabled,
    },
  ];
}

type Devices = MeetingOptions["devices"];

export function useDeviceSelection(initial?: Devices) {
  const [selected, setSelected] = useState<Devices>(
    () =>
      initial ?? {
        audioInput: preference("horse.meeting.audioInput") || undefined,
        audioOutput: preference("horse.meeting.audioOutput") || undefined,
        videoInput: preference("horse.meeting.videoInput") || undefined,
      },
  );
  function select(key: keyof Devices, id: string) {
    setSelected((current) => ({ ...current, [key]: id || undefined }));
    remember("horse.meeting." + key, id || null);
  }
  return { selected, select };
}

export function usePreviewInput(kind: "audio" | "video", deviceId?: string) {
  const [enabled, setEnabled] = useState(false);
  const [stream, setStream] = useState<MediaStream>();
  const [error, setError] = useState("");
  const media = navigator.mediaDevices;

  useEffect(() => {
    if (!enabled || !media?.getUserMedia) return;
    let active = true;
    let captured: MediaStream | undefined;
    void media.getUserMedia({ [kind]: deviceId ? { deviceId: { exact: deviceId } } : true }).then(
      (result) => {
        if (!active) {
          for (const track of result.getTracks()) track.stop();
          return;
        }
        captured = result;
        setStream(result);
        for (const track of result.getTracks()) {
          track.addEventListener(
            "ended",
            () => {
              if (!active) return;
              setEnabled(false);
              setStream(undefined);
            },
            { once: true },
          );
        }
      },
      (cause) => {
        if (!active) return;
        setError(inputError(kind, deviceId, cause, "preview"));
        setEnabled(false);
      },
    );
    return () => {
      active = false;
      for (const track of captured?.getTracks() ?? []) track.stop();
    };
  }, [deviceId, enabled, kind, media]);

  return {
    available: Boolean(media?.getUserMedia),
    waiting: enabled && !stream,
    stream,
    error,
    toggle: () => {
      setError("");
      setStream(undefined);
      setEnabled((current) => !current);
    },
    reset: () => {
      setError("");
      setStream(undefined);
    },
  };
}

export function useMeetingDevices(camera?: MediaStream, microphone?: MediaStream) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    let active = true;
    const refresh = () => {
      void media.enumerateDevices().then(
        (next) => {
          if (active) setDevices(next);
        },
        () => {
          if (active) setDevices([]);
        },
      );
    };
    // Permission grants can reveal names, and a track can end without a devicechange event.
    const tracks = [...(camera?.getTracks() ?? []), ...(microphone?.getTracks() ?? [])];
    refresh();
    media.addEventListener("devicechange", refresh);
    for (const track of tracks) track.addEventListener("ended", refresh);
    return () => {
      active = false;
      media.removeEventListener("devicechange", refresh);
      for (const track of tracks) track.removeEventListener("ended", refresh);
    };
  }, [camera, microphone]);
  return devices;
}
