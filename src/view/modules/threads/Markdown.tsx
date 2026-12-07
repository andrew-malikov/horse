import type { Root } from "mdast";
import { findAndReplace } from "mdast-util-find-and-replace";
import type { ComponentProps, ElementType } from "react";
import ReactMarkdown, {
  type Components,
  type ExtraProps,
  type UrlTransform,
  defaultUrlTransform,
} from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkEmoji from "remark-emoji";
import remarkGfm from "remark-gfm";
import { CodeBlock } from "./CodeBlock";
import { UserCard } from "./UserCard";

// Mattermost, unlike CommonMark, turns a single newline into a line break.
// shortcut: remark-emoji misses some Mattermost aliases (:thumbsup:, :thinking_face:); map Mattermost's own names when that shows.
const plugins = [remarkGfm, remarkBreaks, remarkEmoji];

type Emojis = Readonly<Record<string, string>>;

/** Replaces `:name:` with the image of a custom emoji the post carries; other names stay text. */
const customEmoji =
  (emojis: Emojis = {}) =>
  () =>
  (tree: Root) =>
    findAndReplace(tree, [
      /:([\w+-]+):/g,
      (_: string, name: string) =>
        Object.hasOwn(emojis, name) && {
          type: "image",
          url: emojis[name]!,
          alt: `:${name}:`,
          title: `:${name}:`,
          data: {
            hProperties: {
              className: ["inline", "h-[1.25em]", "align-text-bottom"],
              dataEmoji: true,
            },
          },
        },
    ]);

// Mattermost's mentions of everyone, not of a user.
const everyone = new Set(["all", "channel", "here"]);

/** Marks each `@username` so it renders as a mention; a dot ending it, like a sentence's, stays text. */
const mentions = () => (tree: Root) =>
  findAndReplace(
    tree,
    [
      /(?<![\w@])@([\w-]+(?:\.[\w-]+)*)/g,
      (match: string, username: string) =>
        // Not a bare text node, which would merge into the text around it.
        !everyone.has(username) && {
          type: "emphasis",
          children: [{ type: "text", value: match }],
          data: { hName: "span", hProperties: { dataMention: username } },
        },
    ],
    // Email addresses and links keep their text.
    { ignore: ["link", "linkReference"] },
  );

/** A mention opens a quick look at the user; any other span stays a span. */
const span = ({ node: _node, ...props }: ExtraProps & ComponentProps<"span">) => {
  const username = (props as { "data-mention"?: string })["data-mention"];
  if (username === undefined) return <span {...props} />;
  return (
    <UserCard username={username}>
      <button type="button" className="bg-primary/15 text-primary rounded px-1 hover:underline">
        {props.children}
      </button>
    </UserCard>
  );
};

// Custom emoji arrive as data URIs, which the default transform blanks out.
const urlTransform: UrlTransform = (url, key) =>
  key === "src" && url.startsWith("data:image/") ? url : defaultUrlTransform(url);

// Drops react-markdown's `node` prop so it doesn't land on the DOM element.
const styled =
  (Tag: ElementType, className: string, extra?: object) =>
  ({ node: _node, ...props }: ExtraProps & object) => (
    <Tag className={className} {...extra} {...props} />
  );

const code = styled("code", "bg-muted rounded px-1 font-mono text-[0.9em]");

const components: Components = {
  h1: styled("h1", "text-xl font-semibold"),
  h2: styled("h2", "text-lg font-semibold"),
  h3: styled("h3", "font-semibold"),
  h4: styled("h4", "font-semibold"),
  h5: styled("h5", "font-semibold"),
  h6: styled("h6", "font-semibold"),
  // The app listens for new windows and opens them in the system browser.
  a: styled("a", "text-primary underline underline-offset-2", {
    target: "_blank",
    rel: "noreferrer",
  }),
  code,
  pre: CodeBlock,
  ul: styled("ul", "list-disc pl-5"),
  ol: styled("ol", "list-decimal pl-5"),
  blockquote: styled("blockquote", "text-muted-foreground border-l-2 pl-3"),
  table: styled("table", "block overflow-x-auto text-sm"),
  th: styled("th", "border px-2 py-1 text-left font-semibold"),
  td: styled("td", "border px-2 py-1"),
  span,
};

/** A post or agent answer as Mattermost-flavoured Markdown; raw HTML in it stays inert. */
export function Markdown({ text, emojis }: { text: string; emojis?: Emojis }) {
  return (
    <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[...plugins, mentions, customEmoji(emojis)]}
        urlTransform={urlTransform}
        components={components}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

// Everything else, links and blocks included, unwraps to its text so a preview stays one line.
const inline = ["strong", "em", "del", "code"];

/** A post's text as one line of inline formatting, for places like a list row that is itself a button. */
export function MarkdownPreview({ text, emojis }: { text: string; emojis?: Emojis }) {
  return (
    <ReactMarkdown
      remarkPlugins={[...plugins, customEmoji(emojis)]}
      urlTransform={urlTransform}
      allowElement={(element) =>
        inline.includes(element.tagName) || element.properties.dataEmoji === true
      }
      unwrapDisallowed
      components={{ code }}
    >
      {text}
    </ReactMarkdown>
  );
}
