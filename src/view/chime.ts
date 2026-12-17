import type { Reaction } from "../jitsi/conference";

// Two octaves of C major pentatonic. Keep every sender in the same key.
const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

function motif(senderId: string) {
  let hash = 2166136261;
  for (const char of senderId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const seed = hash >>> 0;
  const first = seed % 6;
  const second = first + 1 + ((seed >>> 8) % 4);
  const last = first + ((seed >>> 16) % 5);
  return [first, second, last >= second ? last + 1 : last].map((index) => scale[index]!);
}

// Semitones above middle C. Short, repeated notes for applause and laughter,
// a wide leap for surprise, and a soft open fifth for silence.
const reactions = {
  like: { notes: [4, 12], step: 0.09, decay: 0.42, gain: 0.045 },
  clap: { notes: [7, 7, 12], step: 0.105, decay: 0.14, gain: 0.055 },
  laugh: { notes: [16, 12, 16, 9], step: 0.075, decay: 0.21, gain: 0.04 },
  surprised: { notes: [7, 19, 21], step: 0.065, decay: 0.4, gain: 0.035 },
  boo: { notes: [9, 4, 0], step: 0.13, decay: 0.5, gain: 0.045 },
  silence: { notes: [0, 7], step: 0, decay: 0.32, gain: 0.016 },
} satisfies Record<Reaction, Chime>;

type Chime = { notes: number[]; step: number; decay: number; gain: number };

let nextReaction = 0;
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
    nextReaction = 0;
  };
}

export function chime(senderId: string) {
  unlock();
  const context = audio;
  if (!context || context.state !== "running" || context.currentTime - last < 0.8) return;
  last = context.currentTime;
  play(context, { notes: motif(senderId), step: 0.085, decay: 0.46, gain: 0.065 }, last);
}

export function reactionChime(key: Reaction) {
  unlock();
  const context = audio;
  if (!context || context.state !== "running") return;
  // Separate reactions delivered together without building up a long queue.
  const now = context.currentTime;
  const start = Math.min(Math.max(now, nextReaction), now + 0.32);
  nextReaction = start + 0.08;
  play(context, reactions[key], start);
}

function play(context: BaseAudioContext, { notes, step, decay, gain }: Chime, at: number) {
  notes.forEach((semitones, index) => {
    const start = at + index * step;
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.frequency.value = 261.63 * 2 ** (semitones / 12);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(gain, start + 0.009);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    tone.connect(envelope).connect(context.destination);
    tone.start(start);
    tone.stop(start + decay + 0.01);
  });
}
