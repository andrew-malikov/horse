import { expect, it } from "vitest";
import { channelActivity } from "./inbox";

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
