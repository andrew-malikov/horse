import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Markdown, MarkdownPreview } from "./Markdown";

it("previews a post as inline formatting only, so it fits one line inside a button", () => {
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, {
      text: "##### ~~:fire: :opszone_p2: [PROD] slow `pvz-api`~~\n**Description**: see [alert](https://x.test)\n\n- one",
    }),
  );
  expect(html).toMatch(/<del>🔥 :opszone_p2: \[PROD\] slow <code[^>]*>pvz-api<\/code><\/del>/);
  expect(html).toContain("<strong>Description</strong>: see alert");
  expect(html).not.toMatch(/<(h5|a|br|p|ul|li)\b/);
});

it("shows a custom emoji the post carries as its image, and only that one", () => {
  const src = "data:image/png;base64,AAAA";
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, {
      text: ":opszone_p2: :constructor: ![remote](https://x.test/a.png)",
      emojis: { opszone_p2: src },
    }),
  );
  expect(html).toContain(`src="${src}" alt=":opszone_p2:"`);
  expect(html).toContain(":constructor:");
  expect(html).not.toContain("x.test");
});

it("turns @usernames into mentions, but not email addresses, @here or a sentence's dot", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: "cc @carol.d. and @bob, mail bob@x.test or @here, `@code`",
    }),
  );
  const mentioned = [...html.matchAll(/<button[^>]*>(@[^<]*)<\/button>/g)].map((m) => m[1]);
  expect(mentioned).toEqual(["@carol.d", "@bob"]);
});

it("only previews the linked destination on the server where the post was found", () => {
  const id = "abcdefghijklmnopqrstuvwxyz";
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: `[post](https://chat.test/team/pl/${id}) [other server](https://other.test/team/pl/${id}) [missing](https://chat.test/team/pl/aaaaaaaaaaaaaaaaaaaaaaaaaa)`,
      quotes: [
        {
          id,
          origin: "https://chat.test",
          channel: "dev",
          user: "Alice",
          username: "alice",
          text: "Fixed.",
        },
      ],
    }),
  );
  expect(html).toContain("Fixed.");
  expect(html).not.toContain(">post</a>");
  expect(html).toContain(">other server</a>");
  expect(html).toContain(">missing</a>");
});
