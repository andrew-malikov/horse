import { Client4 } from "@mattermost/client";
import type { Post } from "@mattermost/types/posts";
import { expect, it } from "vitest";

import { emojiNames } from "@shared/emoji";
import { customEmojis } from "./emoji";

const gif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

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
  client.getCustomEmojiImageUrl = () => gif;

  const { forName, forPost } = customEmojis(client, (src) => src);
  expect(await forName("lion_face")).toBeUndefined();
  expect(await forName("pepe-dance")).toBe(gif);
  const post = {
    metadata: { emojis: [] },
    props: { attachments: [{ actions: [{ id: "go", name: ":warning: Go :custom-go:" }] }] },
  } as unknown as Post;
  expect(await forPost(post)).toEqual({ "custom-go": gif });
  expect(lookups).toEqual(["pepe-dance", "custom-go"]);
});

it("keeps all custom search matches and puts the exact name first", async () => {
  const client = new Client4();
  const names = [...Array.from({ length: 60 }, (_, i) => `many_thanks_${i}`), "thanks"];
  client.searchCustomEmoji = async (term) =>
    names
      .filter((name) => name.includes(term))
      .map((name) => ({
        id: name,
        name,
        category: "custom",
        create_at: 0,
        update_at: 0,
        delete_at: 0,
        creator_id: "",
      }));
  const downloads: string[] = [];
  client.getCustomEmojiImageUrl = (id) => {
    downloads.push(id);
    return gif;
  };
  const { forPicker, forName } = customEmojis(client, (src) => src);
  const matches = await forPicker("tha");
  expect(matches.map((item) => item.name)).toContain("many_thanks_59");
  expect(downloads).toEqual([]);
  expect(await forName("many_thanks_59")).toBe(gif);
  expect((await forPicker("thanks"))[0]?.name).toBe("thanks");
  expect(matches.map((item) => item.name).sort()).toEqual(names.sort());
});
