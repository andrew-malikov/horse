import { classify } from "../agent/acp";
import { connectMattermost as connect } from "./connect";

export const connectMattermost = connect.bind(null, {
  classify,
  escapeHTML: Bun.escapeHTML,
  // Bun accepts upgrade headers, but the shared DOM typings hide that overload.
  socket: (url, headers) => new WebSocket(url, { headers } satisfies Bun.WebSocketOptions as never),
});
