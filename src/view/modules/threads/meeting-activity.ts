// Meter samples change frequently. Only the suggestion for this room needs to render them.
export class MeetingActivity {
  private listeners = new Set<() => void>();
  private previousVolume = 100;
  private silence?: ReturnType<typeof setTimeout>;
  private state = {
    audioMuted: true,
    videoMuted: true,
    audioDisabled: false,
    videoDisabled: false,
    levels: Array<number>(32).fill(0),
    dominantSpeaker: undefined as string | null | undefined,
    lastSpeaker: undefined as string | null | undefined,
    speaker: undefined as string | null | undefined,
    volume: 100,
    unread: 0,
  };

  constructor({ audioMuted, videoMuted }: { audioMuted: boolean; videoMuted: boolean }) {
    this.state.audioMuted = audioMuted;
    this.state.videoMuted = videoMuted;
  }

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private send?: (command: "chat" | "audio" | "video") => void;

  attach(send: NonNullable<MeetingActivity["send"]>) {
    this.send = send;
    return () => {
      clearTimeout(this.silence);
      this.send = undefined;
    };
  }

  openChat() {
    this.send?.("chat");
  }

  private publish(change: Partial<typeof this.state>) {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  toggleMedia(device: "audio" | "video") {
    this.send?.(device);
  }

  setMedia(device: "audio" | "video", muted: unknown, disabled: unknown) {
    if (typeof muted !== "boolean") return;
    this.publish({ [device + "Muted"]: muted, [device + "Disabled"]: disabled === true });
  }

  toggleVolume() {
    this.setVolume(this.state.volume ? 0 : this.previousVolume);
  }

  setVolume(volume: number) {
    if (volume) this.previousVolume = volume;
    this.publish({ volume });
  }

  setUnread(count: unknown) {
    if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0)
      this.publish({ unread: count });
  }

  resetSpeaker() {
    this.publish({ dominantSpeaker: undefined, lastSpeaker: undefined, speaker: undefined });
  }

  setDominantSpeaker(id: unknown) {
    if (typeof id === "string" || id === null) this.publish({ dominantSpeaker: id });
  }

  sample(level: unknown, id: unknown) {
    if (typeof level !== "number" || !Number.isFinite(level) || level < 0 || level > 1) return;
    clearTimeout(this.silence);
    const levels = [...this.state.levels.slice(1), level];
    if (!level && levels.some(Boolean))
      this.silence = setTimeout(() => this.sample(0, undefined), 100);
    const speaker = level && (typeof id === "string" || id === null) ? id : undefined;
    this.publish({
      levels,
      speaker,
      lastSpeaker: speaker === undefined ? this.state.lastSpeaker : speaker,
    });
  }
}
