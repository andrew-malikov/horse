// Fit justified rows to the stage. Each row shares a height, each tile keeps its ratio.
export function meetingLayout(ratios: number[], width: number, height: number) {
  const gap = 8;
  let best: { left: number; top: number; width: number; height: number }[] = [];
  let area = 0;
  for (let rows = 1; rows <= ratios.length; rows++) {
    const lines = Array.from({ length: rows }, (_, i) => {
      const start = Math.round((i * ratios.length) / rows);
      const items = ratios.slice(start, Math.round(((i + 1) * ratios.length) / rows));
      const sum = items.reduce((a, b) => a + b, 0);
      const maxHeight = (width - gap * (items.length - 1)) / sum;
      return { items, sum, maxHeight };
    });
    const available = height - gap * (rows - 1);
    if (available <= 0) break;
    if (lines.some((line) => line.maxHeight <= 0)) continue;
    const total = lines.reduce((n, line) => n + line.maxHeight, 0);
    const scale = Math.min(1, available / total);
    let top = (available - total * scale) / 2;
    const rects = lines.flatMap(({ items, sum, maxHeight }) => {
      const h = maxHeight * scale;
      let left = (width - sum * h - gap * (items.length - 1)) / 2;
      const row = items.map((ratio) => {
        const rect = { left, top, width: ratio * h, height: h };
        left += rect.width + gap;
        return rect;
      });
      top += h + gap;
      return row;
    });
    // Favor layouts that give even the smallest participant enough space.
    const score = rects.reduce((n, r) => n + Math.sqrt(r.width * r.height), 0);
    if (score > area) {
      area = score;
      best = rects;
    }
  }
  return best;
}
