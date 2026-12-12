// Two octaves of C major pentatonic. Keep every sender in the same key.
const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

function motif(senderId: string) {
  let hash = 2166136261;
  for (const char of senderId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const seed = hash >>> 0;
  const first = seed % 6;
  const second = first + 1 + ((seed >>> 8) % 4);
  const last = first + ((seed >>> 16) % 5);
  return [first, second, last >= second ? last + 1 : last].map(
    (index) => 261.63 * 2 ** (scale[index]! / 12),
  );
}

let audio: AudioContext | undefined;
let last = -Infinity;

// WebKit may require a user gesture before it will play background notifications.
function unlock() {
  if (typeof AudioContext === "undefined") return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => {});
  } catch {
    // Audio may be unavailable on this device.
  }
}

export function enableAudio() {
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
  return () => {
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
    void audio?.close().catch(() => {});
    audio = undefined;
    last = -Infinity;
  };
}

export function chime(senderId: string) {
  unlock();
  const context = audio;
  if (!context || context.state !== "running" || context.currentTime - last < 0.8) return;
  last = context.currentTime;
  play(context, senderId, last);
}

function play(context: BaseAudioContext, senderId: string, at: number) {
  motif(senderId).forEach((frequency, index) => {
    const start = at + index * 0.085;
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(0.065, start + 0.009);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.46);
    tone.connect(envelope).connect(context.destination);
    tone.start(start);
    tone.stop(start + 0.47);
  });
}
