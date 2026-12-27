import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AgentVisual } from "@domain/agent";
import { z } from "zod";
import { previewHtml } from "./html-preview";

const html = z
  .string()
  .trim()
  .min(1)
  .refine((value) => Buffer.byteLength(value) <= 256 * 1024, "HTML exceeds 256 KiB.");

type Turn = { signal: AbortSignal; publish: (visual: AgentVisual) => void };

export function registerHtmlTools(server: McpServer, active: () => Turn | undefined): void {
  function current() {
    const turn = active();
    if (!turn || turn.signal.aborted) throw new Error("No active chat turn.");
    return turn;
  }

  let previewing = false;
  server.registerTool(
    "html_preview",
    {
      description:
        "Preview self-contained HTML (256 KiB max) privately. Inspect the screenshot, contentHeight, overflow and errors before html_render. Inline styles and scripts only. No network, app access or local files. Use CSS variables --background, --foreground, --accent and prefers-color-scheme.",
      inputSchema: {
        html,
        width: z.number().int().min(240).max(1200).default(420),
        theme: z.enum(["light", "dark"]).default("dark"),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input, extra) => {
      const { signal } = current();
      if (previewing) throw new Error("Wait for the current preview before trying another.");
      previewing = true;
      try {
        const { image, ...report } = await previewHtml(
          input,
          AbortSignal.any([signal, extra.signal]),
        );
        signal.throwIfAborted();
        return { content: [{ type: "text", text: JSON.stringify(report) }, image] };
      } finally {
        previewing = false;
      }
    },
  );

  const budgets = new WeakMap<AbortSignal, { count: number; bytes: number }>();
  server.registerTool(
    "html_render",
    {
      description:
        "Publish a self-contained HTML visual inline above your private answer. Pass the same HTML and contentHeight from html_preview. Call once per visual in display order (up to 6 visuals, 512 KiB combined). Do not repeat HTML in the answer.",
      inputSchema: {
        title: z.string().trim().min(1).max(120),
        html,
        height: z.number().int().positive().default(320),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    (input) => {
      const { signal, publish } = current();
      const visual = { ...input, height: Math.min(1200, input.height) };
      const budget = budgets.get(signal) ?? { count: 0, bytes: 0 };
      const bytes = budget.bytes + Buffer.byteLength(JSON.stringify(visual));
      if (budget.count >= 6 || bytes > 512 * 1024)
        throw new Error("This answer has reached its visual limit (6 visuals or 512 KiB).");
      publish(visual);
      budgets.set(signal, { count: budget.count + 1, bytes });
      return { content: [{ type: "text", text: "Published inline." }] };
    },
  );
}
