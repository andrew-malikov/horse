import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { MarkdownPreview } from "./Markdown";

it("previews a post as inline formatting only, so it fits one line inside a button", () => {
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, {
      text: "##### ~~:fire: :opszone_p2: [PROD] slow `pvz-api`~~\n**Description**: see [alert](https://x.test)\n\n- one",
    }),
  );
  expect(html).toMatch(/<del>🔥 :opszone_p2: \[PROD\] slow <code[^>]*>pvz-api<\/code><\/del>/);
  expect(html).toContain("<strong>Description</strong>: see alert");
  expect(html).not.toMatch(/<(h5|a|br|p|ul|li)\b/);
});
