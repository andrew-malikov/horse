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
import { GatewaySessionError } from "./cookie";
import { postAttachments, permalinks, postText } from "./attachments";
import { customEmojis } from "./emoji";
import { customStatus } from "./status";

export const isSystemPost = (post: Post) => post.type.startsWith("system_");

export const visiblePost = (post: Post) =>
  !isSystemPost(post) || (post.type !== "system_ephemeral" && !!postText(post).trim());

function postMeeting(type: unknown, props: Post["props"]) {
  if (type !== "meeting" && type !== "custom_jitsi" && type !== "custom_meetzone_call") return;
  const meeting = parseMeetingLink(props.meeting_link) ?? parseMeetingLink(props.meeting_url);
  if (!meeting) return;
  const title = [props.meeting_topic, props.default_meeting_topic]
    .find((value): value is string => typeof value === "string" && value.trim() !== "")
    ?.trim();
  return { ...meeting, title };
}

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
    image,
  }: {
    userById: (id: string) => Promise<UserProfile>;
    username: (id: string) => Promise<string>;
    avatar: (id: string) => string | undefined;
    image: (url: string) => string | undefined;
    original: (file: FileInfo) => MessageFile | undefined;
    channelOf: (id: string) => Promise<{ channel: string }>;
  },
) {
  const postLocations = new Map<string, string[]>();
  const {
    forName: emojiImage,
    forPost: emojis,
    forPicker: reactionEmojis,
  } = customEmojis(client, image);
  const files = (post: Post) =>
    (post.metadata?.files ?? []).map((file) => {
      const { id, name, size, has_preview_image, width, height } = file;
      const dimensions = width > 0 && height > 0 ? { width, height } : undefined;
      try {
        const source = original(file);
        if (source?.kind || !has_preview_image)
          return { id, name, size, dimensions, kind: source?.kind, src: source?.src };
        return {
          id,
          name,
          size,
          dimensions,
          src: image(client.getFilePreviewUrl(id, 0)),
          originalSrc: source?.src,
        };
      } catch (error) {
        log.error("mattermost", "preview", { error });
        return { id, name };
      }
    });
  const reactions = async (post: Post) => {
    const list = post.metadata?.reactions;
    if (!list) return { reactions: {}, myReactions: undefined };
    const names = await Promise.all(list.map(({ user_id }) => username(user_id)));
    const users: Record<string, string[]> = {};
    const myReactions: string[] = [];
    list.forEach(({ emoji_name, user_id }, i) => {
      (users[emoji_name] ??= []).push(names[i]!);
      if (user_id === userId) myReactions.push(emoji_name);
    });
    return { reactions: users, myReactions };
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
    const [author, icons, source] = await Promise.all([
      userById(quoted.user_id),
      emojis(quoted),
      channelOf(quoted.channel_id),
    ]);
    return {
      id,
      origin: url,
      channelId: quoted.channel_id,
      user: fullName(author),
      username: author.username,
      avatar: avatar(quoted.user_id),
      text: postText(quoted),
      emojis: icons,
      channel: source.channel,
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
    const base = { id: post.id, channelId: post.channel_id, at: post.create_at };
    if (isSystemPost(post) && post.type !== "system_ephemeral") {
      return {
        ...base,
        user: "System",
        username: "",
        systemType: post.type,
        text: postText(post),
      };
    }
    const [author, icons, reacted, linkedQuotes] = await Promise.all([
      userById(post.user_id),
      emojis(post),
      reactions(post),
      quotes(postText(post), post),
    ]);
    const props = post.props ?? {};
    const type = props.type || post.type;
    const meeting = postMeeting(type, props);
    return {
      ...base,
      user: fullName(author),
      authorId: author.is_bot ? undefined : author.id,
      username: author.username,
      customStatus: await statusOf(author).catch(() => undefined),
      avatar: avatar(post.user_id),
      text: post.message,
      priority: post.metadata?.priority?.priority || undefined,
      meeting,
      edited: post.edit_at > 0,
      bot: props.from_bot === "true" || props.from_webhook === "true",
      attachments: meeting && type === "custom_meetzone_call" ? [] : postAttachments(post),
      emojis: icons,
      files: files(post),
      ...reacted,
      quotes: linkedQuotes,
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
