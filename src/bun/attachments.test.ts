import type { Post } from "@mattermost/types/posts";
import { expect, it } from "vitest";

import { attachmentTexts } from "./attachments";

it("turns each of a bot's attachments into markdown", () => {
  const post = {
    message: "hi",
    props: {
      attachments: [
        {
          author_name: "bot",
          title: "Checklist",
          title_link: "https://x",
          text: "line 1\nline 2",
          fields: [{ title: "Owner", value: "@me" }],
        },
        { text: "second" },
      ],
    },
  } as unknown as Post;
  expect(attachmentTexts(post)).toEqual([
    "**bot**\n\n**[Checklist](https://x)**\n\nline 1\nline 2\n\n**Owner**\n@me",
    "second",
  ]);
});
