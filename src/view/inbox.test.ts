import { expect, it } from "vitest";
import { channelActivity, recentChannels } from "./inbox";

it("counts unread channels once and includes muted channels only for mentions", () => {
  const channel = { name: "Design", lastAt: 1, unread: true, muted: false, mentions: 0 };
  const totals = channelActivity([
    {
      name: "Favorites",
      channels: [
        { ...channel, id: "ordinary" },
        { ...channel, id: "muted", muted: true },
      ],
    },
    {
      name: "Channels",
      channels: [
        { ...channel, id: "both", mentions: 3 },
        { ...channel, id: "reply", muted: true, unread: false, mentions: 1 },
      ],
    },
  ]);
  expect(totals).toEqual({ unread: 3, mentions: 4 });
});

it("shows the seven most recent interactions across categories, ignoring unrelated posts", () => {
  const channels = Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    name: String(i),
    lastInteractionAt: i || undefined,
    lastViewedAt: 200 - i,
    lastAt: 100 - i,
    muted: false,
    mentions: 0,
  }));
  const result = recentChannels([
    { name: "Channels", channels: channels.slice(0, 6) },
    { name: "Direct Messages", channels: channels.slice(6) },
  ]);
  expect(result.map((c) => c.id)).toEqual(["9", "8", "7", "6", "5", "4", "3"]);
  expect(recentChannels([{ name: "Channels", channels: channels.slice(0, 1) }])).toEqual([]);
});
