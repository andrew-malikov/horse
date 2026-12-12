import { ArrowRight, ChevronDown, Mic, MicOff, Video, VideoOff, Volume2 } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";
import { useMeetingDevices, usePreviewInput } from "./meeting-media";
import type { MeetingOptions } from "./MeetingFrame";

export function MeetingSetup({
  inSidebar,
  previewActions,
  onConnect,
}: {
  inSidebar: boolean;
  previewActions: ReactNode;
  onConnect: (options: MeetingOptions) => void;
}) {
  const camera = usePreviewInput("video");
  const microphone = usePreviewInput("audio");
  const devices = useMeetingDevices(camera.stream, microphone.stream);
  const [speaker, setSpeaker] = useState("");
  const labelOf = (kind: MediaDeviceKind, id: string) =>
    devices.find((device) => device.kind === kind && device.deviceId === id)?.label;

  return (
    <section
      aria-label="Prepare to join"
      className={cn(
        "@container",
        inSidebar ? "[--device-height:--spacing(8)]" : "[--device-height:--spacing(10)]",
      )}
    >
      <div
        role="group"
        aria-label="Video preview"
        className={cn(
          "bg-muted relative flex items-center justify-center overflow-hidden",
          inSidebar ? "h-28" : "aspect-video",
        )}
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
            className={cn(
              "text-muted-foreground flex items-center gap-2 pb-9",
              inSidebar ? "text-xs" : "flex-col text-sm",
            )}
            role="status"
          >
            <VideoOff aria-hidden="true" className={inSidebar ? "size-4" : "size-7"} />
            {camera.waiting
              ? "Starting camera…"
              : camera.failed
                ? "Camera unavailable"
                : "Camera is off"}
          </div>
        )}
        {previewActions}
        <Button
          type="button"
          disabled={camera.waiting || microphone.waiting}
          className={cn(
            "absolute bottom-2 shadow-xs",
            inSidebar
              ? "right-2 h-8 px-3 text-xs"
              : "right-2 h-11 @min-[20rem]:bottom-4 @min-[20rem]:right-auto @min-[20rem]:left-1/2 @min-[20rem]:-translate-x-1/2 @min-[24rem]:bottom-6",
          )}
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
      <div
        role="group"
        aria-label="Meeting devices"
        className={cn(
          "bg-muted/60 grid border-t",
          inSidebar
            ? "grid-cols-3 divide-x [&_button]:w-8 [&_select]:cursor-pointer [&_select]:pe-5 [&_select]:text-[11px] [&_label>svg:last-child]:end-1"
            : "divide-y @min-[24rem]:grid-cols-3 @min-[24rem]:divide-x @min-[24rem]:divide-y-0",
        )}
      >
        <div role="group" aria-label="Microphone controls" className="flex min-w-0">
          <DeviceToggle label="Microphone" input={microphone} icon={Mic} offIcon={MicOff} />
          <DeviceSelect
            label="Microphone"
            kind="audioinput"
            devices={devices}
            value={microphone.deviceId}
            onChange={microphone.select}
          />
        </div>
        <DeviceSelect
          label="Speaker"
          kind="audiooutput"
          icon={Volume2}
          devices={devices}
          value={speaker}
          onChange={setSpeaker}
        />
        <div role="group" aria-label="Camera controls" className="flex min-w-0">
          <DeviceToggle label="Camera" input={camera} icon={Video} offIcon={VideoOff} />
          <DeviceSelect
            label="Camera"
            kind="videoinput"
            devices={devices}
            value={camera.deviceId}
            onChange={camera.select}
          />
        </div>
      </div>
      {microphone.failed && (
        <p role="status" className="text-muted-foreground border-t px-3 py-2 text-xs">
          Microphone unavailable
        </p>
      )}
    </section>
  );
}

function DeviceToggle({
  label,
  input,
  icon: Icon,
  offIcon: OffIcon,
}: {
  label: string;
  input: ReturnType<typeof usePreviewInput>;
  icon: typeof Mic;
  offIcon: typeof Mic;
}) {
  const active = Boolean(input.stream);
  const name = label.toLowerCase();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="text-muted-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground h-(--device-height) rounded-none border-e focus-visible:ring-inset"
      aria-label={label}
      aria-pressed={active}
      title={input.waiting ? `Cancel ${name} setup` : `Turn ${name} ${active ? "off" : "on"}`}
      disabled={!input.available}
      onClick={input.toggle}
    >
      {active ? <Icon aria-hidden="true" /> : <OffIcon aria-hidden="true" />}
    </Button>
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
  icon?: typeof Mic;
  devices: readonly MediaDeviceInfo[];
  value: string;
  onChange: (id: string) => void;
}) {
  const options = devices.filter(
    (device) => device.kind === kind && device.deviceId && device.deviceId !== "default",
  );
  return (
    <label
      title={
        options.find((device) => device.deviceId === value)?.label ||
        `Default ${label.toLowerCase()}`
      }
      className="text-muted-foreground relative block h-(--device-height) min-w-0 flex-1"
    >
      {Icon && (
        <Icon
          aria-hidden="true"
          className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2"
        />
      )}
      <span className="sr-only">{label} device</span>
      <select
        className={`text-foreground hover:bg-accent/50 focus-visible:ring-ring size-full appearance-none truncate bg-transparent pe-6 text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset ${Icon ? "ps-8" : "ps-2"}`}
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
