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

it("shows all unmuted channels with messages by latest message time across categories", () => {
  const channels = Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    name: String(i),
    lastViewedAt: 200 - i,
    lastAt: i,
    muted: i === 8,
    mentions: 0,
  }));
  const result = recentChannels([
    { name: "Channels", channels: channels.slice(0, 6) },
    { name: "Direct Messages", channels: channels.slice(6) },
  ]);
  expect(result.map((c) => c.id)).toEqual(["9", "7", "6", "5", "4", "3", "2", "1"]);
  expect(recentChannels([{ name: "Channels", channels: channels.slice(0, 1) }])).toEqual([]);
});

it("keeps people visible alongside busy channels and leaves group chats when people are hidden", () => {
  const channel = { name: "Chat", muted: false, mentions: 0 };
  const categories = [
    {
      name: "Favorites",
      channels: [
        ...Array.from({ length: 7 }, (_, i) => ({ ...channel, id: String(i), lastAt: 10 + i })),
        { ...channel, id: "group", direct: true, kind: "Group message", lastAt: 20 },
        ...Array.from({ length: 5 }, (_, i) => ({
          ...channel,
          id: "dm" + (i + 1),
          direct: true,
          kind: "Direct message",
          lastAt: i + 1,
          muted: i === 4,
        })),
      ],
    },
  ];
  const chats = ["group", "6", "5", "4", "3", "2", "1", "0"];
  expect(recentChannels(categories).map((c) => c.id)).toEqual([
    ...chats,
    "dm4",
    "dm3",
    "dm2",
    "dm1",
  ]);
  expect(recentChannels(categories, false).map((c) => c.id)).toEqual(chats);
});
