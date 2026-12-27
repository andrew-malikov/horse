import { createParser } from "@openuidev/lang-core";
import { z } from "zod";

const label = z.string().trim().min(1);
const pair = z.tuple([label, label]);
const names = z
  .array(label)
  .min(1)
  .max(30)
  .refine((values) => new Set(values).size === values.length);
const panels = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("Actions"),
    items: z
      .array(z.tuple([label, z.string().regex(/^[\w-]+$/)]))
      .min(1)
      .max(50),
  }),
  z.object({
    kind: z.literal("Chart"),
    title: label,
    style: z.enum(["bar", "line"]),
    points: z
      .array(z.tuple([label, z.number()]))
      .min(1)
      .max(200),
  }),
  z
    .object({
      kind: z.literal("Table"),
      title: label,
      columns: names,
      rows: z
        .array(z.array(z.union([z.string(), z.number()])))
        .min(1)
        .max(500),
    })
    .refine(({ columns, rows }) => rows.every((row) => row.length === columns.length)),
  z.object({ kind: z.literal("Slides"), title: label, slides: z.array(pair).min(1).max(50) }),
  z.object({ kind: z.literal("Timeline"), title: label, events: z.array(pair).min(1).max(100) }),
  z.object({
    kind: z.literal("Diagram"),
    title: label,
    paths: z.array(z.array(label).min(2).max(20)).min(1).max(50),
  }),
  z.object({
    kind: z.literal("Form"),
    title: label,
    fields: z
      .array(z.tuple([label, z.union([z.enum(["text", "check"]), names])]))
      .min(1)
      .max(20),
  }),
]);

// OpenUI maps positional arguments to property names in declaration order.
// Keep that order in the same schema that validates the resulting literals.
const parser = createParser({
  $defs: Object.fromEntries(
    panels.options.map(({ shape }) => {
      const { kind, ...props } = shape;
      return [
        kind.value,
        {
          type: "object",
          properties: Object.fromEntries(Object.keys(props).map((name) => [name, {}])),
        },
      ];
    }),
  ),
});

export type Panel = z.infer<typeof panels> | { kind: "Artifact"; title: string; html: string };

export function richAnswer(answer: string): { summary: string; panel: Panel } | undefined {
  const block = /^```(openui|artifact)[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/m.exec(answer);
  if (!block || answer.slice(block.index + block[0].length).trim()) return;
  const summary = answer.slice(0, block.index).trim();
  const source = block[2]!.trim();
  if (!source) return;
  if (block[1] === "artifact")
    return { summary, panel: { kind: "Artifact", title: "Interactive preview", html: source } };
  try {
    const { root, meta } = parser.parse(source);
    if (
      !root ||
      root.hasDynamicProps ||
      meta.incomplete ||
      meta.errors.length ||
      meta.statementCount !== 1
    )
      return;
    const result = panels.safeParse({ ...root.props, kind: root.typeName });
    if (result.success) return { summary, panel: result.data };
  } catch {
    // Unknown or incomplete blocks remain readable as Markdown.
  }
}

// Never put an executable document or OpenUI source in a Mattermost reply.
export function shareText(summary: string, panel: Panel) {
  if (panel.kind === "Actions" || panel.kind === "Artifact") return summary;
  let lines: string[];
  switch (panel.kind) {
    case "Chart":
      lines = panel.points.map(([key, value]) => key + ": " + value);
      break;
    case "Table":
      lines = [panel.columns, ...panel.rows].map((row) => row.join(" · "));
      break;
    case "Slides":
      lines = panel.slides.map(([heading, body]) => "### " + heading + "\n" + body + "\n");
      break;
    case "Diagram":
      lines = panel.paths.map((path) => path.join(" → "));
      break;
    case "Timeline":
      lines = panel.events.map(([when, event]) => when + " — " + event);
      break;
    case "Form":
      lines = panel.fields.map(
        ([field, kind]) => field + (Array.isArray(kind) ? " (" + kind.join(", ") + ")" : ""),
      );
      break;
  }
  return [summary, "**" + panel.title + "**", lines.join("\n")].filter(Boolean).join("\n\n");
}
