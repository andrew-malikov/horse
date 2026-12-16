import { get } from "node-emoji";

import mattermostEmojis from "./mattermost-emojis.json";

// Unicode entries from Mattermost v11.9.0's SystemEmojis (Apache-2.0).
// https://github.com/mattermost/mattermost/blob/v11.9.0/server/public/model/emoji_data.go
const standard: Readonly<Record<string, string>> = mattermostEmojis;

export const standardEmoji = (name: string) =>
  Object.hasOwn(standard, name) ? standard[name] : get(name);

/** The `:name:` shortcodes in a text, each once. */
export const emojiNames = (text: string) => [
  ...new Set(Array.from(text.matchAll(/:([\w+-]+):/g), ([, name]) => name!)),
];
