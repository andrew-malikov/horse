import type { Client4 } from "@mattermost/client";

/** Downloads an image the server guards with the session, as a data URI the view can show. */
export async function fetchImage(client: Client4, url: string) {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${client.getToken()}` } });
  const type = response.headers.get("Content-Type") ?? "";
  if (!response.ok || !type.startsWith("image/"))
    throw new Error(`${url}: ${response.status} ${type}`);
  return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
}
