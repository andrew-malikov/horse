import { MarkdownPreview } from "../messages/Markdown";
import { useTextEmojis } from "../messages/useTextEmojis";

export function ChannelHeader({ text }: { text: string }) {
  const emojis = useTextEmojis(text);
  return (
    <div className="border-b px-5 py-2">
      <div className="scroll-fade-x text-muted-foreground overflow-x-auto overflow-y-hidden text-xs whitespace-nowrap select-text [scrollbar-width:none]">
        <MarkdownPreview text={text} emojis={emojis} links />
      </div>
    </div>
  );
}
