export function scribbleLine(x: number, y: number, widths: number[]) {
  let path = "";
  for (const width of widths) {
    path += scribble(x, y, width);
    x += width + 11;
  }
  return path;
}

function scribble(x: number, y: number, width: number) {
  const end = x + width;
  let path = `M${x} ${y}`;
  while (x < end) {
    const step = Math.min(end - x, Math.round(16 + 7 * Math.sin(x * 7 + y)));
    const rise = Math.round(8 + 6 * Math.sin(x + y));
    const dip = Math.round(4 + 5 * Math.cos(x - y));
    const drift = Math.round(2 * Math.sin(x / 15 + y));
    path += `C${x + step - 2} ${y - rise} ${x + 1} ${y + dip} ${x + step} ${y + drift}`;
    x += step;
  }
  return path;
}
