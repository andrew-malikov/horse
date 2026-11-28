import type { ElementType } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkEmoji from "remark-emoji";
import remarkGfm from "remark-gfm";

// Mattermost, unlike CommonMark, turns a single newline into a line break.
// shortcut: remark-emoji misses some Mattermost aliases (:thumbsup:, :thinking_face:) and all custom emoji; map Mattermost's own names when that shows.
const plugins = [remarkGfm, remarkBreaks, remarkEmoji];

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
  pre: styled(
    "pre",
    "bg-muted overflow-x-auto rounded-md p-3 font-mono text-[0.9em] [&>code]:bg-transparent [&>code]:p-0",
  ),
  ul: styled("ul", "list-disc pl-5"),
  ol: styled("ol", "list-decimal pl-5"),
  blockquote: styled("blockquote", "text-muted-foreground border-l-2 pl-3"),
  table: styled("table", "block overflow-x-auto text-sm"),
  th: styled("th", "border px-2 py-1 text-left font-semibold"),
  td: styled("td", "border px-2 py-1"),
};

/** A post or agent answer as Mattermost-flavoured Markdown; raw HTML in it stays inert. */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
      <ReactMarkdown remarkPlugins={plugins} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

// Everything else, links and blocks included, unwraps to its text so a preview stays one line.
const inline = ["strong", "em", "del", "code"];

/** A post's text as one line of inline formatting, for places like a list row that is itself a button. */
export function MarkdownPreview({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={plugins}
      allowedElements={inline}
      unwrapDisallowed
      components={{ code }}
    >
      {text}
    </ReactMarkdown>
  );
}
