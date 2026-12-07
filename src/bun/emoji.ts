import type { Client4 } from "@mattermost/client";
import type { CustomEmoji } from "@mattermost/types/emojis";
import type { Post } from "@mattermost/types/posts";

import { postText } from "./attachments";
import { cached } from "./cached";
import { fetchImage } from "./image";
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
  const image = cached((id) => fetchImage(client, client.getCustomEmojiImageUrl(id)));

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
      await Promise.all(
        emojiNames(postText(post)).map((name) => named(name).catch(() => undefined)),
      )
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
