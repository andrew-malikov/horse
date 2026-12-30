import { Children, createElement, useMemo, useState, type ReactNode } from "react";
import type { MailBody } from "@domain/mail";
import { parseMeetingLink } from "@domain/meeting";
import { Button } from "@view/components/ui/button";
import { MeetingLink } from "./meetings/Meeting";

const formatting = new Set([
  "p",
  "div",
  "br",
  "hr",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "del",
  "sub",
  "sup",
  "blockquote",
  "pre",
  "code",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "caption",
]);

function link(href: string, children: ReactNode, key: number) {
  return (
    <a
      key={key}
      href={href}
      title={href}
      target="_blank"
      rel="noreferrer"
      className="text-primary underline underline-offset-2"
    >
      {children}
    </a>
  );
}

// Only take pixel limits from the sender. Keep the image's intrinsic aspect ratio.
function imageLimit(image: HTMLImageElement, dimension: "width" | "height") {
  const value = image.style[dimension] || image.getAttribute(dimension) || "";
  const pixels = /^(\d+(?:\.\d+)?)(?:px)?$/i.exec(value.trim())?.[1];
  return pixels ? Number(pixels) : undefined;
}

function imageSize(image: HTMLImageElement) {
  const width = imageLimit(image, "width");
  const height = imageLimit(image, "height");
  const cell = image.closest("td");
  // Notification templates often put a full-resolution avatar beside the author's name.
  const icon =
    cell?.cellIndex === 0 &&
    cell.parentElement?.children.length === 2 &&
    !cell.querySelector("table") &&
    !cell.textContent.trim() &&
    cell.nextElementSibling?.textContent.trim();
  return {
    maxWidth: width === undefined ? "100%" : `min(100%, ${width}px)`,
    maxHeight: icon ? Math.min(height ?? 32, 32) : height,
  };
}

// Many emails use nested tables for layout. Only give reports a grid and a scrollbar.
function isDataTable(table: HTMLTableElement) {
  if (table.getAttribute("role") === "presentation") return false;
  return Array.from(table.rows).some(
    (row) => row.querySelector(":scope > th") || (table.rows.length > 1 && row.cells.length >= 4),
  );
}

function renderAnchor(node: Element, href: string, children: ReactNode[], key: number) {
  const visible = Children.toArray(children).some((child) =>
    typeof child === "string" ? child.trim() : child,
  );
  if (!visible && node.querySelector("img")) return null;
  return link(href, visible ? children : href, key);
}

function skipElement(node: Element) {
  const tag = node.localName;
  if (["script", "style", "title", "iframe", "object", "svg", "math", "noscript"].includes(tag))
    return true;
  // Empty spacer rows otherwise accumulate a full line of text at every nesting level.
  return (
    tag === "tr" && !node.textContent.trim() && !node.querySelector("img,hr,table,a,th,[rowspan]")
  );
}

function renderMarkup(node: Element, href: string | undefined, children: ReactNode[], key: number) {
  const tag = node.localName;
  if (node instanceof HTMLTableCellElement) {
    return createElement(tag, { key, colSpan: node.colSpan, rowSpan: node.rowSpan }, children);
  }
  if (node instanceof HTMLTableElement) {
    if (isDataTable(node)) {
      return (
        <div key={key} className="my-2 max-w-[100cqi] overflow-x-auto rounded-md border">
          <table className="w-full text-left text-sm wrap-break-word [&_:is(th,td)]:min-w-28 [&_:is(th,td)]:border [&_:is(th,td)]:px-3 [&_:is(th,td)]:py-2 [&_:is(th,td)]:align-top [&_th]:bg-muted [&_th]:text-left [&_th]:font-semibold">
            {children}
          </table>
        </div>
      );
    }
    return (
      <table key={key} className="[&>tbody>tr>td+td]:ps-2 [&>tbody>tr+tr>td]:pt-1">
        {children}
      </table>
    );
  }
  if (href && /^(https?:\/\/|mailto:)/i.test(href)) {
    return renderAnchor(node, href, children, key);
  }
  if (!formatting.has(tag)) return children;
  if (tag === "br" || tag === "hr") return createElement(tag, { key });
  return createElement(tag, { key }, children);
}

