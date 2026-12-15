import { describe, expect, it } from "vitest";

import { categorize, mergeCategoryOrder, teamCategoryOrder } from "./categories";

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

const sidebar = (...names: string[]) => ({
  categories: names.map((display_name, i) => ({ id: String(i), display_name })),
  order: names.map((_, i) => String(i)),
});

it("keeps hidden categories in place and uses the team's own category IDs", () => {
  const team = sidebar("Channels", "Empty", "Favorites", "Favorites");
  expect(
    teamCategoryOrder({ ...team, order: ["0", "1", "3", "2"] }, [
      "Favorites",
      "Another team",
      "Channels",
    ]),
  ).toEqual(["3", "1", "2", "0"]);
});

it("picks up another client's reorder without losing placement between teams", () => {
  const names = ["Design", "Engineering", "Favorites", "Direct Messages"];
  const categories = names.map((name) => ({ name, channels: [] }));
  const teams = [
    sidebar("Favorites", "Design", "Direct Messages"),
    sidebar("Engineering", "Direct Messages"),
  ];
  expect(mergeCategoryOrder(categories, teams, names).map((c) => c.name)).toEqual([
    "Favorites",
    "Engineering",
    "Design",
    "Direct Messages",
  ]);
});
