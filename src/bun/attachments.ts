import type { Post } from "@mattermost/types/posts";
import { isMessageAttachmentArray } from "@mattermost/types/message_attachments";

/** A post's message attachments (what bots and integrations send), each as markdown. */
export const attachmentTexts = (post: Post) => {
  const attachments = post.props?.attachments;
  if (!isMessageAttachmentArray(attachments)) return [];
  const link = (label: string, url?: string) => (url ? `[${label}](${url})` : label);
  return attachments.map(
    ({ pretext, author_name, author_link, title, title_link, text, fields, footer }) =>
      [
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
  );
};

/** A post's text followed by its attachments, for places that show it as one text. */
export const postText = (post: Post) =>
  [post.message, ...attachmentTexts(post)].filter(Boolean).join("\n\n");
