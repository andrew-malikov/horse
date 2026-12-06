import type { Client4 } from "@mattermost/client";
import type { CustomEmoji } from "@mattermost/types/emojis";
import type { Post } from "@mattermost/types/posts";

import { cached } from "./cached";
import { log } from "./log";

/** The `:name:` shortcodes in a text, each once. */
export const emojiNames = (text: string) => [
  ...new Set(Array.from(text.matchAll(/:([\w+-]+):/g), ([, name]) => name!)),
];

/**
 * Finds the images of the custom emoji a post uses, as data URIs by name. Each image, and each
 * name looked up, is asked for once per session.
 */
export function customEmojis(client: Client4) {
  const image = cached(async (id) => {
    const response = await fetch(client.getCustomEmojiImageUrl(id), {
      headers: { Authorization: `Bearer ${client.getToken()}` },
    });
    const type = response.headers.get("Content-Type") ?? "";
    if (!response.ok || !type.startsWith("image/"))
      throw new Error(`Emoji ${id}: ${response.status} ${type}`);
    return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
  });

  // A name that isn't a custom emoji is remembered as such too.
  const named = cached((name) =>
    client.getCustomEmojiByName(name).catch((error: { status_code?: number }) => {
      if (error.status_code === 404) return undefined;
      throw error;
    }),
  );

  // Thread lists send root posts without metadata, so their emoji are found by name instead.
  const used = async (post: Post): Promise<CustomEmoji[]> =>
    post.metadata?.emojis ??
    (
      await Promise.all(emojiNames(post.message).map((name) => named(name).catch(() => undefined)))
    ).filter((emoji) => emoji !== undefined);

  return async (post: Post) => {
    const emojis: Record<string, string> = {};
    await Promise.all(
      (await used(post)).map(async ({ id, name }) => {
        try {
          emojis[name] = await image(id);
        } catch (error) {
          // It stays as its `:name:` text.
          log.error("mattermost", "emoji", { error });
        }
      }),
    );
    return emojis;
  };
}
