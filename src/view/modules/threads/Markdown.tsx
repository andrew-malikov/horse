import { quoteForLink, type Quote } from "@domain/thread";
import { Button } from "@view/components/ui/button";
import { Check, Copy, X } from "lucide-react";
import type { Root } from "mdast";
import { findAndReplace } from "mdast-util-find-and-replace";
import {
  createContext,
  type ComponentProps,
  type ElementType,
  useContext,
  useEffect,
  useState,
} from "react";
import ReactMarkdown, {
  type Components,
  type ExtraProps,
  type UrlTransform,
  defaultUrlTransform,
} from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkEmoji from "remark-emoji";
import remarkGfm from "remark-gfm";
import { Avatar } from "./Avatar";
import { CodeBlock } from "./CodeBlock";
import { QuickLook } from "./QuickLook";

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

/** Marks each `@handle` as a mention, leaving a trailing period as text. */
const mentions = () => (tree: Root) =>
  findAndReplace(
    tree,
    [
      /(?<![\w@])@([\w-]+(?:\.[\w-]+)*)/g,
      (match: string, handle: string) =>
        // Not a bare text node, which would merge into the text around it.
        !everyone.has(handle) && {
          type: "emphasis",
          children: [{ type: "text", value: match }],
          data: { hName: "span", hProperties: { dataMention: handle } },
        },
    ],
    // Email addresses and links keep their text.
    { ignore: ["link", "linkReference"] },
  );

/** A mention opens a quick look; any other span stays a span. */
const span = ({ node: _node, ...props }: ExtraProps & ComponentProps<"span">) => {
  const handle = (props as { "data-mention"?: string })["data-mention"];
  if (handle === undefined) return <span {...props} />;
  return (
    <QuickLook handle={handle}>
      <button type="button" className="bg-primary/15 text-primary rounded px-1 hover:underline">
        {props.children}
      </button>
    </QuickLook>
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

const Quotes = createContext<readonly Quote[] | undefined>(undefined);

function MarkdownLink({ node: _node, ...props }: ComponentProps<"a"> & ExtraProps) {
  const quotes = useContext(Quotes);
  const { href } = props;
  const quote = quotes?.length && href ? quoteForLink(quotes, href) : undefined;
  if (quote && href) return <QuoteLink href={href} quote={quote} />;

  // The app listens for new windows and opens them in the system browser.
  return (
    <a
      className="text-primary underline underline-offset-2"
      target="_blank"
      rel="noreferrer"
      {...props}
    />
  );
}

function QuoteLink({ href, quote }: { href: string; quote: Quote }) {
  const [feedback, setFeedback] = useState<"Copied" | "Copy failed">();
  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(undefined), 1500);
    return () => clearTimeout(timeout);
  }, [feedback]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(href);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy failed");
    }
  };

  return (
    <span
      role="group"
      aria-label="Linked message"
      className="bg-card inline-flex h-[1lh] max-w-[min(100%,24rem)] rounded-md border align-top"
    >
      <Button
        asChild
        variant="ghost"
        className="h-full min-w-0 shrink justify-start gap-1.5 rounded-e-none px-1.5 py-0 text-left text-[0.875em] leading-tight font-normal"
      >
        <a href={href} target="_blank" rel="noreferrer" title={`${quote.user} · ${quote.channel}`}>
          <Avatar name={quote.user} src={quote.avatar} className="size-4 shrink-0 text-[9px]" />
          <span className="max-w-[40%] shrink-0 truncate font-semibold">@{quote.username}</span>
          <span className="min-w-0 truncate">
            <MarkdownPreview text={quote.text.trim() || "Open message"} emojis={quote.emojis} />
          </span>
        </a>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Copy message link"
        title={feedback ?? "Copy message link"}
        className="h-full rounded-s-none border-s"
        onClick={copy}
      >
        {feedback === "Copied" ? <Check /> : feedback === "Copy failed" ? <X /> : <Copy />}
      </Button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
    </span>
  );
}

const components: Components = {
  h1: styled("h1", "text-xl font-semibold"),
  h2: styled("h2", "text-lg font-semibold"),
  h3: styled("h3", "font-semibold"),
  h4: styled("h4", "font-semibold"),
  h5: styled("h5", "font-semibold"),
  h6: styled("h6", "font-semibold"),
  a: MarkdownLink,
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
export function Markdown({
  text,
  emojis,
  quotes,
}: {
  text: string;
  emojis?: Emojis;
  quotes?: readonly Quote[];
}) {
  return (
    <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
      <Quotes value={quotes}>
        <ReactMarkdown
          remarkPlugins={[...plugins, mentions, customEmoji(emojis)]}
          urlTransform={urlTransform}
          components={components}
        >
          {text}
        </ReactMarkdown>
      </Quotes>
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