function renderBody({ content, html, images }: MailBody, allowImages?: () => void) {
  if (!content.trim()) return "This email has no text.";
  // Outlook can split one link across adjacent runs of formatted text.
  let previousRoom: string | undefined;
  function meetingLink(href: string, key: number, text = href) {
    const meeting = parseMeetingLink(href);
    const repeated = meeting && meeting.id === previousRoom;
    previousRoom = meeting?.id;
    if (!meeting) return undefined;
    if (repeated) return null;
    const title = text && text !== href ? text : undefined;
    return <MeetingLink key={key} inline meeting={{ ...meeting, title }} />;
  }

  function renderText(text: string) {
    return text.split(/(https?:\/\/[^\s<>"]+)/gi).map((part, index) => {
      if (index % 2 === 0) {
        if (part.trim() || (!html && part.includes("\n"))) previousRoom = undefined;
        return part;
      }
      const meeting = meetingLink(part, index);
      if (meeting !== undefined) return meeting;
      return html ? part : link(part, part, index);
    });
  }
  if (!html) return renderText(content);

  // Parse inertly. Rebuild only formatting, without sender CSS or event handlers.
  let blocked = false;
  function renderImage(node: HTMLImageElement, key: number) {
    const src = node.getAttribute("src")?.trim() ?? "";
    const alt = node.getAttribute("alt") ?? "";
    let image = src.startsWith("cid:") ? images?.[src.slice(4)] : undefined;
    if (/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src)) image = src;
    if (/^https:\/\//i.test(src)) {
      if (allowImages) blocked = true;
      else image = src;
    }
    return typeof image === "string" ? (
      <img
        key={key}
        src={image}
        referrerPolicy="no-referrer"
        alt={alt}
        className="inline-block align-middle"
        style={imageSize(node)}
      />
    ) : /^(logo|логотип)$/i.test(alt.trim()) ? null : (
      alt
    );
  }

  function renderTextNode(node: Node) {
    const text = node.textContent ?? "";
    const parent = node.parentElement;
    if (!text.trim() && parent?.matches("table,thead,tbody,tfoot,tr")) return null;
    return parent?.closest("a") ? text : renderText(text);
  }

  const template = document.createElement("template");
  template.innerHTML = content;
  function render(node: Node, key: number): ReactNode {
    if (node.nodeType === Node.TEXT_NODE) return renderTextNode(node);
    if (!(node instanceof Element) || skipElement(node)) return null;
    const href = node.localName === "a" ? node.getAttribute("href")?.trim() : undefined;
    if (href) {
      const meeting = meetingLink(href, key, node.textContent.trim());
      if (meeting !== undefined) return meeting;
    }
    const boundary = node.matches("br,hr,p,div,li,td,th,blockquote,pre,img,h1,h2,h3,h4,h5,h6");
    if (boundary) previousRoom = undefined;
    if (node instanceof HTMLImageElement) return renderImage(node, key);
    const children = Array.from(node.childNodes, render);
    if (boundary) previousRoom = undefined;
    return renderMarkup(node, href, children, key);
  }
  const nodes = Array.from(template.content.childNodes, render);
  return (
    <>
      {blocked && (
        <Button
          variant="outline"
          size="xs"
          className="mb-2"
          onClick={allowImages}
          title="Loading external images may tell the sender you opened this email"
        >
          Load external images
        </Button>
      )}
      {nodes}
    </>
  );
}

export function MailContent({ body }: { body: MailBody }) {
  const [allowed, setAllowed] = useState<MailBody>();
  const content = useMemo(
    () => renderBody(body, allowed === body ? undefined : () => setAllowed(body)),
    [body, allowed],
  );
  return (
    <div className="overflow-x-auto text-sm leading-relaxed select-text">
      {body.html ? (
        <div className="@container [&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_hr]:my-3 [&_ul]:list-disc [&_ol]:list-decimal [&_:is(ul,ol)]:ps-5 [&_:is(h1,h2,h3,h4,h5,h6)]:my-2 [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_h1]:text-lg [&_h2]:text-base [&_blockquote]:border-l-2 [&_blockquote]:ps-3 [&_blockquote]:text-muted-foreground [&_pre]:whitespace-pre-wrap">
          {content}
        </div>
      ) : (
        <div className="whitespace-pre-wrap">{content}</div>
      )}
    </div>
  );
}
