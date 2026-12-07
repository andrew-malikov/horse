import type { Post } from "@mattermost/types/posts";
import { expect, it } from "vitest";

import { attachmentTexts, permalinks } from "./attachments";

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

it("finds the posts a text links to on the server, each once", () => {
  const a = "v00407iqojo045qsvrs2do0dil";
  const b = "abcdefghijklmnopqrstuvwxyz";
  const text = `see https://chat.example.com/ozon/pl/${a} and <https://chat.example.com/x/pl/${b}>, again https://chat.example.com/ozon/pl/${a} but not https://other.example.com/ozon/pl/${b}`;
  expect(permalinks(text, "https://chat.example.com")).toEqual([a, b]);
});
