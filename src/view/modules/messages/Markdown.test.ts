import { createElement } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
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

it("shows the visible match from a long Markdown message without exposing link markup", () => {
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, {
      text: `${"Earlier line. ".repeat(25)}\nRead the [**release plan**](https://example.test/plan).`,
      searchTerms: ["release plan"],
    }),
  );
  expect(html).toMatch(/….*Read the <mark[^>]*>release plan<\/mark>\./);
  expect(html).not.toContain("example.test");
});

it.each([false, true])("fades a card excerpt only past 128 characters (%s)", (overflow) => {
  const line = `${"a".repeat(125)}👩🏽‍💻`;
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, {
      text: `A\n**${line}${overflow ? "Z" : ""}**`,
      excerpt: true,
    }),
  );
  expect(html).toContain(`A\n<strong>${line}</strong>`);
  expect(html.includes("data-quote-truncated")).toBe(overflow);
  expect(html).not.toContain("Z");
});

it("separates quoted lines from the reply in a message card", () => {
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, { text: "> one\n> **two**\n\nreply", excerpt: true }),
  );
  expect(html).toMatch(/role="blockquote"[^>]*>one\n<strong>two<\/strong><\/span>reply/);
});

it("keeps a pipeline report aligned and fades before a partial results row", () => {
  const title = "✅ wms-csharp-web-icargo-inbound: pipeline 2026-12-09 15:20:09 rsharafutdinovi";
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, {
      text: [
        `### ${title}`,
        "",
        "| ✅ Passed | ❌ Failed | ⚠️ Broken | ➖ Skipped |",
        "| :---: | :---: | :---: | :---: |",
        "| 493 | 0 | 0 | 0 |",
        `| 4 | 1 | 2 | ${"9".repeat(20)} |`,
      ].join("\n"),
      excerpt: true,
    }),
  );
  expect(html).toContain(`${title}</strong>`);
  expect(html).toContain('role="table"');
  expect([...html.matchAll(/role="columnheader"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual([
    "✅ Passed",
    "❌ Failed",
    "⚠️ Broken",
    "➖ Skipped",
  ]);
  expect([...html.matchAll(/role="cell"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual([
    "493",
    "0",
    "0",
    "0",
  ]);
  expect(html).toContain("data-quote-truncated");
});

it("opens profiles for @usernames, but not email addresses, @here or a sentence's dot", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: "cc @carol.d. and @bob, mail bob@x.test or @here, `@on_call`, `use @decorator`, [`@link`](https://example.org)",
    }),
  );
  const mentioned = [...html.matchAll(/<button[^>]*>(@[^<]*)<\/button>/g)].map((m) => m[1]);
  expect(mentioned).toEqual(["@carol.d", "@bob", "@on_call"]);
});

it("highlights broadcast mentions without offering a user profile", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, { text: "достойно @channel ⤴️ @here, @ALL. `@channel`" }),
  );
  expect([...html.matchAll(/<mark[^>]*>(@[^<]*)<\/mark>/g)].map((m) => m[1])).toEqual([
    "@channel",
    "@here",
    "@ALL",
  ]);
  expect(html).not.toContain("<button");
  expect(html).toMatch(/<code[^>]*>@channel<\/code>/);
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

