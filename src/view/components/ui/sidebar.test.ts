import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SidebarMenuSubButton } from "./sidebar";

it("keeps a custom submenu link as a single navigation target", () => {
  const html = renderToStaticMarkup(
    createElement(
      SidebarMenuSubButton,
      { asChild: true, "aria-current": "page" },
      createElement("a", { href: "/saved" }, "Saved posts"),
    ),
  );
  expect(html.match(/<a\b/g)).toHaveLength(1);
  expect(html).toContain('href="/saved"');
  expect(html).toContain('aria-current="page"');
  expect(html).toContain(">Saved posts</a>");
});
