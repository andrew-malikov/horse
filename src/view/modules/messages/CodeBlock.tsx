import { showContextMenu, copyItem } from "@view/components/ui/context-menu";
import type { themes } from "@pierre/highlights/themes";
import { WrapText } from "lucide-react";
import {
  type ComponentProps,
  Suspense,
  createContext,
  useContext,
  lazy,
  memo,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ExtraProps } from "react-markdown";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";
import { CopyButton } from "./CopyButton";

export const CodeTheme = createContext<(typeof themes)[number] | undefined>(undefined);

export function useCodeThemes(enabled: boolean) {
  const [catalog, setCatalog] = useState<typeof themes>([]);
  useEffect(() => {
    if (enabled)
      void import("@pierre/highlights/themes")
        .then(({ themes }) => setCatalog(themes))
        .catch(console.error);
  }, [enabled]);
  return catalog;
}

export function CodePreview() {
  const theme = useContext(CodeTheme);
  return (
    <pre
      className="rounded-lg bg-foreground/6 p-4 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere"
      style={codeColors(theme)}
    >
      <HighlightedCode
        language="ts"
        source={'const greet = (name: string) =>\n  "Hello, " + name;'}
      />
    </pre>
  );
}

export function codeColors(theme: (typeof themes)[number] | undefined) {
  if (!theme) return;
  return {
    backgroundColor: theme.style["editor.background"],
    color: theme.style["editor.foreground"] ?? theme.style.text,
  };
}

const Highlighter = lazy(() => import("./HighlightedCode").catch(() => ({ default: PlainCode })));

function PlainCode({ source }: { source: string }) {
  return <code>{source}</code>;
}

export const HighlightedCode = memo(function HighlightedCode({
  source,
  language,
  lineNumbers,
}: {
  source: string;
  language: string;
  lineNumbers?: boolean;
}) {
  const theme = useContext(CodeTheme);
  return (
    <Suspense fallback={<PlainCode source={source} />}>
      <Highlighter source={source} language={language} theme={theme} lineNumbers={lineNumbers} />
    </Suspense>
  );
});

function codeFence(node: ExtraProps["node"]) {
  const code = node?.children[0];
  if (code?.type !== "element") return {};
  if (code.children.every((child) => child.type === "text" && !child.value.trim())) return null;
  const classes = code.properties.className as string[] | undefined;
  const language = classes?.find((name) => name.startsWith("language-"))?.slice("language-".length);
  const source = code.children.length === 1 ? code.children[0] : undefined;
  return { language, source: source?.type === "text" ? source.value : undefined };
}

/** A fenced code block: its language, a soft-wrap toggle and a copy button. */
export function CodeBlock({ node, children }: ComponentProps<"pre"> & ExtraProps) {
  const theme = useContext(CodeTheme);
  const pre = useRef<HTMLPreElement>(null);
  const [wrap, setWrap] = useState(false);
  const fence = codeFence(node);
  if (!fence) return null;
  const { language, source } = fence;
  const copyText = () => pre.current?.textContent ?? "";
  const toggleWrap = () => setWrap(!wrap);

  return (
    <div
      className="bg-muted rounded-md"
      onContextMenu={(event) =>
        showContextMenu(event, [
          copyItem("Copy code", copyText),
          { label: wrap ? "Disable soft wrap" : "Enable soft wrap", run: toggleWrap },
        ])
      }
    >
      <div className="text-muted-foreground flex items-center gap-1 px-3 py-1 text-xs">
        <span className="mr-1 font-mono empty:hidden">{language}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Soft wrap"
          aria-pressed={wrap}
          className={cn(wrap && "text-foreground")}
          onClick={toggleWrap}
        >
          <WrapText />
        </Button>
        <CopyButton size="icon-xs" label="Copy code" value={copyText} />
      </div>
      <pre
        ref={pre}
        style={codeColors(theme)}
        className={cn(
          "px-3 pb-3 font-mono text-[0.9em] [&>code]:bg-transparent [&>code]:p-0",
          theme && "rounded-b-md pt-3",
          wrap
            ? "[overflow-wrap:anywhere] whitespace-pre-wrap"
            : "overflow-x-auto [overflow-wrap:normal]",
        )}
      >
        {language && source !== undefined ? (
          <HighlightedCode source={source} language={language} />
        ) : (
          children
        )}
      </pre>
    </div>
  );
}
