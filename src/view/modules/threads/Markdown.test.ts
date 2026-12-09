import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { TooltipProvider } from "@view/components/ui/tooltip";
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

it("renders both Mattermost names for the lion emoji", () => {
  const html = renderToStaticMarkup(createElement(MarkdownPreview, { text: ":lion_face: :lion:" }));
  expect(html).toBe("🦁 🦁");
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

it("opens the same profile card for plain and profile-linked mentions", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: [
        "[@alice](https://people.test/profile/alice)",
        "\u200B@bob",
        "[@carol.d](https://people.test/profile/carol.d)",
        "[@alice](https://people.test/profile/dave)",
        "[@alice](https://example.test/docs)",
        "[Alice's profile](https://people.test/profile/alice)",
      ].join("\n"),
    }),
  );
  const mentioned = [...html.matchAll(/<button[^>]*>(@[^<]*)<\/button>/g)].map((m) => m[1]);
  expect(mentioned).toEqual(["@alice", "@bob", "@carol.d"]);
  expect(html).toContain('href="https://people.test/profile/dave"');
  expect(html).toContain('href="https://example.test/docs"');
  expect(html).toContain(">Alice&#x27;s profile</a>");
});

it("only previews the linked destination on the server where the post was found", () => {
  const id = "abcdefghijklmnopqrstuvwxyz";
  const url = `https://chat.test/team/pl/${id}`;
  const html = renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(Markdown, {
        text: `${url} <${url}> [**post**](${url}) [${url}](${url}) [other server](https://other.test/team/pl/${id}) [missing](https://chat.test/team/pl/aaaaaaaaaaaaaaaaaaaaaaaaaa)`,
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
    ),
  );
  expect(html.match(/aria-label="Copy message link"/g)).toHaveLength(2);
  expect(html.match(/Fixed\./g)).toHaveLength(2);
  expect(html).toContain("><strong>post</strong></a>");
  expect(html).toContain(`>${url}</a>`);
  expect(html).toContain(">other server</a>");
  expect(html).toContain(">missing</a>");
});
