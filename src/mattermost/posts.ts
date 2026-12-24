import type { MessageFile } from "@domain/file";
import type { FileInfo } from "@mattermost/types/files";
import { type Client4, ClientError } from "@mattermost/client";
import type { Post } from "@mattermost/types/posts";
import type { UserProfile } from "@mattermost/types/users";
import type { Message, Quote } from "@domain/thread";
import { parseMeetingLink } from "@domain/meeting";
import { log } from "../log";
import { cached } from "./cached";
import { fullName } from "./directory";
import { fetchImage } from "./image";
import { GatewaySessionError } from "./cookie";
import { postAttachments, permalinks, postText } from "./attachments";
import { customEmojis } from "./emoji";
import { customStatus } from "./status";

export const isSystemPost = (post: Post) => post.type.startsWith("system_");

export const visiblePost = (post: Post) =>
  !isSystemPost(post) || (post.type !== "system_ephemeral" && !!postText(post).trim());

export function postReader(
  client: Client4,
  url: string,
  userId: string,
  {
    userById,
    username,
    avatar,
    channelOf,
    original,
  }: {
    userById: (id: string) => Promise<UserProfile>;
    username: (id: string) => Promise<string>;
    avatar: (id: string) => Promise<string | undefined>;
    original: (file: FileInfo) => MessageFile | undefined;
    channelOf: (id: string) => Promise<{ channel: string }>;
  },
) {
  const postLocations = new Map<string, string[]>();
  const { forName: emojiImage, forPost: emojis, forPicker: reactionEmojis } = customEmojis(client);
  // shortcut: every preview seen stays in memory for the session; bound the cache if that grows too big.
  const preview = cached((id) => fetchImage(client, client.getFilePreviewUrl(id, 0)));
  // A file without a preview, like a PDF, or whose preview fails to load, shows by name only.
  const files = (post: Post) =>
    Promise.all(
      (post.metadata?.files ?? []).map(async (file) => {
        const { id, name, has_preview_image, width, height } = file;
        const dimensions = width > 0 && height > 0 ? { width, height } : undefined;
        try {
          const source = original(file);
          if (source?.kind || !has_preview_image)
            return { id, name, dimensions, kind: source?.kind, src: source?.src };
          return { id, name, dimensions, src: await preview(id), originalSrc: source?.src };
        } catch (error) {
          log.error("mattermost", "preview", { error });
          return { id, name };
        }
      }),
    );
  const reactions = async (post: Post) => {
    const list = post.metadata?.reactions ?? [];
    const names = await Promise.all(list.map(({ user_id }) => username(user_id)));
    const users: Record<string, string[]> = {};
    list.forEach(({ emoji_name }, i) => (users[emoji_name] ??= []).push(names[i]!));
    return users;
  };
  const quotedIn = new Map<string, Set<string>>();
  const linked = cached((id) => client.getPost(id));
  const loadQuote = async (id: string): Promise<Quote> => {
    const quoted = await linked(id).catch((error: unknown) => {
      if (error instanceof ClientError && error.status_code === 403) return "forbidden";
      if (
        (error instanceof ClientError && error.status_code === 404) ||
        (error instanceof GatewaySessionError && error.status === 404)
      )
        return "not-found";
      throw error;
    });
    if (typeof quoted === "string") return { id, origin: url, unavailable: quoted };
    if (quoted.delete_at) return { id, origin: url, unavailable: "not-found" };
    const author = await userById(quoted.user_id);
    return {
      id,
      origin: url,
      channelId: quoted.channel_id,
      user: fullName(author),
      username: author.username,
      avatar: await avatar(quoted.user_id),
      text: postText(quoted),
      emojis: await emojis(quoted),
      channel: (await channelOf(quoted.channel_id)).channel,
    };
  };
  const quotes = async (text: string, post?: Post) => {
    const found = await Promise.all(
      permalinks(text, url).map((id) => {
        if (post) {
          const locations = quotedIn.get(id) ?? new Set<string>();
          locations.add(post.channel_id);
          locations.add(post.root_id || post.id);
          quotedIn.set(id, locations);
        }
        return loadQuote(id).catch((error) => {
          log.error("mattermost", "quote", { error });
          return undefined;
        });
      }),
    );
    return found.filter((quote) => quote !== undefined);
  };
  const statusOf = async (user: UserProfile) => {
    const shown = customStatus(user.props?.customStatus);
    return shown && { ...shown, emojiSrc: shown.emoji ? await emojiImage(shown.emoji) : undefined };
  };
  const toMessage = async (post: Post): Promise<Message> => {
    postLocations.set(post.id, [post.channel_id, post.root_id || post.id]);
    if (isSystemPost(post) && post.type !== "system_ephemeral") {
      return {
        id: post.id,
        channelId: post.channel_id,
        user: "System",
        username: "",
        systemType: post.type,
        at: post.create_at,
        text: postText(post),
      };
    }
    const author = await userById(post.user_id);
    const type = post.props?.type || post.type;
    const meeting =
      type === "meeting" || type === "custom_jitsi" || type === "custom_meetzone_call"
        ? (parseMeetingLink(post.props?.meeting_link) ?? parseMeetingLink(post.props?.meeting_url))
        : undefined;
    const title = [post.props?.meeting_topic, post.props?.default_meeting_topic]
      .find((value): value is string => typeof value === "string" && value.trim() !== "")
      ?.trim();
    return {
      id: post.id,
      channelId: post.channel_id,
      user: fullName(author),
      authorId: author.is_bot ? undefined : author.id,
      username: author.username,
      customStatus: await statusOf(author).catch(() => undefined),
      avatar: await avatar(post.user_id),
      at: post.create_at,
      text: post.message,
      priority: post.metadata?.priority?.priority || undefined,
      meeting: meeting && { ...meeting, title },
      edited: post.edit_at > 0,
      bot: post.props?.from_bot === "true" || post.props?.from_webhook === "true",
      attachments: meeting && type === "custom_meetzone_call" ? [] : postAttachments(post),
      emojis: await emojis(post),
      files: await files(post),
      reactions: await reactions(post),
      myReactions: post.metadata?.reactions
        ?.filter(({ user_id }) => user_id === userId)
        .map(({ emoji_name }) => emoji_name),
      quotes: await quotes(postText(post), post),
    };
  };

  return {
    quotes,
    toMessage,
    loadQuote,
    emojis,
    emojiImage,
    reactionEmojis,
    statusOf,
    linked,
    quotedIn,
    postLocations,
  };
}
