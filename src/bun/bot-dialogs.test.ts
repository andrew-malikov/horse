import { expect, it } from "bun:test";
import type { BotDialog } from "@domain/bot";
import { botDialogs } from "./bot-dialogs";

it("opens only locally triggered dialogs in the originating channel regardless of delivery order", () => {
  const opened: BotDialog[] = [];
  const dialogs = botDialogs((request) => opened.push(request));
  const event = (trigger_id: string) => ({
    post_id: "post",
    dialog: JSON.stringify({ trigger_id, url: "callback", dialog: { title: "Search" } }),
  });
  dialogs.received(event("another-client"));
  dialogs.received(event("early"));
  dialogs.triggered("late", "chat");
  expect(opened).toHaveLength(0);
  dialogs.triggered("early", "dm");
  dialogs.received(event("late"));
  expect(opened).toMatchObject([
    { channelId: "dm", trigger_id: "early", post_id: "post" },
    { channelId: "chat", trigger_id: "late", post_id: "post" },
  ]);
});
