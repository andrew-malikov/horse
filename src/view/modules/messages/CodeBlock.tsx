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
    <pre className="bg-muted rounded-md p-3 text-xs overflow-x-auto" style={codeColors(theme)}>
      <HighlightedCode language="ts" source={'const greet = (name: string) => "Hello, " + name;'} />
    </pre>
  );
}

function codeColors(theme: (typeof themes)[number] | undefined) {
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

const HighlightedCode = memo(function HighlightedCode({
  source,
  language,
}: {
  source: string;
  language: string;
}) {
  const theme = useContext(CodeTheme);
  return (
    <Suspense fallback={<PlainCode source={source} />}>
      <Highlighter source={source} language={language} theme={theme} />
    </Suspense>
  );
});

/** A fenced code block: its language, a soft-wrap toggle and a copy button. */
export function CodeBlock({ node, children }: ComponentProps<"pre"> & ExtraProps) {
  const theme = useContext(CodeTheme);
  const pre = useRef<HTMLPreElement>(null);
  const [wrap, setWrap] = useState(false);
  const code = node?.children[0];
  if (
    code?.type === "element" &&
    code.children.every((child) => child.type === "text" && !child.value.trim())
  )
    return null;
  const language =
    code?.type === "element"
      ? (code.properties.className as string[] | undefined)
          ?.find((name) => name.startsWith("language-"))
          ?.slice("language-".length)
      : undefined;

  const source =
    code?.type === "element" && code.children.length === 1 ? code.children[0] : undefined;

  return (
    <div
      className="bg-muted rounded-md"
      onContextMenu={(event) =>
        showContextMenu(event, [
          copyItem("Copy code", () => pre.current?.textContent ?? ""),
          { label: wrap ? "Disable soft wrap" : "Enable soft wrap", run: () => setWrap(!wrap) },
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
          onClick={() => setWrap(!wrap)}
        >
          <WrapText />
        </Button>
        <CopyButton size="icon-xs" label="Copy code" value={() => pre.current?.textContent ?? ""} />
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
        {language && source?.type === "text" ? (
          <HighlightedCode source={source.value} language={language} />
        ) : (
          children
        )}
      </pre>
    </div>
  );
}
