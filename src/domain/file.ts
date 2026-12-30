export type MessageFile = {
  readonly id: string;
  readonly name: string;
  readonly size?: number;
  /** Ordinary image previews only need src. */
  readonly kind?: "gif" | "html" | "text" | "video";
  readonly src?: string;
  readonly originalSrc?: string;
  readonly dimensions?: { width: number; height: number };
};

/** These previews need the original file, even when Mattermost offers a still image. */
export function originalPreview(name: string, mime = ""): MessageFile["kind"] {
  const type = mime.split(";")[0]!.toLowerCase();
  if (type === "image/gif" || /\.gif$/i.test(name)) return "gif";
  if (type.startsWith("video/") || /\.(mp4|m4v|mov|webm|ogv|mkv)$/i.test(name)) return "video";
  if (type === "text/html" || /\.html?$/i.test(name)) return "html";
  if (
    type.startsWith("text/") ||
    /^application\/(json|xml|javascript|yaml|[^/]+\+(json|xml))$/.test(type) ||
    /\.(txt|log|md|markdown|csv|tsv|jsonl?|xml|ya?ml|toml|ini|diff|patch|sql|sh|py|js|tsx?|jsx|css|rs|go|java|c|cpp|h)$/i.test(
      name,
    )
  )
    return "text";
}
