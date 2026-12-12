import type { Post } from "@mattermost/types/posts";
import { isMessageAttachmentArray } from "@mattermost/types/message_attachments";
import { permalinkPath } from "@domain/thread";

/** A post's message attachments (what bots and integrations send), with their buttons. */
export const postAttachments = (post: Post) => {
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
        buttons: actions?.flatMap(({ type, id, name, style, tooltip, cookie, disabled }) =>
          (!type || type === "button") && id && name
            ? [{ id, name, style, tooltip, cookie, disabled }]
            : [],
        ),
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
    .filter(({ text, buttons }) => text.trim() || buttons?.length);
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
