type Source = { attempt: number; screen: boolean; speaker: string | null; videoMuted: boolean };

// Only a reply from the active meeting can release its outstanding capture.
export function pipFrames() {
  let current: Source | null = null;
  let pending = false;
  return {
    update(next: Source | null) {
      const previous = current;
      current = next;
      if (!next || !previous || previous.attempt !== next.attempt) {
        pending = false;
        return true;
      }
      return (
        previous.screen !== next.screen ||
        previous.speaker !== next.speaker ||
        (next.speaker === null && next.videoMuted)
      );
    },
    request() {
      if (!current || pending) return;
      pending = true;
      return current.attempt;
    },
    receive(attempt: number) {
      if (!current || current.attempt !== attempt) return false;
      pending = false;
      return true;
    },
  };
}
