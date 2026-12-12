import { connectMattermost as connect } from "../mattermost/connect";
import { createMeetingRooms } from "./meeting-room";

export const connectMattermost = connect.bind(null, {
  createMeetingRooms,
  escapeHTML: Bun.escapeHTML,
  // Bun accepts upgrade headers, but the shared DOM typings hide that overload.
  socket: (url, headers) => new WebSocket(url, { headers } satisfies Bun.WebSocketOptions as never),
});
