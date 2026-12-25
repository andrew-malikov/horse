import { codeToTokens, isSupportedLanguage, pierreDark, pierreLight } from "@pierre/highlights";
import type { themes } from "@pierre/highlights/themes";
import type { CSSProperties } from "react";

export default function HighlightedCode({
  source,
  language,
  theme,
}: {
  source: string;
  language: string;
  theme?: (typeof themes)[number];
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
    <code className="[&>span]:text-(--hls-light) dark:[&>span]:text-(--hls-dark)">
      {tokens.map((line, index) => [
        index > 0 && "\n",
        line.map((token) => (
          <span key={token.offset} style={token.htmlStyle as CSSProperties}>
            {token.content}
          </span>
        )),
      ])}
    </code>
  );
}