it("shows a full preview when a message link is the only content of a list item", () => {
  const id = "abcdefghijklmnopqrstuvwxyz";
  const url = `https://chat.test/team/pl/${id}`;
  const html = renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(Markdown, {
        text: [
          `1. [тред 1](${url})`,
          `2. See [context](${url})`,
          `3. [details](${url}) here`,
          "",
          `- ${url}`,
        ].join("\n"),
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
  expect(html).toContain(">тред 1</span>");
  expect(html.match(/>Alice<\/span>/g)).toHaveLength(2);
  expect(html.match(/Fixed\./g)).toHaveLength(2);
  expect(html).toContain(">context</a>");
  expect(html).toContain(">details</a>");
});

it.each([
  { channelId: "other-dev-channel", channelLabels: 2 },
  { channelId: "dev-channel", channelLabels: 0 },
  { channelId: undefined, channelLabels: 2 },
])(
  "shows full previews with $channelLabels channel labels for $channelId",
  ({ channelId, channelLabels }) => {
    const id = "abcdefghijklmnopqrstuvwxyz";
    const url = `https://chat.test/team/pl/${id}`;
    const missing = "aaaaaaaaaaaaaaaaaaaaaaaaaa";
    const html = renderToStaticMarkup(
      createElement(Markdown, {
        channelId,
        text: [
          "See this thread",
          `  ${url}  `,
          `or ${url}`,
          `${url} for context`,
          `[Reproduction steps](${url})`,
          `https://chat.test/team/pl/${missing}`,
        ].join("\r\n"),
        quotes: [
          {
            id,
            origin: "https://chat.test",
            channel: "dev",
            channelId: "dev-channel",
            user: "Alice",
            username: "alice",
            text: "Fixed **in production**.",
          },
          { id: missing, origin: "https://chat.test", unavailable: "not-found" },
        ],
      }),
    );
    expect(html.match(/>Alice<\/span>/g)).toHaveLength(2);
    expect(html.match(/>@alice<\/span>/g)).toHaveLength(2);
    expect(html.match(/>dev<\/span>/g) ?? []).toHaveLength(channelLabels);
    expect(html.match(/Fixed <strong>in production<\/strong>\./g)).toHaveLength(4);
    expect(html).toContain(">Reproduction steps</span>");
    expect(html).toContain(">thread unavailable</span>");
    expect(html.match(/aria-label="Copy message link"/g)).toHaveLength(5);
  },
);

it("omits the code controls when a bot sends an empty fence", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, { text: "Incident summary\n***\n```\n\n```\n" }),
  );
  expect(html).toContain("Incident summary");
  expect(html).not.toContain("Copy code");
  expect(html).not.toContain("<pre");
});

it("renders alert tables with a single divider across all columns", () => {
  const text =
    "| | :fire: PROD | :fire: STG |\n|---|\n| P2 | [1](https://x.test) | 0 |\n| P3 | 2 | 4 |";
  const html = renderToStaticMarkup(createElement(Markdown, { text }));
  expect(html.match(/<th\b/g)).toHaveLength(3);
  expect(html.match(/<td\b/g)).toHaveLength(6);
  expect(html).toContain("🔥 PROD");
  expect(html).toContain('href="https://x.test"');
  const preview = renderToStaticMarkup(createElement(MarkdownPreview, { text, excerpt: true }));
  expect(preview.match(/role="cell"/g)).toHaveLength(6);
});

it("leaves example tables inside code fences alone", () => {
  const text = "~~~\n| A | B |\n|---|\n| 1 | 2 |\n~~~";
  const html = renderToStaticMarkup(createElement(MarkdownPreview, { text }));
  expect(html).toContain("|---|");
});

it("highlights labelled code while preserving blank lines and literal markup for copying", async () => {
  const source = 'const tag = "<script>";\n\n  console.log(tag);\n';
  const stream = await renderToReadableStream(
    createElement(Markdown, { text: "```ts\n" + source + "```" }),
  );
  await stream.allReady;
  const html = await new Response(stream).text();
  const code = html.match(/<code[^>]*>(.*?)<\/code>/s)?.[1] ?? "";
  expect(code).toContain("<span");
  expect(code.replace(/<[^>]+>/g, "")).toBe(
    "const tag = &quot;&lt;script&gt;&quot;;\n\n  console.log(tag);\n",
  );
});

it("keeps unfamiliar code fences readable", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, { text: "```unknown-language\nhello <world>\n```" }),
  );
  expect(html).toContain("hello &lt;world&gt;\n");
});
