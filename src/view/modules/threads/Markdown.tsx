import { quoteForLink, type CustomStatus, type Quote } from "@domain/thread";
import { standardEmoji } from "@shared/emoji";
import { ConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@view/components/ui/tooltip";
import { Check, Copy, LoaderCircle, TriangleAlert, X } from "lucide-react";
import type { Root } from "mdast";
import { findAndReplace } from "mdast-util-find-and-replace";
import {
  createContext,
  type ComponentProps,
  type ElementType,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import ReactMarkdown, {
  type Components,
  type ExtraProps,
  type UrlTransform,
  defaultUrlTransform,
} from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { Avatar } from "./Avatar";
import { CodeBlock } from "./CodeBlock";
import { QuickLook } from "./QuickLook";

// Mattermost, unlike CommonMark, turns a single newline into a line break.
const plugins = [remarkGfm, remarkBreaks];

type Emojis = Readonly<Record<string, string>>;

/** Renders server images and standard emoji, leaving unknown shortcodes as text. */
const emojiShortcodes =
  (emojis: Emojis = {}) =>
  () =>
  (tree: Root) =>
    findAndReplace(tree, [
      /:([\w+-]+):/g,
      (_: string, name: string) => {
        const src = Object.hasOwn(emojis, name) ? emojis[name] : undefined;
        if (!src) return standardEmoji(name) ?? false;
        return {
          type: "image",
          url: src,
          alt: `:${name}:`,
          title: `:${name}:`,
          data: {
            hProperties: {
              className: ["inline", "h-[1.25em]", "align-text-bottom"],
              dataEmoji: true,
            },
          },
        };
      },
    ]);

// Mattermost's mentions of everyone, not of a user.
const everyone = new Set(["all", "channel", "here"]);
const mentionToken = /@([\w-]+(?:\.[\w-]+)*)/;
const inlineMention = new RegExp(String.raw`(?<![\w@])${mentionToken.source}`, "g");
const mentionLabel = new RegExp(`^${mentionToken.source}$`);

/** Marks each `@handle` as a mention, leaving a trailing period as text. */
const mentions = () => (tree: Root) =>
  findAndReplace(
    tree,
    [
      inlineMention,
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
  return <Mention handle={handle} />;
};

function Mention({ handle }: { handle: string }) {
  return (
    <QuickLook handle={handle}>
      <button type="button" className="bg-primary/15 text-primary rounded px-1 hover:underline">
        @{handle}
      </button>
    </QuickLook>
  );
}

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

const QuoteLinks = createContext<{ quotes: readonly Quote[]; source: string } | undefined>(
  undefined,
);

function MarkdownLink({ node, ...props }: ComponentProps<"a"> & ExtraProps) {
  const links = useContext(QuoteLinks);
  const { href, children } = props;

  // Directory links can arrive with the same handle in the label and the profile URL.
  const handle = typeof children === "string" ? mentionLabel.exec(children)?.[1] : undefined;
  if (handle && href && !everyone.has(handle)) {
    const url = URL.parse(href);
    if (
      url?.protocol === "https:" &&
      url.pathname === `/profile/${handle}` &&
      !url.search &&
      !url.hash
    ) {
      return <Mention handle={handle} />;
    }
  }

  // The app listens for new windows and opens them in the system browser.
  const link = (
    <a
      className="text-primary underline underline-offset-2"
      target="_blank"
      rel="noreferrer"
      {...props}
    />
  );
  if (!links || !href) return link;
  const quote = quoteForLink(links.quotes, href);
  if (!quote) return link;

  const start = node?.position?.start.offset;
  const hasLabel =
    start !== undefined &&
    links.source[start] === "[" &&
    node?.children.some((child) => child.type !== "text" || child.value.trim());
  if (quote.unavailable || !hasLabel) return <QuoteLink key={href} href={href} initial={quote} />;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent
        sideOffset={4}
        className="max-w-80 text-left text-wrap [overflow-wrap:anywhere]"
      >
        <div className="font-semibold">
          @{quote.username} · {quote.channel}
        </div>
        <div className="line-clamp-6">
          <MarkdownPreview text={quote.text.trim() || "Open message"} emojis={quote.emojis} />
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

function QuoteLink({ href, initial }: { href: string; initial: Quote }) {
  const retryQuote = useContext(ConversationServices)?.retryQuote;
  const [retried, setRetried] = useState<{ before: Quote; after: Quote }>();
  const quote = retried?.before === initial ? retried.after : initial;
  const [retrying, setRetrying] = useState(false);
  const [feedback, setFeedback] = useState<
    "Copied" | "Copy failed" | "Thread still unavailable" | "Preview updated"
  >();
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

  const retry = async () => {
    if (!retryQuote || retrying) return;
    setRetrying(true);
    setFeedback(undefined);
    try {
      const updated = await retryQuote(href);
      setRetried({ before: initial, after: updated });
      setFeedback(updated.unavailable ? "Thread still unavailable" : "Preview updated");
    } catch {
      setFeedback("Thread still unavailable");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <span
      role="group"
      aria-label="Linked message"
      className="bg-card inline-flex h-[1lh] max-w-[min(100%,24rem)] rounded-md border align-top"
    >
      <Button
        asChild={!quote.unavailable}
        type={quote.unavailable ? "button" : undefined}
        aria-disabled={quote.unavailable && (retrying || !retryQuote) ? true : undefined}
        title={quote.unavailable ? "Retry message preview" : undefined}
        onClick={quote.unavailable ? retry : undefined}
        variant="ghost"
        className="h-full min-w-0 shrink justify-start gap-1.5 rounded-e-none px-1.5 py-0 text-left text-[0.875em] leading-tight font-normal has-[>svg]:px-1.5"
      >
        {quote.unavailable ? (
          <>
            {retrying ? (
              <LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />
            ) : (
              <TriangleAlert
                aria-hidden="true"
                className="size-3.5 text-amber-600 dark:text-amber-400"
              />
            )}
            <span className="truncate">
              {quote.unavailable === "forbidden" ? "no access to the thread" : "thread unavailable"}
            </span>
          </>
        ) : (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            title={`${quote.user} · ${quote.channel}`}
          >
            <Avatar name={quote.user} src={quote.avatar} className="size-4 shrink-0 text-[9px]" />
            <span className="max-w-[40%] shrink-0 truncate font-semibold">@{quote.username}</span>
            <span className="min-w-0 truncate">
              <MarkdownPreview text={quote.text.trim() || "Open message"} emojis={quote.emojis} />
            </span>
          </a>
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Copy message link"
        title={!feedback || feedback === "Preview updated" ? "Copy message link" : feedback}
        className="h-full rounded-s-none border-s"
        onClick={copy}
      >
        {feedback === "Thread still unavailable" ? (
          <span
            aria-hidden="true"
            className="inline-block leading-none motion-safe:animate-bounce motion-safe:[animation-duration:400ms] motion-safe:[animation-iteration-count:1]"
          >
            😢
          </span>
        ) : feedback === "Copied" ? (
          <Check />
        ) : feedback === "Copy failed" ? (
          <X />
        ) : (
          <Copy />
        )}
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
  const quoteLinks = useMemo(
    () => (quotes?.length ? { quotes, source: text } : undefined),
    [quotes, text],
  );
  return (
    <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
      <QuoteLinks value={quoteLinks}>
        <ReactMarkdown
          remarkPlugins={[...plugins, mentions, emojiShortcodes(emojis)]}
          urlTransform={urlTransform}
          components={components}
        >
          {text}
        </ReactMarkdown>
      </QuoteLinks>
    </div>
  );
}

// Everything else, links and blocks included, unwraps to its text so a preview stays one line.
const inline = ["strong", "em", "del", "code"];

/** A post's text as one line of inline formatting, for places like a list row that is itself a button. */
export function MarkdownPreview({ text, emojis }: { text: string; emojis?: Emojis }) {
  return (
    <ReactMarkdown
      remarkPlugins={[...plugins, emojiShortcodes(emojis)]}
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

export function CustomStatusEmoji({ emoji, emojiSrc }: CustomStatus) {
  if (!emoji) return null;
  return (
    <MarkdownPreview text={`:${emoji}:`} emojis={emojiSrc ? { [emoji]: emojiSrc } : undefined} />
  );
}
