import {
  ArrowRight,
  ChevronDown,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";
import { useDeviceSelection, useMeetingDevices, usePreviewInput } from "./meeting-media";
import type { MeetingOptions } from "./meeting-session";

export function MeetingSetup({
  inSidebar,
  previewActions,
  onConnect,
}: {
  inSidebar: boolean;
  previewActions: ReactNode;
  onConnect: (options: MeetingOptions) => void;
}) {
  const { selected, select } = useDeviceSelection();
  const camera = usePreviewInput("video", selected.videoInput);
  const microphone = usePreviewInput("audio", selected.audioInput);
  return (
    <section aria-label="Prepare to join" className="[--device-height:--spacing(8)]">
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
          <div className="text-muted-foreground flex items-center gap-2 pb-9 text-xs" role="status">
            <VideoOff aria-hidden="true" className="size-4" />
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
          className="absolute right-2 bottom-2 h-8 px-3 text-xs shadow-xs"
          onClick={() =>
            onConnect({
              audioMuted: !microphone.stream,
              videoMuted: !camera.stream,
              devices: selected,
            })
          }
        >
          Connect <ArrowRight aria-hidden="true" />
        </Button>
      </div>
      <MeetingDevices
        selected={selected}
        microphone={{ ...microphone, active: Boolean(microphone.stream) }}
        camera={{ ...camera, active: Boolean(camera.stream) }}
        onSelect={(key, id) => {
          if (key === "audioInput") microphone.reset();
          if (key === "videoInput") camera.reset();
          select(key, id);
        }}
        className="bg-muted/60 grid-cols-3 divide-x border-t [&_button]:w-8 [&_select]:cursor-pointer [&_select]:pe-5 [&_select]:text-[11px] [&_label>svg:last-child]:end-1"
      />
      {microphone.failed && (
        <p role="status" className="text-muted-foreground border-t px-3 py-2 text-xs">
          Microphone unavailable
        </p>
      )}
    </section>
  );
}

type DeviceControl = {
  active: boolean;
  available: boolean;
  waiting?: boolean;
  stream?: MediaStream;
  toggle: () => void;
};

export function MeetingDevices({
  selected,
  onSelect,
  microphone,
  camera,
  speaker,
  className,
}: {
  selected: MeetingOptions["devices"];
  onSelect: (key: keyof MeetingOptions["devices"], id: string) => void;
  microphone: DeviceControl;
  camera: DeviceControl;
  speaker?: DeviceControl;
  className: string;
}) {
  const devices = useMeetingDevices(camera.stream, microphone.stream);
  return (
    <div role="group" aria-label="Meeting devices" className={cn("grid", className)}>
      <div role="group" aria-label="Microphone controls" className="flex min-w-0">
        <DeviceToggle label="Microphone" input={microphone} icon={Mic} offIcon={MicOff} />
        <DeviceSelect
          label="Microphone"
          kind="audioinput"
          devices={devices}
          value={selected.audioInput ?? ""}
          disabled={!microphone.available}
          onChange={(id) => onSelect("audioInput", id)}
        />
      </div>
      <div role="group" aria-label="Speaker controls" className="flex min-w-0">
        {speaker && (
          <DeviceToggle label="Speaker" input={speaker} icon={Volume2} offIcon={VolumeX} />
        )}
        <DeviceSelect
          label="Speaker"
          kind="audiooutput"
          icon={speaker ? undefined : Volume2}
          devices={devices}
          value={selected.audioOutput ?? ""}
          onChange={(id) => onSelect("audioOutput", id)}
        />
      </div>
      <div role="group" aria-label="Camera controls" className="flex min-w-0">
        <DeviceToggle label="Camera" input={camera} icon={Video} offIcon={VideoOff} />
        <DeviceSelect
          label="Camera"
          kind="videoinput"
          devices={devices}
          value={selected.videoInput ?? ""}
          disabled={!camera.available}
          onChange={(id) => onSelect("videoInput", id)}
        />
      </div>
    </div>
  );
}

function DeviceToggle({
  label,
  input,
  icon: Icon,
  offIcon: OffIcon,
}: {
  label: string;
  input: DeviceControl;
  icon: typeof Mic;
  offIcon: typeof Mic;
}) {
  const { active } = input;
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
  disabled,
  devices,
  value,
  onChange,
}: {
  label: string;
  kind: MediaDeviceKind;
  icon?: typeof Mic;
  disabled?: boolean;
  devices: readonly MediaDeviceInfo[];
  value: string;
  onChange: (id: string) => void;
}) {
  const options = devices.filter(
    (device) => device.kind === kind && device.deviceId && device.deviceId !== "default",
  );
  const current = options.find((device) => device.deviceId === value);
  const unavailable = value && !current;
  const fallback = unavailable
    ? `Saved ${label.toLowerCase()} unavailable`
    : `Default ${label.toLowerCase()}`;
  return (
    <label
      title={current?.label || fallback}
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
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        <option value="">Default {label.toLowerCase()}</option>
        {unavailable && (
          <option value={value} disabled>
            {fallback}
          </option>
        )}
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
