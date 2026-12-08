import { describe, expect, it } from "bun:test";

import { categorize } from "./categories";

const channel = (id: string, lastAt = 0) => ({ id, name: id, lastAt, mentions: 0, muted: false });

describe("categorize", () => {
  it("joins categories, lists shared channels once, and includes conversations outside categories", () => {
    // Arrange
    const channels = [
      channel("a"),
      channel("b"),
      channel("dm-old", 1),
      channel("dm-new", 2),
      { ...channel("dm-unfiled"), direct: true },
    ];
    const categories = [
      { display_name: "Channels", sorting: "alpha", channel_ids: ["b", "a"] },
      { display_name: "Direct Messages", sorting: "recent", channel_ids: ["dm-old", "dm-new"] },
      { display_name: "Empty", sorting: "", channel_ids: ["gone"] },
      { display_name: "Direct Messages", sorting: "recent", channel_ids: ["dm-new"] },
    ];

    // Act
    const laid = categorize(categories, channels);

    // Assert
    expect(laid.map((c) => [c.name, c.channels.map((ch) => ch.id)])).toEqual([
      ["Channels", ["a", "b"]],
      ["Direct Messages", ["dm-new", "dm-old", "dm-unfiled"]],
    ]);
  });
});
