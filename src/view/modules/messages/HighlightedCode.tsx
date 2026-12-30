import { codeToTokens, isSupportedLanguage, pierreDark, pierreLight } from "@pierre/highlights";
import type { themes } from "@pierre/highlights/themes";
import type { CSSProperties } from "react";

export default function HighlightedCode({
  source,
  language,
  theme,
  lineNumbers,
}: {
  source: string;
  language: string;
  theme?: (typeof themes)[number];
  lineNumbers?: boolean;
}) {
  if (!isSupportedLanguage(language)) return <code>{source}</code>;
  let tokens;
  try {
    ({ tokens } = codeToTokens(source, {
      lang: language,
      themes: { light: theme ?? pierreLight, dark: theme ?? pierreDark },
      defaultColor: false,
    }));
  } catch {
    // Keep the message readable if WebAssembly or a lexer fails.
    return <code>{source}</code>;
  }
  return (
    <code
      className="[&>span]:text-(--hls-light) dark:[&>span]:text-(--hls-dark) data-numbered:relative data-numbered:block data-numbered:pl-12"
      data-numbered={lineNumbers || undefined}
    >
      {tokens.map((line, index) => [
        index > 0 && "\n",
        lineNumbers && (
          <i
            aria-hidden
            key="number"
            data-line={index + 1}
            className="absolute left-0 w-9 text-right not-italic opacity-50 select-none before:content-[attr(data-line)]"
          />
        ),
        line.map((token) => (
          <span key={token.offset} style={token.htmlStyle as CSSProperties}>
            {token.content}
          </span>
        )),
      ])}
    </code>
  );
}
