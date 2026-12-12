import type { Post } from "@mattermost/types/posts";
import { isMessageAttachmentArray } from "@mattermost/types/message_attachments";
import { type Message, permalinkPath } from "@domain/thread";

/** A post's message attachments (what bots and integrations send), with their actions. */
export const postAttachments = (post: Post): NonNullable<Message["attachments"]> => {
  const attachments = post.props?.attachments;
  if (!isMessageAttachmentArray(attachments)) return [];
  const link = (label: string, url?: string) => (url ? `[${label}](${url})` : label);
  return attachments
    .map(
      ({
        pretext,
        author_name,
        author_link,
        title,
        title_link,
        text,
        fields,
        footer,
        actions,
      }) => ({
        actions: actions?.flatMap((action) => {
          const { type, id, name, style, tooltip, cookie, disabled } = action;
          if (!id || !name) return [];
          const base = { id, name, style, tooltip, cookie, disabled };
          if (!type || type === "button") return [base];
          if (type !== "select") return [];
          const { options, default_option, data_source } = action;
          const source =
            data_source === "users" || data_source === "channels" ? data_source : undefined;
          if (!options?.length && !source) return [];
          return [{ ...base, options, defaultOption: default_option, source }];
        }),
        text: [
          pretext,
          author_name && `**${link(author_name, author_link)}**`,
          title && `**${link(title, title_link)}**`,
          text,
          ...(fields ?? []).map((field) =>
            [field.title && `**${field.title}**`, field.value].filter(Boolean).join("\n"),
          ),
          footer,
        ]
          .filter(Boolean)
          .join("\n\n"),
      }),
    )
    .filter(({ text, actions }) => text.trim() || actions?.length);
};

/** A post's text followed by its attachments, for places that show it as one text. */
export const postText = (post: Post) =>
  [post.message, ...postAttachments(post).map(({ text }) => text)].filter(Boolean).join("\n\n");

/** Ids of the posts the text links to on the server at `origin`, each once, in order. */
export const permalinks = (text: string, origin: string) => {
  const escaped = origin.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const pattern = new RegExp(`${escaped}${permalinkPath}`, "g");
  return [...new Set(Array.from(text.matchAll(pattern), (match) => match[1]!))];
};
