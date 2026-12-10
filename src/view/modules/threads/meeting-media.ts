import { useEffect, useState } from "react";

export function usePreviewInput(kind: "audio" | "video") {
  const [deviceId, setDeviceId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [stream, setStream] = useState<MediaStream>();
  const [failed, setFailed] = useState(false);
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
      () => {
        if (!active) return;
        setFailed(true);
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
    failed,
    toggle: () => {
      setFailed(false);
      setStream(undefined);
      setEnabled((current) => !current);
    },
    deviceId,
    select: (id: string) => {
      if (id === deviceId) return;
      setFailed(false);
      setStream(undefined);
      setDeviceId(id);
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
