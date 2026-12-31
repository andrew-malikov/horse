# MCP Apps in private chats

Horse keeps the provider's existing MCP connection. The [Codex ACP reporter](https://github.com/agentclientprotocol/codex-acp/blob/main/src/tool-calls/reporters/McpToolReporter.ts) and [Claude ACP renderer](https://github.com/agentclientprotocol/claude-agent-acp/blob/main/src/tool-calls/renderer.ts) expose tool events. Neither adapter offers a general ACP request to read a resource from a provider-owned server. ACP's MCP transport serves client-provided tools in the opposite direction.

For a chat, Horse uses the adapter's executable override to launch a temporary stdio relay in front of the same CLI. The relay preserves the original CLI, arguments and environment, and uses a private Unix socket in a per-session directory. It acknowledges native tool events before forwarding completion to ACP. Only the reply to a request issued by Horse goes back through the socket instead of to the adapter. The adapter owns authentication and server discovery. Horse never reads or writes provider profiles.

## Verified paths

Local macOS checks used real adapters with isolated homes, scripted local model responses and an HTTP MCP SDK server. Both worked with an empty ACP server list and the fixture configured solely in the harness. Both also worked when the fixture was supplied by ACP.

- Codex ACP 2.18.0 with Codex 0.180.0 received the UI extension at initialization. The relay captured the UI URI from the native tool item. Horse used the same thread and registration for `mcpServer/resource/read`, `mcpServerStatus/list` and an approved `mcpServer/tool/call`. Follow-up calls are disabled for multiplexed hosted connectors.
- Claude Agent ACP 0.120.1 with Claude Code 2.1.355 exposed UI metadata via `mcp_status` and supplied HTML via `mcp_read_resource`. Horse rejects ambiguous normalized names. Follow-up `mcp_call` requires advertised support for both `check_permissions` and `result_not_for_model`. A fixture permission rule allowing the tool let the call complete. Without it the fixture returned no result.
- The [MCP Apps 2026-01-26 protocol](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) runs through a separate sandbox proxy. The Chromium scenario exercises initialization, tool input and output, resizing, fullscreen and one-time approvals. In a local macOS Electrobun fixture, the main window retained its native bridge and both the visual and app documents ran without access to the injected bridge objects.

Electrobun injects native IPC bindings even into sandboxed CEF frames. Before loading content, the shared bootstrap removes the four known bindings and checks for remaining host bridges. It refuses to run if a binding remains or Trusted Types are unavailable. Only the bootstrap can write executable markup. Nested frames are unsupported and dynamic `innerHTML` updates use the browser's `setHTML` sanitizer.

## Limits

Only self-contained `ui://` HTML with `text/html;profile=mcp-app` up to 5 MiB is loaded. Network access, external links, downloads, arbitrary resource reads and device permissions are disabled. Every tool request and text message requires explicit confirmation outside the app. Messages go to the private agent chat. App tool requests stay on the originating server and require app visibility in the current catalog.

Only an opaque reference persists with the tool row. Closing a session invalidates it. A mounted app can remain visible, but actions and reopening require the live session. Ordinary tool activity remains available. Windows, unresolved adapter layouts, and hosts without a usable Node or Bun launcher fall back to ordinary tool activity.

Run `bun test src/agent/apps.bun.test.ts` for the deterministic native protocol fixtures and `bun run test:features -- features/agent-apps.feature` for the browser scenarios.
