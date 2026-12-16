import { Client4 } from "@mattermost/client";
import type { Post } from "@mattermost/types/posts";
import { expect, it } from "vitest";

import { emojiNames } from "@shared/emoji";
import { customEmojis } from "./emoji";

it("finds each shortcode once, including ones that are just numbers between colons", () => {
  expect(emojiNames(":opszone_p2: [PROD] :+1: at 10:30:00 :opszone_p2:")).toEqual([
    "opszone_p2",
    "+1",
    "30",
  ]);
});

it("loads custom status and bot button images and resolves built-in aliases locally", async () => {
  const client = new Client4();
  const lookups: string[] = [];
  client.getCustomEmojiByName = async (name) => {
    lookups.push(name);
    return {
      id: "custom",
      name,
      category: "custom",
      create_at: 0,
      update_at: 0,
      delete_at: 0,
      creator_id: "",
    };
  };
  const gif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  client.getCustomEmojiImageUrl = () => gif;

  const { forName, forPost } = customEmojis(client);
  expect(await forName("lion_face")).toBeUndefined();
  expect(await forName("pepe-dance")).toBe(gif);
  const post = {
    metadata: { emojis: [] },
    props: { attachments: [{ actions: [{ id: "go", name: ":warning: Go :custom-go:" }] }] },
  } as unknown as Post;
  expect(await forPost(post)).toEqual({ "custom-go": gif });
  expect(lookups).toEqual(["pepe-dance", "custom-go"]);
});
