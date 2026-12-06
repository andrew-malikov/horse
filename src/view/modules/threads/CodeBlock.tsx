import { Check, Copy, WrapText } from "lucide-react";
import { type ComponentProps, useRef, useState } from "react";
import type { ExtraProps } from "react-markdown";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

/** A fenced code block: its language, a soft-wrap toggle and a copy button. */
export function CodeBlock({ node, children }: ComponentProps<"pre"> & ExtraProps) {
  const pre = useRef<HTMLPreElement>(null);
  const [wrap, setWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const code = node?.children[0];
  const language =
    code?.type === "element"
      ? (code.properties.className as string[] | undefined)
          ?.find((name) => name.startsWith("language-"))
          ?.slice("language-".length)
      : undefined;

  const copy = async () => {
    await navigator.clipboard.writeText(pre.current?.textContent ?? "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="bg-muted rounded-md">
      {/* Controls sit left: a grouped message floats its time over the top-right corner. */}
      <div className="text-muted-foreground flex items-center gap-1 px-3 py-1 text-xs">
        <span className="mr-1 font-mono empty:hidden">{language}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Soft wrap"
          aria-pressed={wrap}
          className={cn(wrap && "text-foreground")}
          onClick={() => setWrap(!wrap)}
        >
          <WrapText />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Copy code" onClick={copy}>
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
      <pre
        ref={pre}
        className={cn(
          "px-3 pb-3 font-mono text-[0.9em] [&>code]:bg-transparent [&>code]:p-0",
          wrap
            ? "[overflow-wrap:anywhere] whitespace-pre-wrap"
            : "overflow-x-auto [overflow-wrap:normal]",
        )}
      >
        {children}
      </pre>
    </div>
  );
}
