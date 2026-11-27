export const formatTime = (at: number) =>
  new Date(at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });

const units = [
  ["d", 86_400_000],
  ["h", 3_600_000],
  ["m", 60_000],
] as const;

/** Compact age like "now", "5m", "6h", "4d". */
export const formatAge = (at: number, now = Date.now()) => {
  const unit = units.find(([, ms]) => now - at >= ms);
  return unit ? `${Math.floor((now - at) / unit[1])}${unit[0]}` : "now";
};

/** Stable hue per channel, so its badge keeps a color. */
export const channelHue = (channel: string) =>
  [...channel].reduce((hash, c) => (hash * 31 + c.charCodeAt(0)) % 360, 0);
