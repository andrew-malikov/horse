import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export type AppRef = { chatId: string; id: string };
export type AppCall = AppRef & { name: string; arguments: Record<string, unknown> };
export type AppView = {
  server: string;
  tool: string;
  html: string;
  input: Record<string, unknown>;
  result: CallToolResult;
  tools: string[];
};
