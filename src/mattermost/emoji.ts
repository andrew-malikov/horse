import type { Client4 } from "@mattermost/client";
import type { CustomEmoji } from "@mattermost/types/emojis";
import type { Post } from "@mattermost/types/posts";
import type { CustomEmojiPreview } from "@domain/thread";
import { emojiNames, standardEmoji } from "@shared/emoji";

import { postAttachments, postText } from "./attachments";
import { cached } from "./cached";
import { fetchImage } from "./image";
import { log } from "../log";

/** Shares authenticated emoji images between posts and the reaction picker. */
export function customEmojis(client: Client4) {
  const image = cached((id) => fetchImage(client, client.getCustomEmojiImageUrl(id)));
  const preview = async ({ name, id }: CustomEmoji): Promise<CustomEmojiPreview> => {
    try {
      return { name, src: await image(id) };
    } catch (error) {
      log.error("mattermost", "emoji", { error });
      return { name };
    }
  };

  // A name that isn't a custom emoji is remembered as such too.
  const named = cached((name) =>
    client.getCustomEmojiByName(name).catch((error: { status_code?: number }) => {
      if (error.status_code === 404) return undefined;
      throw error;
    }),
  );
  const findCustom = (name: string) =>
    standardEmoji(name) ? undefined : named(name).catch(() => undefined);

  // Thread lists send root posts without metadata, so their emoji are found by name instead.
  const used = async (post: Post): Promise<CustomEmoji[]> => {
    const embedded = post.metadata?.emojis ?? [];
    const names = new Set([
      ...(post.metadata?.emojis ? [] : emojiNames(postText(post))),
      ...postAttachments(post).flatMap(
        ({ actions }) => actions?.flatMap(({ name }) => emojiNames(name)) ?? [],
      ),
      ...(post.metadata?.reactions ?? []).map(({ emoji_name }) => emoji_name),
    ]);
    for (const emoji of embedded) names.delete(emoji.name);
    const lookedUp = await Promise.all([...names].map(findCustom));
    return [...embedded, ...lookedUp.filter((emoji) => emoji !== undefined)];
  };

  return {
    forName: async (name: string) => {
      const emoji = await findCustom(name);
      return emoji && (await preview(emoji)).src;
    },
    forPost: async (post: Post) => {
      const resolved = await Promise.all((await used(post)).map(preview));
      return Object.fromEntries(
        resolved.flatMap(({ name, src }) => (src ? [[name, src] as const] : [])),
      );
    },
    forPicker: async (term: string) => {
      try {
        const matches = !term
          ? await client.getCustomEmojis(0, 12, "name")
          : term.length < 3
            ? await client.autocompleteCustomEmoji(term)
            : await client.searchCustomEmoji(term);
        // The picker requests visible images by name. Keep the IDs from this search
        // so each image only needs one request, even for a broad query.
        const rank = ({ name }: CustomEmoji) => Number(name !== term);
        return (matches ?? [])
          .toSorted((a, b) => rank(a) - rank(b))
          .map((emoji) => {
            named.set(emoji.name, emoji);
            return { name: emoji.name };
          });
      } catch (error) {
        if ((error as { status_code?: number }).status_code === 501) return [];
        throw error;
      }
    },
  };
}
