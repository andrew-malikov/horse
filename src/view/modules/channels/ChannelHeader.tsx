import { AppActor } from "@view/app-machine";
import { MarkdownPreview } from "../messages/Markdown";
import { useTextEmojis } from "../messages/useTextEmojis";

export function ChannelHeader({ id }: { id: string }) {
  const text = AppActor.useSelector(
    ({ context }) =>
      context.channels
        ?.flatMap((category) => category.channels)
        .find((channel) => channel.id === id)
        ?.header?.trim() ?? "",
  );
  const emojis = useTextEmojis(text);
  if (!text) return null;
  return (
    <div className="scroll-fade-x text-muted-foreground min-w-0 max-w-[40cqw] overflow-x-auto overflow-y-hidden text-xs font-normal whitespace-nowrap select-text [scrollbar-width:none]">
      <MarkdownPreview text={text} emojis={emojis} links />
    </div>
  );
}
