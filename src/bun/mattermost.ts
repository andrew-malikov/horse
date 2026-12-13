import { connectMattermost as connect } from "../mattermost/connect";

export const connectMattermost = connect.bind(null, {
  escapeHTML: Bun.escapeHTML,
  // Bun accepts upgrade headers, but the shared DOM typings hide that overload.
  socket: (url, headers) => new WebSocket(url, { headers } satisfies Bun.WebSocketOptions as never),
});
