import { ArrowRight, ChevronDown, Mic, MicOff, Video, VideoOff, Volume2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@view/components/ui/button";
import { useMeetingDevices, usePreviewInput } from "./meeting-media";
import type { MeetingOptions } from "./MeetingFrame";

export function MeetingSetup({
  onConnect,
  disabled,
}: {
  onConnect: (options: MeetingOptions) => void;
  disabled: boolean;
}) {
  const camera = usePreviewInput("video");
  const microphone = usePreviewInput("audio");
  const devices = useMeetingDevices(camera.stream, microphone.stream);
  const [speaker, setSpeaker] = useState("");
  const labelOf = (kind: MediaDeviceKind, id: string) =>
    devices.find((device) => device.kind === kind && device.deviceId === id)?.label;

  return (
    <section aria-label="Prepare to join" className="@container">
      <div
        role="group"
        aria-label="Video preview"
        className="bg-muted relative flex aspect-video items-center justify-center overflow-hidden rounded-md border"
      >
        {camera.stream ? (
          <video
            aria-label="Camera preview"
            autoPlay
            muted
            playsInline
            className="absolute size-full -scale-x-100 object-cover"
            ref={(preview) => {
              if (preview && camera.stream && preview.srcObject !== camera.stream)
                preview.srcObject = camera.stream;
            }}
          />
        ) : (
          <div
            className="text-muted-foreground flex flex-col items-center gap-2 pb-9 text-sm"
            role="status"
          >
            <VideoOff aria-hidden="true" className="size-7" />
            {camera.waiting
              ? "Starting camera…"
              : camera.failed
                ? "Camera unavailable"
                : "Camera is off"}
          </div>
        )}
        <div className="absolute inset-x-2 bottom-2 flex justify-center gap-2">
          <Button
            type="button"
            variant={microphone.stream ? "outline" : "secondary"}
            size="icon"
            className="size-11 rounded-full shadow-xs"
            aria-label="Microphone"
            aria-pressed={!!microphone.stream}
            title={
              microphone.waiting
                ? "Cancel microphone setup"
                : microphone.stream
                  ? "Turn microphone off"
                  : "Turn microphone on"
            }
            disabled={!microphone.available}
            onClick={microphone.toggle}
          >
            {microphone.stream ? <Mic /> : <MicOff />}
          </Button>
          <Button
            type="button"
            variant={camera.stream ? "outline" : "secondary"}
            size="icon"
            className="size-11 rounded-full shadow-xs"
            aria-label="Camera"
            aria-pressed={!!camera.stream}
            title={
              camera.waiting
                ? "Cancel camera setup"
                : camera.stream
                  ? "Turn camera off"
                  : "Turn camera on"
            }
            disabled={!camera.available}
            onClick={camera.toggle}
          >
            {camera.stream ? <Video /> : <VideoOff />}
          </Button>
          <Button
            type="button"
            disabled={disabled || camera.waiting || microphone.waiting}
            title={disabled ? "Leave the current meeting before connecting to another" : undefined}
            className="h-11"
            onClick={() =>
              onConnect({
                audioMuted: !microphone.stream,
                videoMuted: !camera.stream,
                devices: {
                  audioInput: labelOf("audioinput", microphone.deviceId),
                  audioOutput: labelOf("audiooutput", speaker),
                  videoInput: labelOf("videoinput", camera.deviceId),
                },
              })
            }
          >
            Connect <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div
        role="group"
        aria-label="Meeting devices"
        className="bg-muted/60 mt-2 grid divide-y overflow-hidden rounded-md border @min-[24rem]:grid-cols-3 @min-[24rem]:divide-x @min-[24rem]:divide-y-0"
      >
        <DeviceSelect
          label="Microphone"
          kind="audioinput"
          icon={Mic}
          devices={devices}
          value={microphone.deviceId}
          onChange={microphone.select}
        />
        <DeviceSelect
          label="Speaker"
          kind="audiooutput"
          icon={Volume2}
          devices={devices}
          value={speaker}
          onChange={setSpeaker}
        />
        <DeviceSelect
          label="Camera"
          kind="videoinput"
          icon={Video}
          devices={devices}
          value={camera.deviceId}
          onChange={camera.select}
        />
      </div>
      {microphone.failed && (
        <p role="status" className="text-muted-foreground mt-2 text-xs">
          Microphone unavailable
        </p>
      )}
    </section>
  );
}

function DeviceSelect({
  label,
  kind,
  icon: Icon,
  devices,
  value,
  onChange,
}: {
  label: string;
  kind: MediaDeviceKind;
  icon: typeof Mic;
  devices: readonly MediaDeviceInfo[];
  value: string;
  onChange: (id: string) => void;
}) {
  const options = devices.filter(
    (device) => device.kind === kind && device.deviceId && device.deviceId !== "default",
  );
  return (
    <label className="text-muted-foreground relative block h-10 min-w-0">
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2"
      />
      <span className="sr-only">{label} device</span>
      <select
        className="text-foreground focus-visible:ring-ring size-full appearance-none truncate bg-transparent ps-8 pe-7 text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        <option value="">Default {label.toLowerCase()}</option>
        {options.map(({ deviceId, label: name }, index) => (
          <option key={deviceId} value={deviceId}>
            {name || `${label} ${index + 1}`}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2"
      />
    </label>
  );
}
