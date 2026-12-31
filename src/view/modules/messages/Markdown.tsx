import { parseMeetingLink } from "@domain/meeting";
import { quoteForLink, type CustomStatus, type Quote } from "@domain/thread";
import { standardEmoji } from "@shared/emoji";
import { AppActor } from "@view/app-machine";
import { ConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@view/components/ui/tooltip";
import { cn } from "@view/lib/tw";
import type { Root as HtmlRoot, RootContent } from "hast";
import { Check, Copy, LoaderCircle, TriangleAlert, X } from "lucide-react";
import type { Parents, Root } from "mdast";
import { findAndReplace } from "mdast-util-find-and-replace";
import {
  createContext,
  memo,
  type ComponentProps,
  type ElementType,
  type ReactNode,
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
import { MergeRequestLink } from "./MergeRequestLink";
import { MeetingLink } from "../meetings/Meeting";
import { useMentionPerson } from "./mention-people";
import { QuickLook } from "./QuickLook";

// Mattermost, unlike CommonMark, turns a single newline into a line break.
const plugins = [remarkGfm, remarkBreaks];

// Some Mattermost bots use one divider for the entire table. GFM needs one per column.
function expandTableDividers(text: string) {
  if (!/^ *\| *-{3,} *\| *$/m.test(text)) return text;

  const columns = (line: string) => {
    const row = line.trim();
    return row.startsWith("|") && row.endsWith("|") ? row.split(/(?<!\\)\|/).length - 2 : 0;
  };
  const lines = text.split("\n");
  let fence = "";
  for (const [i, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = "";
    } else if (marker) {
      fence = marker;
    } else if (/^ {0,3}\| *-{3,} *\|\s*$/.test(line)) {
      const width = columns(lines[i - 1] ?? "");
      if (width > 1 && width === columns(lines[i + 1] ?? "")) {
        lines[i] = "|---".repeat(width) + "|";
      }
    }
  }
  return lines.join("\n");
}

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
              className: ["inline", "size-[1.25em]", "object-contain", "align-text-bottom"],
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

// DutyHelper uses code spans to display handles without notifying the group.
function markCodeHandles(parent: Parents) {
  for (const node of parent.children) {
    if (node.type === "link" || node.type === "linkReference") continue;
    if ("children" in node) markCodeHandles(node);
    if (node.type !== "inlineCode") continue;
    const handle = mentionLabel.exec(node.value)?.[1];
    if (handle && !everyone.has(handle.toLowerCase()))
      node.data = { hName: "span", hProperties: { dataMention: handle } };
  }
}

/** Marks each `@handle` as a mention, leaving a trailing period as text. */
const mentions = () => (tree: Root) => {
  markCodeHandles(tree);
  findAndReplace(
    tree,
    [
      /(?<![\w~/])~([\w-]+)(?![\w~-])/g,
      (match: string, slug: string) => ({
        type: "emphasis",
        children: [{ type: "text", value: match }],
        data: { hName: "span", hProperties: { dataChannel: slug } },
      }),
    ],
    { ignore: ["link", "linkReference"] },
  );
  findAndReplace(
    tree,
    [
      inlineMention,
      (match: string, handle: string) => ({
        type: "emphasis",
        children: [{ type: "text", value: match }],
        data: { hName: "span", hProperties: { dataMention: handle } },
      }),
    ],
    // Email addresses and links keep their text.
    { ignore: ["link", "linkReference"] },
  );
};

const mentionStyle = "bg-primary/15 text-primary rounded px-1";

const span = ({ node: _node, ...props }: ExtraProps & ComponentProps<"span">) => {
  const slug = (props as { "data-channel"?: string })["data-channel"];
  if (slug) return <ChannelLink slug={slug} />;
  const handle = (props as { "data-mention"?: string })["data-mention"];
  if (handle === undefined) return <span {...props} />;
  if (everyone.has(handle.toLowerCase())) return <mark className={mentionStyle}>@{handle}</mark>;
  return <Mention handle={handle} />;
};

function ChannelLink({ slug }: { slug: string }) {
  const source = useContext(QuoteLinks);
  const { send } = AppActor.useActorRef();
  const categories = AppActor.useSelector((s) => s.context.channels);
  useEffect(() => {
    if (!categories) send({ type: "channels" });
  }, [categories, send]);
  const channels = categories?.flatMap((c) => c.channels) ?? [];
  const matches = channels.filter((c) => c.slug === slug.toLowerCase());
  const team = channels.find((c) => c.id === source?.channelId)?.teamSlug;
  const channel =
    matches.length === 1 ? matches[0] : team ? matches.find((c) => c.teamSlug === team) : undefined;
  const label = "~" + slug;
  if (!channel) return <>{label}</>;
  const card = source?.source.trim() === label;
  const info = channel.purpose || channel.header;
  return (
    <button
      type="button"
      title={channel.name}
      onClick={() => send({ type: "selectChannel", channelId: channel.id })}
      className={
        card
          ? "bg-muted/50 hover:bg-muted flex w-fit max-w-full flex-col gap-1 rounded-lg border px-3 py-2 text-left"
          : "text-blue-600 hover:underline dark:text-blue-400"
      }
    >
      {card ? (
        <>
          <strong>{channel.name}</strong>
          <span className="text-muted-foreground text-xs">
            {label}
            {channel.team && " · " + channel.team}
          </span>
          {info && <span className="line-clamp-2 text-sm">{info}</span>}
        </>
      ) : (
        label
      )}
    </button>
  );
}

function Mention({ handle }: { handle: string }) {
  const person = useMentionPerson(handle);
  return (
    <QuickLook handle={handle}>
      <button type="button" className={`${mentionStyle} hover:underline`}>
        {person === undefined && <span className="mr-1 inline-block size-4 align-[-0.2em]" />}
        {person && (
          <Avatar
            name={person.name}
            src={person.avatar}
            className="mr-1 inline-flex size-4 align-[-0.2em] text-[9px]"
          />
        )}
        @{handle}
      </button>
    </QuickLook>
  );
}

// Allow embedded emoji and Mattermost links alongside ordinary web URLs.
const urlTransform: UrlTransform = (url, key) =>
  (key === "src" && url.startsWith("data:image/")) ||
  (key === "href" && /^mattermost:\/\//i.test(url))
    ? url
    : defaultUrlTransform(url);

// Drops react-markdown's `node` prop so it doesn't land on the DOM element.
const styled =
  (Tag: ElementType, className: string, extra?: object) =>
  ({ node: _node, ...props }: ExtraProps & object) => (
    <Tag className={className} {...extra} {...props} />
  );

const code = styled("code", "bg-muted rounded px-1 font-mono text-[0.9em]");

const QuoteLinks = createContext<
  | { quotes: readonly Quote[]; source: string; channelId?: string; compactQuotes?: boolean }
  | undefined
>(undefined);

function profileHandle(href: string | undefined, children: ReactNode) {
  // Directory links can arrive with the same handle in the label and the profile URL.
  const handle = typeof children === "string" ? mentionLabel.exec(children)?.[1] : undefined;
  if (handle && href && !everyone.has(handle.toLowerCase())) {
    const url = URL.parse(href);
    if (
      url?.protocol === "https:" &&
      url.pathname === `/profile/${handle}` &&
      !url.search &&
      !url.hash
    ) {
      return handle;
    }
  }
}

// A list marker still leaves the link on a line of its own.
const quoteLinePrefix = /^\s*(?:(?:[-+*]|\d{1,9}[.)])\s+)?$/;

function quotePlacement(node: ExtraProps["node"], source: string, compact?: boolean) {
  if (node?.position?.start.offset === undefined) return { standalone: false, hasLabel: false };
  const offset = node.position.start.offset;
  const { start, end } = node.position;
  const standalone =
    !compact &&
    end.offset !== undefined &&
    quoteLinePrefix.test(source.slice(offset - start.column + 1, offset)) &&
    /^[^\S\r\n]*(?:\r|\n|$)/.test(source.slice(end.offset));
  const hasLabel =
    source[offset] === "[" &&
    node.children.some((child) => child.type !== "text" || child.value.trim());
  return { standalone, hasLabel };
}

function MarkdownLink({ node, ...props }: ComponentProps<"a"> & ExtraProps) {
  const links = useContext(QuoteLinks);
  const services = useContext(ConversationServices);
  const { href, children } = props;
  const label = children === href ? undefined : children;
  const meeting = parseMeetingLink(href);
  if (meeting) {
    const title = typeof label === "string" ? label.trim() || undefined : undefined;
    return <MeetingLink inline meeting={{ ...meeting, title }} label={label} />;
  }

  const handle = profileHandle(href, children);
  if (handle) return <Mention handle={handle} />;

  // Workspace links are handled by the app. Other links open in the system browser.
  const link = (
    <a
      className="text-primary underline underline-offset-2"
      target="_blank"
      rel="noreferrer"
      {...props}
    />
  );
  if (services && href?.includes("/-/merge_requests/")) {
    return <MergeRequestLink key={href} href={href} fallback={link} label={label} />;
  }
  if (!links || !href) return link;
  const quote = quoteForLink(links.quotes, href);
  if (!quote) return link;

  const { standalone, hasLabel } = quotePlacement(node, links.source, links.compactQuotes);
  if (standalone || quote.unavailable || !hasLabel) {
    return (
      <QuoteLink
        key={href}
        href={href}
        initial={quote}
        standalone={standalone}
        channelId={links.channelId}
        label={hasLabel ? label : undefined}
      />
    );
  }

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

function QuoteContent({
  quote,
  card,
  hideChannel,
  label,
}: {
  quote: Extract<Quote, { unavailable?: undefined }>;
  card: boolean;
  hideChannel: boolean;
  label?: ReactNode;
}) {
  return (
    <>
      <span
        className={
          card
            ? "mb-1 flex min-h-6 min-w-0 items-center gap-1.5 pe-8 pointer-coarse:min-h-9 pointer-coarse:pe-11"
            : "contents"
        }
      >
        <Avatar
          name={quote.user}
          src={quote.avatar}
          className={card ? "size-5 shrink-0 text-[10px]" : "size-4 shrink-0 text-[9px]"}
        />
        <span
          className={cn(
            "min-w-0 truncate font-semibold",
            card ? !hideChannel && "max-w-3/5 shrink-0" : "max-w-2/5 shrink-0",
          )}
        >
          {card ? quote.user : `@${quote.username}`}
        </span>
        {card && !hideChannel && (
          <span className="text-muted-foreground truncate">{quote.channel}</span>
        )}
      </span>
      {card && label && <span className="max-h-[1lh] truncate font-medium">{label}</span>}
      <span
        className={
          card
            ? "min-w-0 leading-snug whitespace-pre-line [overflow-wrap:anywhere]"
            : "min-w-0 truncate"
        }
      >
        <MarkdownPreview
          text={quote.text.trim() || "Open message"}
          emojis={quote.emojis}
          excerpt={card}
        />
      </span>
    </>
  );
}

const quoteFeedback = {
  Copied: <Check />,
  "Copy failed": <X />,
  "Thread still unavailable": (
    <span aria-hidden="true" className="inline-block leading-none motion-safe:animate-feedback">
      😢
    </span>
  ),
  "Preview updated": <Copy />,
};

function useQuote(href: string, initial: Quote) {
  const retryQuote = useContext(ConversationServices)?.retryQuote;
  const [retried, setRetried] = useState<{ before: Quote; after: Quote }>();
  const quote = retried?.before === initial ? retried.after : initial;
  const [retrying, setRetrying] = useState(false);
  const [feedback, setFeedback] = useState<keyof typeof quoteFeedback>();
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

  const canRetry = !!retryQuote && !retrying;
  const retry = async () => {
    if (!canRetry) return;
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

  return { quote, copy, retry, retrying, canRetry, feedback };
}

function QuoteLink({
  href,
  initial,
  standalone,
  channelId,
  label,
}: {
  href: string;
  initial: Quote;
  standalone: boolean;
  channelId?: string;
  label?: ReactNode;
}) {
  const { quote, copy, retry, retrying, canRetry, feedback } = useQuote(href, initial);
  const card = standalone && !quote.unavailable;
  const hideChannel = card && channelId !== undefined && quote.channelId === channelId;
  return (
    <span
      role="group"
      aria-label="Linked message"
      className={cn(
        "bg-card inline-flex rounded-md border align-top",
        card ? "relative my-0.5 w-full max-w-96" : "h-[1lh] max-w-[min(100%,24rem)]",
      )}
    >
      <Button
        asChild
        variant="ghost"
        className={cn(
          "min-w-0 shrink justify-start text-left leading-tight font-normal",
          card
            ? "grid h-auto min-h-16 flex-1 grid-cols-1 content-center gap-y-0.5 px-2.5 py-2"
            : "h-full gap-1.5 rounded-e-none px-1.5 py-0 text-[0.875em] has-[>svg]:px-1.5",
        )}
      >
        {quote.unavailable ? (
          <button
            type="button"
            aria-disabled={!canRetry || undefined}
            title="Retry message preview"
            onClick={retry}
          >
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
          </button>
        ) : (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            title={hideChannel ? quote.user : `${quote.user} · ${quote.channel}`}
          >
            <QuoteContent quote={quote} card={card} hideChannel={hideChannel} label={label} />
          </a>
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Copy message link"
        title={!feedback || feedback === "Preview updated" ? "Copy message link" : feedback}
        className={
          card
            ? "absolute end-1 top-0.5 size-8 pointer-coarse:size-11"
            : "h-full rounded-s-none border-s"
        }
        onClick={copy}
      >
        {feedback ? quoteFeedback[feedback] : <Copy />}
      </Button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
    </span>
  );
}

const quoteStyle =
  "text-muted-foreground relative pl-3.5 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:rounded-full before:bg-border";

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
  ol: styled("ol", "list-decimal ps-8"),
  blockquote: styled("blockquote", quoteStyle),
  table: ({ node: _node, ...props }) => (
    <div className="markdown-table scroll-fade-x overflow-x-auto">
      <table
        className="w-max min-w-full border-collapse text-sm wrap-break-word [&_tr]:border-b [&_tr]:border-border/60 [&_tbody_tr:last-child]:border-b-0 [&_tbody_tr:hover]:bg-muted/40"
        {...props}
      />
    </div>
  ),
  th: styled(
    "th",
    "min-w-[8ch] max-w-[50ch] px-2.5 py-2 text-start font-semibold first:ps-0 last:pe-0",
  ),
  td: styled(
    "td",
    "min-w-[8ch] max-w-[50ch] px-2.5 py-2 align-top tabular-nums first:ps-0 last:pe-0",
  ),
  span,
};

/** A post or agent answer as Mattermost-flavoured Markdown; raw HTML in it stays inert. */
export const Markdown = memo(function Markdown({
  text,
  emojis,
  quotes,
  channelId,
  compactQuotes,
}: {
  text: string;
  emojis?: Emojis;
  quotes?: readonly Quote[];
  compactQuotes?: boolean;
  channelId?: string;
}) {
  const source = expandTableDividers(text);
  const quoteLinks = useMemo(
    () => ({ quotes: quotes ?? [], source, channelId, compactQuotes }),
    [quotes, source, channelId, compactQuotes],
  );
  return (
    <div className="markdown flex flex-col gap-2 text-sm [overflow-wrap:anywhere]">
      <QuoteLinks value={quoteLinks}>
        <ReactMarkdown
          remarkPlugins={[...plugins, mentions, emojiShortcodes(emojis)]}
          urlTransform={urlTransform}
          components={components}
        >
          {source}
        </ReactMarkdown>
      </QuoteLinks>
    </div>
  );
});

// Single-line previews only keep inline formatting inside their enclosing control.
const inline = ["strong", "em", "del", "code"];

const excerptHeading = styled("strong", "font-semibold");
// The card is an inline link in a paragraph, so its table uses phrasing elements with table roles.
const excerptComponents: Components = {
  code,
  blockquote: styled("span", `block my-2 first:mt-0 last:mb-0 ${quoteStyle}`, {
    role: "blockquote",
  }),
  h1: excerptHeading,
  h2: excerptHeading,
  h3: excerptHeading,
  h4: excerptHeading,
  h5: excerptHeading,
  h6: excerptHeading,
  table: ({ node: _node, ...props }) => (
    <span className="block max-w-full overflow-x-auto py-1">
      <span
        role="table"
        className="table w-max [overflow-wrap:break-word] [&_[role=cell]]:max-w-[40ch] border-collapse text-[0.875em] whitespace-normal"
        {...props}
      />
    </span>
  ),
  thead: styled("span", "table-header-group", { role: "rowgroup" }),
  tbody: styled("span", "table-row-group", { role: "rowgroup" }),
  tr: styled("span", "table-row", { role: "row" }),
  th: styled("span", "table-cell border-b px-1.5 py-1 text-center font-semibold", {
    role: "columnheader",
  }),
  td: styled("span", "table-cell border-b border-border/60 px-1.5 py-1 text-center tabular-nums", {
    role: "cell",
  }),
};
const tableLayout = new Set(["table", "thead", "tbody", "tr"]);
const graphemes = new Intl.Segmenter();

function previewText(node: RootContent): string {
  if (node.type === "text") return node.value;
  if (node.type !== "element") return "";
  if (node.tagName === "br") return " ";
  if (node.tagName === "img") return String(node.properties.alt || "");
  return node.children.map(previewText).join("");
}

/** Clip around the first visible match after parsing the Markdown. */
const searchExcerpt = (terms: readonly string[]) => () => (tree: HtmlRoot) => {
  const text = tree.children.map(previewText).join(" ").replace(/\s+/g, " ").trim();
  const source = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const pattern = source ? new RegExp(`(${source})`, "giu") : undefined;
  const limit = 220;
  const match = pattern?.exec(text)?.index ?? 0;
  const offset = match > 85 ? match - 35 : 0;
  const boundary = text.indexOf(" ", offset);
  const start = offset && boundary >= offset && boundary < match ? boundary + 1 : offset;
  const excerpt = text.slice(start, start + limit).trimEnd() || "Attachment";
  const snippet = `${start ? "…" : ""}${excerpt}${start + limit < text.length ? "…" : ""}`;
  tree.children = (pattern ? snippet.split(pattern) : [snippet]).map(
    (value, index): RootContent => {
      const child = { type: "text", value } as const;
      return index % 2 === 0
        ? child
        : {
            type: "element",
            tagName: "mark",
            properties: { className: ["rounded-sm", "bg-primary/20", "text-inherit"] },
            children: [child],
          };
    },
  );
};

// Serialization newlines next to tables and blockquotes aren't visible text.
function isLayoutBreak(node: RootContent, index: number, siblings: RootContent[]) {
  if (node.type !== "text" || node.value !== "\n") return false;
  return [siblings[index - 1], siblings[index + 1]].some(
    (neighbor) =>
      neighbor?.type === "element" &&
      (neighbor.tagName === "table" || neighbor.tagName === "blockquote"),
  );
}

/** Clip the rendered text so Markdown formatting and emoji survive the cutoff. */
const clipExcerpt = () => (tree: HtmlRoot) => {
  let remaining = 128;
  let truncated = false;

  // A custom emoji counts as one grapheme, just like a native emoji.
  function take() {
    if (remaining === 0) {
      truncated = true;
      return false;
    }
    remaining--;
    return true;
  }

  const keep = (node: RootContent, index: number, siblings: RootContent[]): boolean => {
    if (truncated) return false;
    if (node.type === "element") {
      if (node.properties.dataEmoji === true) return take();
      if (node.tagName === "blockquote") {
        // Drop serialization whitespace around the quoted paragraphs, keeping line breaks inside.
        node.children = node.children.filter(
          (child, i, children) =>
            child.type !== "text" || child.value !== "\n" || (i > 0 && i < children.length - 1),
        );
      }
      if (tableLayout.has(node.tagName)) {
        // Markdown inserts newlines between cells and rows for HTML serialization.
        node.children = node.children.filter((child) => child.type !== "text");
      }
      node.children = node.children.filter(keep);
      if (node.tagName === "tr" && truncated) return false;
      if (node.tagName === "td" || node.tagName === "th") return true;
      return node.children.length > 0;
    }
    if (node.type !== "text" && node.type !== "raw") return false;
    if (isLayoutBreak(node, index, siblings)) return false;
    for (const { index: offset } of graphemes.segment(node.value)) {
      if (!take()) {
        node.value = node.value.slice(0, offset);
        break;
      }
    }
    return node.value.length > 0;
  };

  const children = tree.children.filter((node) => node.type !== "doctype").filter(keep);
  tree.children = truncated
    ? [
        {
          type: "element",
          tagName: "span",
          properties: {
            dataQuoteTruncated: true,
            className: [
              "block",
              "[mask-image:linear-gradient(to_bottom,black_calc(100%_-_0.8em),transparent)]",
            ],
          },
          children,
        },
      ]
    : children;
};

/** A compact rendering of a post for a list row or standalone link card. */
export const MarkdownPreview = memo(function MarkdownPreview({
  text,
  emojis,
  links = false,
  excerpt = false,
  searchTerms,
}: {
  text: string;
  emojis?: Emojis;
  links?: boolean;
  excerpt?: boolean;
  searchTerms?: readonly string[];
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[...plugins, emojiShortcodes(emojis)]}
      rehypePlugins={
        searchTerms ? [searchExcerpt(searchTerms)] : excerpt ? [clipExcerpt] : undefined
      }
      urlTransform={urlTransform}
      allowElement={(element) =>
        inline.includes(element.tagName) ||
        (links && element.tagName === "a") ||
        element.properties.dataEmoji === true ||
        (searchTerms !== undefined && element.tagName === "mark") ||
        (excerpt &&
          (element.properties.dataQuoteTruncated === true ||
            Object.hasOwn(excerptComponents, element.tagName)))
      }
      unwrapDisallowed
      components={excerpt ? excerptComponents : links ? { code, a: MarkdownLink } : { code }}
    >
      {expandTableDividers(text)}
    </ReactMarkdown>
  );
});

export function CustomStatusEmoji({ emoji, emojiSrc }: CustomStatus) {
  if (!emoji) return null;
  return (
    <MarkdownPreview text={`:${emoji}:`} emojis={emojiSrc ? { [emoji]: emojiSrc } : undefined} />
  );
}
