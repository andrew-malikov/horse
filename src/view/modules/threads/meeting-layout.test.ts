import { expect, it } from "vitest";
import { meetingLayout } from "./meeting-layout";

it.each([
  [400, 900],
  [1200, 390],
  [800, 600],
])("fits mixed camera orientations without overlap at %i × %i", (width, height) => {
  const ratios = [16 / 9, 9 / 16, 1, 4 / 3, 16 / 9];
  const tiles = meetingLayout(ratios, width, height);
  expect(tiles).toHaveLength(ratios.length);
  for (const [i, tile] of tiles.entries()) {
    expect(tile.width / tile.height).toBeCloseTo(ratios[i]!);
    expect(tile.left).toBeGreaterThanOrEqual(-0.001);
    expect(tile.top).toBeGreaterThanOrEqual(-0.001);
    expect(tile.left + tile.width).toBeLessThanOrEqual(width + 0.001);
    expect(tile.top + tile.height).toBeLessThanOrEqual(height + 0.001);
    for (const other of tiles.slice(i + 1)) {
      expect(tile.left + tile.width <= other.left || tile.top + tile.height <= other.top).toBe(
        true,
      );
    }
  }
});
