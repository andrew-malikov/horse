import { createParser } from "@openuidev/lang-core";
import { z } from "zod";

// Only literal action lists have a renderer. Never execute generated functions or mutations.
const parser = createParser(
  {
    $defs: {
      Actions: { type: "object", properties: { items: { type: "array" } }, required: ["items"] },
    },
  },
  "Actions",
);
const items = z
  .array(z.tuple([z.string().trim().min(1), z.string().regex(/^[\w-]+$/)]))
  .min(1)
  .max(50);
export function actionList(answer: string) {
  const block = /^```openui\s*\n([\s\S]*?)\n```\s*$/m.exec(answer);
  if (!block || block.index + block[0].length !== answer.length) return;
  try {
    const { root, meta } = parser.parse(block[1]!);
    if (
      root?.typeName !== "Actions" ||
      root.hasDynamicProps ||
      meta.incomplete ||
      meta.errors.length
    )
      return;
    const result = items.safeParse(root.props.items);
    if (result.success) return { summary: answer.slice(0, block.index).trim(), items: result.data };
  } catch {
    // Malformed output stays readable as Markdown.
  }
}
